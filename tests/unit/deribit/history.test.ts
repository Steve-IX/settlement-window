import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { DeribitHistoryClient, type HistoryTrade } from '../../../src/deribit/history/client.js';
import { DERIBIT_SETTLEMENT, settlementTicks } from '../../../src/deribit/model/settlementPricing.js';
import { calibrateDay, calibrationTable, type DayCalibration } from '../../../src/deribit/research/calibration.js';
import { clusteredMeanInterval, hoursBucket, moneynessBucket, strategyPnl, summarize, tradeOutcomes, windowBucket } from '../../../src/deribit/research/optionTradePnl.js';
import { edgeDeciles, selection, valueWindowTrades, type WindowTrade } from '../../../src/deribit/research/windowTrades.js';
import { optionValue } from '../../../src/deribit/model/settlementPricing.js';
import { rng } from '../shared/helpers.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const trade = (id: number, ts: number, extra: Partial<HistoryTrade> = {}): HistoryTrade => ({
  trade_id: String(id),
  instrument_name: 'BTC-PERPETUAL',
  timestamp: ts,
  price: 50_000,
  amount: 10,
  direction: 'buy',
  index_price: 50_000 + id,
  ...extra,
});

/** A fake history endpoint over fixed trades, paging like Deribit (count, has_more, inclusive end). */
function fakeHistory(all: HistoryTrade[], pageSize = 3, failFirst = 0) {
  let calls = 0;
  const f = (async (input: string | URL | Request) => {
    calls++;
    if (calls <= failFirst) return new Response(JSON.stringify({ error: { code: 10028, message: 'too_many_requests' } }), { status: 429 });
    const u = new URL(String(input));
    const s = Number(u.searchParams.get('start_timestamp'));
    const e = Number(u.searchParams.get('end_timestamp'));
    const matching = all.filter((t) => t.timestamp >= s && t.timestamp <= e);
    return new Response(JSON.stringify({ result: { trades: matching.slice(0, pageSize), has_more: matching.length > pageSize } }));
  }) as typeof fetch;
  return { f, calls: () => calls };
}

describe('DeribitHistoryClient', () => {
  const H = Date.UTC(2025, 5, 1, 6);

  it('pages forward by timestamp, drops the repeats at page edges, and keeps time order', async () => {
    // Several trades share a millisecond across the page boundary.
    const all = [trade(1, H + 1), trade(2, H + 5), trade(3, H + 5), trade(4, H + 5), trade(5, H + 9), trade(6, H + 3_599_999), trade(7, H + 3_600_000)];
    const { f } = fakeHistory(all);
    const c = new DeribitHistoryClient({ fetch: f, minIntervalMs: 0, sleep: async () => {} });
    const got = await c.trades('BTC', 'future', H, H + 3_600_000);
    expect(got.map((t) => t.trade_id)).toEqual(['1', '2', '3', '4', '5', '6']); // the next hour's trade is not in this block
  });

  it('caches finished blocks only, and waits out Deribit\'s rate limit', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hist-'));
    dirs.push(dir);
    const all = [trade(1, H + 10), trade(2, H + 20)];
    const fake = fakeHistory(all, 1000, 1);
    const waits: number[] = [];
    const c = new DeribitHistoryClient({ fetch: fake.f, cacheDir: dir, minIntervalMs: 0, sleep: async (ms) => void waits.push(ms) });
    expect((await c.block('BTC', 'future', H)).length).toBe(2);
    expect(waits[0]!).toBeGreaterThanOrEqual(5000);
    const before = fake.calls(); // one refused, one served
    expect(before).toBe(2);
    const again = new DeribitHistoryClient({ fetch: fake.f, cacheDir: dir, minIntervalMs: 0 });
    expect((await again.block('BTC', 'future', H)).map((t) => t.trade_id)).toEqual(['1', '2']);
    expect(again.stats.cachedBlocks).toBe(1);
    expect(fake.calls()).toBe(before); // read from the cache
    // The current block is not cached: a later fetch must see trades still to come.
    const now = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    const live = new DeribitHistoryClient({ fetch: fakeHistory([trade(9, now + 1)]).f, cacheDir: dir, minIntervalMs: 0 });
    await live.block('BTC', 'future', now);
    const second = new DeribitHistoryClient({ fetch: fakeHistory([]).f, cacheDir: dir, minIntervalMs: 0 });
    await second.block('BTC', 'future', now);
    expect(second.stats.cachedBlocks).toBe(0);
  });

  it('rejects a block that does not start on its boundary', async () => {
    const c = new DeribitHistoryClient({ fetch: fakeHistory([]).f, minIntervalMs: 0 });
    await expect(c.block('BTC', 'option', H + 3_600_000)).rejects.toThrow(/multiple of 6 h/);
  });
});

