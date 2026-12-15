import { describe, expect, it } from 'vitest';
import { IndexHistory } from '../../../src/deribit/indexHistory.js';
import { parseOptionName } from '../../../src/deribit/instrumentName.js';
import { DeribitReplay, REPLAY_INPUT_TYPES, impliedSd, tick, type ReplayConfig } from '../../../src/deribit/replay/expiryReplay.js';
import { DERIBIT_OPTION_FEES, deliveryFee, deliveryRate, tradeFee } from '../../../src/deribit/replay/fees.js';
import { OptionBook, type Taken } from '../../../src/deribit/replay/optionBook.js';
import { buildReport, formatReport } from '../../../src/deribit/replay/report.js';
import type { DeribitEvent } from '../../../src/deribit/types.js';
import { rng } from '../shared/helpers.js';
import { optionName, syntheticDeribit } from './syntheticDeribit.js';

const EXPIRY = Date.UTC(2026, 11, 7, 8); // Monday 7 Dec 2026, 08:00 UTC

describe('OptionBook', () => {
  it('rebuilds from a snapshot and changes, and ignores changes before any snapshot', () => {
    const b = new OptionBook('X');
    b.apply(false, [['new', 0.01, 1]], [], 1);
    expect(b.valid).toBe(false);
    expect(b.best('sell')).toBeUndefined();
    b.apply(true, [['new', 0.01, 1], ['new', 0.009, 2]], [['new', 0.012, 3]], 2);
    b.apply(false, [['change', 0.01, 0.5]], [['new', 0.011, 1], ['delete', 0.012, 0]], 3);
    expect(b.best('sell')).toMatchObject({ price: 0.01, amount: 0.5 });
    expect(b.best('buy')).toMatchObject({ price: 0.011, amount: 1 });
    expect(b.levels('sell').map((l) => l.price)).toEqual([0.01, 0.009]);
    b.invalidate();
    expect(b.valid).toBe(false);
    expect(b.best('buy')).toBeUndefined();
  });

  it('after a silence, resumes only on a change that follows the last one, else waits for a snapshot', () => {
    const b = new OptionBook('X');
    b.apply(true, [['new', 0.01, 1]], [['new', 0.012, 1]], 1, 10);
    b.suspend();
    expect(b.valid).toBe(false);
    expect(b.best('sell')).toBeUndefined();
    b.apply(false, [['change', 0.01, 2]], [], 2, 11, 10); // continuous: nothing was missed
    expect(b.valid).toBe(true);
    expect(b.best('sell')).toMatchObject({ price: 0.01, amount: 2 });
    expect(b.best('buy')).toMatchObject({ price: 0.012 });
    b.suspend();
    b.apply(false, [['change', 0.01, 3]], [], 3, 14, 13); // 12-13 missed
    expect(b.valid).toBe(false);
    b.apply(false, [['change', 0.01, 4]], [], 4, 15, 14);
    expect(b.valid).toBe(false); // dropped: only a snapshot brings it back
    b.apply(true, [['new', 0.02, 1]], [], 5, 20);
    expect(b.best('sell')).toMatchObject({ price: 0.02 });
  });

  it('takes liquidity once: a level counts again only after it is requoted', () => {
    const b = new OptionBook('X');
    const taken: Taken = new Map();
    b.apply(true, [], [['new', 0.011, 1], ['new', 0.012, 2]], 1);
    // Walk the book up to the limit.
    expect(b.take('buy', 2, 0.012, taken)).toEqual([
      { price: 0.011, amount: 1 },
      { price: 0.012, amount: 1 },
    ]);
    expect(b.best('buy', taken)).toMatchObject({ price: 0.012, amount: 1 });
    expect(b.take('buy', 5, 0.0115, taken)).toEqual([]); // nothing left at or under the limit
    // Untouched for anyone else.
    expect(b.best('buy')).toMatchObject({ price: 0.011, amount: 1 });
    // A requote at 0.011 is new liquidity.
    b.apply(false, [], [['change', 0.011, 1]], 2);
    expect(b.best('buy', taken)).toMatchObject({ price: 0.011, amount: 1 });
  });
});