describe('option trade P&L', () => {
  const expiry = Date.UTC(2026, 11, 7, 8); // a Monday: daily option, no delivery fee
  const opt = (id: number, name: string, hoursLeft: number, price: number, direction: 'buy' | 'sell', iv = 50, extra: Partial<HistoryTrade> = {}) =>
    trade(id, expiry - hoursLeft * 3_600_000, { instrument_name: name, price, direction, iv, index_price: 50_000, amount: 1, ...extra });

  it('settles each trade at the official price, for the taker and for the maker on the other side, after fees', () => {
    const [call] = tradeOutcomes([opt(1, 'BTC-7DEC26-50000-C', 2, 0.01, 'buy')], expiry, 51_000);
    expect(call!.payoff).toBeCloseTo(1000 / 51_000, 12);
    const fee = 0.0003; // 0.03% of the underlying, under the 12.5% cap (0.00125)
    const [buy, makerSell] = strategyPnl(call!);
    expect(buy).toEqual({ strategy: 'taker buy', pnlUsd: expect.closeTo((1000 / 51_000 - 0.01 - fee) * 51_000, 9) as number });
    expect(makerSell!.strategy).toBe('maker sell');
    expect(makerSell!.pnlUsd).toBeCloseTo((0.01 - 1000 / 51_000 - fee) * 51_000, 9);
    // A cheap option pays at most 12.5% of its price in fees; Friday expiries also pay delivery when in the money.
    const friday = Date.UTC(2026, 11, 11, 8);
    const [cheap] = tradeOutcomes([trade(2, friday - 3_600_000, { instrument_name: 'BTC-11DEC26-49000-C', price: 0.0008, direction: 'sell', iv: 50, index_price: 50_000, amount: 1 })], friday, 50_000);
    const [takerSell] = strategyPnl(cheap!);
    const payoff = 1000 / 50_000;
    expect(takerSell!.pnlUsd).toBeCloseTo((0.0008 - payoff - 0.125 * 0.0008 - Math.min(0.00015, 0.125 * payoff)) * 50_000, 9);
  });

  it('keeps only the expiry asked for, within the hours asked for, and measures moneyness in implied sds', () => {
    const xs = tradeOutcomes(
      [
        opt(1, 'BTC-7DEC26-52000-C', 1, 0.001, 'buy', 60), // out of the money call
        opt(2, 'BTC-7DEC26-48000-P', 1, 0.001, 'sell', 60), // out of the money put
        opt(3, 'BTC-7DEC26-48000-C', 1, 0.04, 'buy', 60), // in the money call
        opt(4, 'BTC-8DEC26-50000-C', 1, 0.01, 'buy'), // another expiry
        opt(5, 'BTC_USDC-7DEC26-50000-C', 1, 10, 'buy'), // linear
        opt(6, 'BTC-7DEC26-50000-C', 30, 0.02, 'buy'), // more than 24 h before
      ],
      expiry,
      50_500,
    );
    expect(xs.map((x) => x.instrument)).toEqual(['BTC-7DEC26-52000-C', 'BTC-7DEC26-48000-P', 'BTC-7DEC26-48000-C']);
    const sd = 0.6 * Math.sqrt(1 / (365.25 * 24));
    expect(xs[0]!.otmSd).toBeCloseTo(Math.log(52_000 / 50_000) / sd, 9);
    expect(xs[1]!.otmSd).toBeCloseTo(-Math.log(48_000 / 50_000) / sd, 9);
    expect(xs[2]!.otmSd!).toBeLessThan(-1);
    expect(xs.map(moneynessBucket)).toEqual(['out > 3 sd', 'out > 3 sd', 'in the money (> 1 sd)']);
    expect(hoursBucket(xs[0]!)).toBe('30 min-2 h');
  });

  it('summarises per strategy with intervals over days, not trades', () => {
    const day = (d: number, pnlSign: number) =>
      tradeOutcomes([opt(d * 10 + 1, 'BTC-7DEC26-60000-C', 3, 0.001, pnlSign > 0 ? 'sell' : 'buy'), opt(d * 10 + 2, 'BTC-7DEC26-60000-C', 2, 0.001, pnlSign > 0 ? 'sell' : 'buy')], expiry, 50_000).map(
        (x) => ({ ...x, date: `2026-12-0${d}` }),
      );
    // Sellers win the premium on every day the call expires worthless.
    const rows = summarize([...day(1, 1), ...day(2, 1), ...day(3, 1)], () => 'all', { strategies: ['taker sell'] });
    expect(rows).toHaveLength(1);
    const r = rows[0]!;
    expect(r).toMatchObject({ trades: 6, days: 3, winRate: 1 });
    expect(r.meanUsd).toBeCloseTo((0.001 - 0.000125) * 50_000, 6);
    expect(r.interval.lo).toBeCloseTo(r.meanUsd, 6);
    expect(clusteredMeanInterval([{ sum: 10, n: 1 }, { sum: -10, n: 1 }], { resamples: 4000 })).toMatchObject({ lo: -10, hi: 10 });
  });
});