describe('IndexHistory', () => {
  it('reads the latest print, up to 10 s old, never across a disconnect', () => {
    const h = new IndexHistory();
    h.add(1000, 100);
    h.add(2000, 101);
    expect(h.valueAt(1999)).toBe(100);
    expect(h.valueAt(2000)).toBe(101);
    expect(h.valueAt(11_999)).toBe(101);
    expect(h.valueAt(12_001)).toBeUndefined();
    h.onBreak(2500);
    expect(h.valueAt(2400)).toBe(101);
    expect(h.valueAt(2600)).toBeUndefined();
    expect(h.between(1000, 2000).map((p) => p.price)).toEqual([100, 101]);
  });

  it('estimates the variance rate of a random walk', () => {
    const r = rng(11);
    const h = new IndexHistory();
    let x = 48_000;
    for (let t = 0; t <= 3_600_000; t += 1000) {
      x += 5 * r.normal();
      h.add(t, x);
    }
    const v = h.varianceRate(3_600_000, 3_600_000, 10_000)!;
    expect(Math.sqrt(v)).toBeGreaterThan(5 * 0.9);
    expect(Math.sqrt(v)).toBeLessThan(5 * 1.1);
    expect(h.varianceRate(60_000, 3_600_000, 10_000, 20)).toBeUndefined(); // not enough history yet
  });
});

describe('option names, ticks and fees', () => {
  it('reads expiry, strike and type from Deribit option names', () => {
    expect(parseOptionName('BTC-6DEC26-50000-C')).toEqual({ currency: 'BTC', expiry: Date.UTC(2026, 11, 6, 8), strike: 50000, optionType: 'call', linear: false });
    expect(parseOptionName('XRP_USDC-26DEC26-0d625-P')).toMatchObject({ currency: 'XRP', strike: 0.625, optionType: 'put', linear: true });
    expect(parseOptionName('BTC-PERPETUAL')).toBeUndefined();
    expect(parseOptionName('BTC-31FEB27-50000-C')).toBeUndefined();
    expect(optionName(EXPIRY, 48000, 'put')).toBe('BTC-7DEC26-48000-P');
  });

  it('uses Deribit\'s tick steps', () => {
    const inst = { tickSize: 0.0001, tickSizeSteps: [[0.005, 0.0005]] as [number, number][] };
    expect(tick(inst, 0.0049)).toBe(0.0001);
    expect(tick(inst, 0.005)).toBe(0.0005);
  });

  it('charges 0.03% capped at 12.5% of the price, and delivery only on Friday expiries in the money', () => {
    expect(tradeFee(0.01)).toBeCloseTo(0.0003, 12);
    expect(tradeFee(0.0008)).toBeCloseTo(0.0001, 12); // capped: 12.5% of 0.0008
    const friday = Date.UTC(2026, 11, 11, 8);
    expect(deliveryRate(EXPIRY)).toBe(0); // a Monday: daily option
    expect(deliveryRate(friday)).toBe(DERIBIT_OPTION_FEES.deliveryRate);
    expect(deliveryFee(0.02, friday)).toBeCloseTo(0.00015, 12);
    expect(deliveryFee(0.0008, friday)).toBeCloseTo(0.0001, 12);
    expect(deliveryFee(0, friday)).toBe(0);
  });

  it('inverts a monotone value function for the implied spread', () => {
    const value = (sd: number) => 2 * sd; // stand-in
    expect(impliedSd(value, 30, 48_000)).toBeCloseTo(15, 6);
    expect(impliedSd(value, 0, 48_000)).toBeUndefined();
  });
});

describe('DeribitReplay on a generated market', () => {
  const base = { seed: 5, sigma: 3, strikeOffsets: [-100, 0, 100], quoteEveryMs: 5000, firstExpiry: EXPIRY };
  /** Light settings so the test stays fast; the logic is the same. */
  const fast: Partial<ReplayConfig> = { volStepSec: 10, volScale: 1, tail: 'normal', stepMs: 2000, sampleEverySec: 150, latenciesMs: [0, 250], makerLatencyMs: -1, maxPosition: 3, cooldownSec: 20 };

  function replay(events: DeribitEvent[], cfg: Partial<ReplayConfig> = fast) {
    const r = new DeribitReplay('BTC', cfg);
    for (const e of events) r.onEvent(e);
    return r.finish();
  }

  it('finds the edge when the market prices the index at 08:00 instead of the average', () => {
    const events = syntheticDeribit({ ...base, days: 12, quoting: 'naive', halfSpread: (v) => 0.0001 + 0.03 * v });
    const results = replay(events);
    expect(results).toHaveLength(12);
    for (const r of results) {
      expect(r.deliverySource).toBe('official');
      expect(r.partial).toBe(false);
      expect(r.skipped).toEqual({});
    }
    const report = buildReport('BTC', results);
    // The replay sees that the market prices the index at 08:00: the naive mispricing is all in the mid.
    for (const s of report.spread) {
      expect(s.midNaiveShare!).toBeGreaterThan(0.8);
      expect(s.midNaiveShare!).toBeLessThan(1.2);
    }
    expect(report.spread[report.spread.length - 1]!.naive).toBeGreaterThan(3);
    // So the model sells time value and is paid for it, at both latencies.
    for (const t of report.trading) {
      expect(t.sells).toBeGreaterThan(t.buys);
      expect(t.pnlUsd).toBeGreaterThan(0);
    }
    expect(report.frictionless!.meanUsd).toBeGreaterThan(0);
    const model = report.prediction.find((p) => p.source === 'model')!;
    const mid = report.prediction.find((p) => p.source === 'mid')!;
    expect(model.rmseUsd).toBeLessThan(mid.rmseUsd);
    expect(report.verdict).toBe('NOT_ENOUGH_DATA'); // 12 expiries: below the bar for a verdict
    expect(formatReport(report)).toContain('Verdict: NOT_ENOUGH_DATA');
  });

  it('finds nothing to take when the market already prices the average and charges a spread', () => {
    const events = syntheticDeribit({ ...base, days: 4, quoting: 'model', halfSpread: (v) => 0.0002 + 0.25 * v });
    const report = buildReport('BTC', replay(events));
    for (const t of report.trading) expect(t.orders).toBe(0);
    // Priced like the model: none of the naive mispricing is in the mid (tick rounding aside).
    for (const s of report.spread) expect(Math.abs(s.midNaiveShare!)).toBeLessThan(0.2);
  });

  it('times orders: a quote that lasts 30 ms is caught only by the 0 ms taker, and taken once', () => {
    // One expiry, a fair market at 0.0100/0.0104 for the at-the-money call, then a stray ask at 0.0010 for 30 ms.
    const events = syntheticDeribit({ ...base, days: 1, quoting: 'model', halfSpread: (v) => 0.0002 + 0.25 * v });
    const name = optionName(EXPIRY, 48_000, 'call');
    const at = EXPIRY - 20 * 60_000; // 07:40:00, on the decision grid
    const stray: DeribitEvent[] = [
      { type: 'book', recv: at - 10, instrument: name, ts: at - 10, changeId: 9e6, snapshot: false, bids: [], asks: [['new', 0.0001, 0.5]] },
      { type: 'book', recv: at + 30, instrument: name, ts: at + 30, changeId: 9e6 + 1, snapshot: false, bids: [], asks: [['delete', 0.0001, 0]] },
    ];
    const results = replay([...events, ...stray].sort((a, b) => a.recv - b.recv), { ...fast, cooldownSec: 0 });
    const strays = results[0]!.trades.filter((t) => t.instrument === name && t.price === 0.0001);
    expect(strays.map((t) => [t.latencyMs, t.side, t.amount])).toEqual([[0, 'buy', 0.5]]); // only 0.5 there, bought once
    const slow = results[0]!.traders.find((t) => t.latencyMs === 250)!;
    expect(slow.missed).toBeGreaterThan(0);
  });

  it('fills the maker on a taker trade only while its improved quote is live', () => {
    const events = syntheticDeribit({ ...base, days: 1, quoting: 'naive', halfSpread: (v) => 0.0003 + 0.03 * v });
    const results0 = replay(events, { ...fast, latenciesMs: [], makerLatencyMs: 50 });
    expect(results0[0]!.trades).toHaveLength(0); // no market trades: no maker fills
    const name = optionName(EXPIRY, 48_000, 'call');
    const t = EXPIRY - 10 * 60_000 + 500; // inside the quote's life (posted at :00.050 for 2 s)
    // A taker lifts the market's ask: our improved (lower) ask would have been taken first.
    const trade = (ts: number): DeribitEvent => ({
      type: 'trade', recv: ts + 5, instrument: name, ts, tradeId: String(ts), seq: 1, price: 0.05, amount: 0.3, direction: 'buy', indexPrice: 48_000, markPrice: 0,
    });
    const results = replay([...events, trade(t), trade(EXPIRY - 2 * 60_000)].sort((a, b) => a.recv - b.recv), { ...fast, latenciesMs: [], makerLatencyMs: 50 });
    const fills = results[0]!.trades.filter((x) => x.role === 'maker');
    // The naive market overprices the call; the maker improves the ask and a taker buy fills it. The 07:58 trade is after the window.
    expect(fills).toHaveLength(1);
    expect(fills[0]).toMatchObject({ side: 'sell', amount: 0.3, instrument: name });
    expect(fills[0]!.pnlUsd).toBeDefined();
  });

  it('rides out a silence in the recording: books come back on the next change if nothing was lost', () => {
    const events = syntheticDeribit({ ...base, days: 1, quoting: 'naive', halfSpread: (v) => 0.0001 + 0.03 * v });
    const from = EXPIRY - 20 * 60_000;
    const to = from + 8_000;
    // A stalled connection: 8 s with nothing, then everything it held back arrives at once.
    const stalled = events.map((e) => (e.recv >= from && e.recv < to ? { ...e, recv: to } : e));
    const results = replay(stalled, { ...fast, cooldownSec: 5 });
    expect(results[0]!.trades.filter((t) => t.decidedAt > to).length).toBeGreaterThan(0);
    // Nothing is decided on books in doubt.
    expect(results[0]!.trades.some((t) => t.decidedAt > from && t.decidedAt < to)).toBe(false);
    // Lost updates are another matter: a book whose next change does not follow on is dropped for good (no snapshot comes).
    const lossy = replay(events.filter((e) => e.recv < from || e.recv >= to), { ...fast, cooldownSec: 5 });
    const quotedAgain = new Set(events.filter((e) => e.type === 'book' && e.recv >= from && e.recv < to).map((e) => (e as { instrument: string }).instrument));
    expect(quotedAgain.size).toBeGreaterThan(0);
    expect(lossy[0]!.trades.filter((t) => t.decidedAt > to && quotedAgain.has(t.instrument))).toEqual([]);
  });

  it('decides on old, sparse days: the running estimate keeps the feed alive between index prints', () => {
    // As in 2019-2020: an index print only every 8 s, Deribit's running estimate every 4 s.
    const events = syntheticDeribit({ ...base, days: 1, quoting: 'model', halfSpread: (v) => 0.0002 + 0.25 * v });
    const sparse = events.filter((e) => e.type !== 'index' || e.ts % 8000 === 0);
    const est: DeribitEvent[] = [];
    for (let t = EXPIRY - 100 * 60_000; t < EXPIRY; t += 4000) est.push({ type: 'expiryEst', recv: t + 7, index: 'btc_usd', ts: t, price: 48_000, seconds: (EXPIRY - t) / 1000, estimated: t >= EXPIRY - 1_800_000 });
    const day = [...sparse, ...est].sort((a, b) => a.recv - b.recv).filter((e) => REPLAY_INPUT_TYPES.has(e.type));
    const r = replay(day)[0]!;
    expect(r.skipped).toEqual({});
    // Without the estimates the 8 s between prints read as silences and most decisions are lost.
    const blind = replay(day.filter((e) => e.type !== 'expiryEst'))[0]!;
    expect(Object.values(blind.skipped).reduce((a, b) => a + b, 0)).toBeGreaterThan(r.evaluations / 2);
  });

  it('finds the day\'s expiry when a recording starts mid-day with a later expiry\'s book first', () => {
    const events = syntheticDeribit({ ...base, days: 1, quoting: 'naive', halfSpread: (v) => 0.0001 + 0.03 * v });
    // A slice of a live recording: no listing at the start, and tomorrow's option quoted first.
    const tomorrow = optionName(EXPIRY + 86_400_000, 48_000, 'call');
    const first = events.find((e) => e.type === 'index')!.recv;
    const slice: DeribitEvent[] = [
      { type: 'book', recv: first - 1, instrument: tomorrow, ts: first - 1, changeId: 1, snapshot: true, bids: [['new', 0.02, 1]], asks: [['new', 0.03, 1]] },
      ...events.filter((e) => e.type !== 'instruments'),
    ];
    const results = replay(slice);
    expect(results.map((r) => r.date)).toEqual(['2026-12-07']);
    expect(results[0]!.evaluations).toBeGreaterThan(0);
    expect(results[0]!.trades.length).toBeGreaterThan(0);
  });

  it('rebuilds the delivery price from the index when the recording has none, and skips windows with no data', () => {
    const events = syntheticDeribit({ ...base, days: 1, quoting: 'model', halfSpread: (v) => 0.0002 + 0.25 * v });
    const official = events.find((e) => e.type === 'delivery')!;
    const results = replay(events.filter((e) => e.type !== 'delivery'));
    expect(results[0]).toMatchObject({ deliverySource: 'rebuilt', delivery: (official as { price: number }).price });
    // A recording that stops at 07:00 never reaches the window: no result rather than an empty one.
    expect(replay(events.filter((e) => e.recv < EXPIRY - 60 * 60_000))).toEqual([]);
  });
});