describe('settlement model calibration', () => {
  /** A random-walk index printed every second, the official price by Deribit's rule. */
  function day(seed: number, sigma: number) {
    const r = rng(seed);
    const expiry = Date.UTC(2026, 0, 1, 8) + seed * 86_400_000;
    const prints: { ts: number; price: number }[] = [];
    let x = 50_000;
    for (let t = expiry - 100 * 60_000; t <= expiry; t += 1000) {
      x += sigma * r.normal();
      prints.push({ ts: t, price: Math.round(x * 100) / 100 });
    }
    const at = (t: number) => prints[Math.floor((t - prints[0]!.ts) / 1000)]!.price;
    const ticks = settlementTicks(expiry, DERIBIT_SETTLEMENT.windowSec, DERIBIT_SETTLEMENT.tickSec, DERIBIT_SETTLEMENT.align);
    const delivery = Math.round((ticks.reduce((a, t) => a + at(t + DERIBIT_SETTLEMENT.sampleDelayMs), 0) / ticks.length) * 100) / 100;
    return { expiry, prints, delivery };
  }

  it('is calibrated on a random walk and beats the naive forecast, and the rule reproduces the price', () => {
    const days: DayCalibration[] = [];
    for (let s = 1; s <= 120; s++) {
      const d = day(s, 4);
      days.push(calibrateDay(`d${s}`, d.expiry, d.prints, d.delivery, { stepSec: 300 }));
    }
    for (const d of days) {
      expect(Math.abs(d.ruleErrUsd!)).toBeLessThan(0.006); // only the cent rounding
      expect(d.skipped).toBe(0);
    }
    const table = calibrationTable(days);
    expect(table.map((r) => r.label)).toEqual(['30-20 min before', '20-10 min before', '10-5 min before', '5-1 min before']);
    for (const r of table) {
      expect(r.days).toBe(120);
      expect(Math.abs(r.meanZ)).toBeLessThan(0.3);
      expect(r.sdZ).toBeGreaterThan(0.8);
      expect(r.sdZ).toBeLessThan(1.2);
      // The naive forecast is miscalibrated: too wide early in the window (the average moves less than
      // the index), too narrow late (the fixed part of the average has drifted from the index).
      expect(Math.abs(r.sdZNaive - 1)).toBeGreaterThan(Math.abs(r.sdZ - 1));
      expect(r.logScoreGain.lo).toBeGreaterThan(0);
    }
  });
});

describe('window trades valued by the model', () => {
  /** Days on which every bid in the settlement window sits at the naive value (the index at 08:00 alone counts). */
  function naiveMarket(days: number, sigma = 4): WindowTrade[] {
    const out: WindowTrade[] = [];
    for (let s = 1; s <= days; s++) {
      const r = rng(1000 + s);
      const expiry = Date.UTC(2026, 0, 1, 8) + s * 86_400_000;
      const prints: { ts: number; price: number }[] = [];
      let x = 50_000;
      for (let t = expiry - 60 * 60_000; t <= expiry; t += 1000) {
        x += sigma * r.normal();
        prints.push({ ts: t, price: Math.round(x * 100) / 100 });
      }
      const at = (t: number) => prints[Math.floor((t - prints[0]!.ts) / 1000)]!.price;
      const ticks = settlementTicks(expiry, DERIBIT_SETTLEMENT.windowSec, DERIBIT_SETTLEMENT.tickSec, DERIBIT_SETTLEMENT.align);
      const delivery = Math.round((ticks.reduce((a, t) => a + at(t + DERIBIT_SETTLEMENT.sampleDelayMs), 0) / ticks.length) * 100) / 100;
      const mon = new Date(expiry).getUTCDate();
      const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
      const tag = `${mon}${MONTHS[new Date(expiry).getUTCMonth()]}26`;
      const atm = Math.round(at(expiry - 30 * 60_000) / 100) * 100;
      const trades: HistoryTrade[] = [];
      let id = s * 1000;
      for (const minsLeft of [25, 20, 15, 10]) {
        const ts = expiry - minsLeft * 60_000 + 500;
        const spot = at(ts);
        const naive = { mean: spot, sd: sigma * Math.sqrt((expiry - ts) / 1000), tail: 'normal' as const };
        for (const k of [atm - 200, atm - 100, atm, atm + 100, atm + 200]) {
          for (const type of ['call', 'put'] as const) {
            const price = Math.round(optionValue(naive, k, type, 'inverse', 400).value * 1e4) / 1e4;
            if (price < 0.0001) continue;
            trades.push(trade(id++, ts, { instrument_name: `BTC-${tag}-${k}-${type === 'call' ? 'C' : 'P'}`, price, direction: 'sell', iv: 50, index_price: spot, amount: 1 }));
          }
        }
      }
      const outcomes = tradeOutcomes(trades, expiry, delivery, { maxHours: 0.5 });
      expect(outcomes.every((o) => windowBucket(o) !== undefined)).toBe(true);
      out.push(...valueWindowTrades(outcomes, prints, expiry));
    }
    return out;
  }

  it('sees the edge in bids priced on the index at 08:00, earns it, and the naive control does not', () => {
    const valued = naiveMarket(120);
    expect(valued.length).toBeGreaterThan(2000);
    // Bids at the naive value sit above the model's value inside the window: selling them is the model's trade.
    const chosen = selection('model > 0', valued, (t) => t.modelEdgeUsd > 0, (t) => t.modelEdgeUsd)!;
    expect(chosen.trades).toBeGreaterThan(valued.length / 3);
    expect(chosen.predictedUsd).toBeGreaterThan(0);
    expect(chosen.interval.lo).toBeGreaterThan(0);
    // Realised close to predicted (the model is the true process here, apart from its volatility estimate).
    expect(chosen.realizedUsd / chosen.predictedUsd).toBeGreaterThan(0.6);
    expect(chosen.realizedUsd / chosen.predictedUsd).toBeLessThan(1.5);
    // The naive model sees only the fee (plus noise in its volatility estimate): it takes far fewer trades.
    const naive = selection('naive > 0', valued, (t) => t.naiveEdgeUsd > 0, (t) => t.naiveEdgeUsd);
    expect(naive?.trades ?? 0).toBeLessThan(chosen.trades / 4);
    // Realised P&L rises with predicted edge.
    const d = edgeDeciles(valued, (t) => t.modelEdgeUsd, 5);
    expect(d).toHaveLength(5);
    expect(d[4]!.realizedUsd).toBeGreaterThan(d[0]!.realizedUsd);
  });
});
