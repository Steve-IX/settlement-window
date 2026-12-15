import { DERIBIT_SETTLEMENT, optionValue, settlementDistribution, settlementTicks } from '../../../src/deribit/model/settlementPricing.js';
import type { BookLevel, DeribitEvent, OptionSpec } from '../../../src/deribit/types.js';
import { rng } from '../shared/helpers.js';

/**
 * A generated Deribit market around daily 08:00 expiries, to test the replay
 * end to end. The index is a 1 Hz random walk; one market maker quotes every
 * option of the expiring series around a fair value of its choosing:
 *
 * - `naive`: as if the option settled on the index AT 08:00 (spread
 *   sigma * sqrt(time to expiry)): the mistake the replay is built to find.
 * - `model`: the settlement-average model itself, with the true sigma.
 *
 * The delivery price is computed from the generated index by Deribit's rule.
 */
export interface SyntheticOptions {
  days: number;
  seed: number;
  /** Index random walk, $ per sqrt(second). */
  sigma: number;
  /** Strike offsets from the index level at the start of each day. */
  strikeOffsets: number[];
  quoting: 'naive' | 'model';
  /** Half the quoted spread, in BTC, as a function of the fair value. */
  halfSpread: (value: number) => number;
  quoteEveryMs: number;
  /** First expiry (08:00 UTC). */
  firstExpiry: number;
}

const TICK = 0.0001;
const DAY = 86_400_000;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export function optionName(expiry: number, strike: number, type: 'call' | 'put'): string {
  const d = new Date(expiry);
  return `BTC-${d.getUTCDate()}${MONTHS[d.getUTCMonth()]}${String(d.getUTCFullYear()).slice(2)}-${strike}-${type === 'call' ? 'C' : 'P'}`;
}

export function syntheticDeribit(o: SyntheticOptions): DeribitEvent[] {
  const r = rng(o.seed);
  const events: DeribitEvent[] = [];
  let x = 48_000;
  let changeId = 1;
  for (let day = 0; day < o.days; day++) {
    const expiry = o.firstExpiry + day * DAY;
    const t0 = expiry - 100 * 60_000;
    const quoteFrom = expiry - 95 * 60_000;
    const quoteTo = expiry - 5 * 60_000;
    const level = Math.round(x / 100) * 100;
    const specs: OptionSpec[] = o.strikeOffsets.flatMap((off) =>
      (['call', 'put'] as const).map((optionType) => ({
        name: optionName(expiry, level + off, optionType),
        strike: level + off,
        optionType,
        expiry,
        instrumentType: 'reversed',
        settlementCurrency: 'BTC',
        tickSize: TICK,
        tickSizeSteps: [[0.005, 0.0005]],
        minTradeAmount: 0.1,
        contractSize: 1,
        priceIndex: 'btc_usd',
      })),
    );
    events.push({ type: 'instruments', recv: t0 - 1, currency: 'BTC', specs });
    const path = new Map<number, number>(); // second -> index
    const quoted = new Map<string, { bid?: number; ask?: number }>();
    const lastChange = new Map<string, number>();
    for (let t = t0; t <= expiry + 60_000; t += 1000) {
      x += o.sigma * r.normal();
      const price = Math.round(x * 100) / 100;
      path.set(t, price);
      events.push({ type: 'index', recv: t + 5, index: 'btc_usd', ts: t, price });
      if (t < quoteFrom || t > quoteTo || (t - quoteFrom) % o.quoteEveryMs !== 0) continue;
      const indexAt = (s: number) => (s <= t ? path.get(Math.floor(s / 1000) * 1000) : undefined);
      const dist =
        o.quoting === 'naive'
          ? { ok: true as const, mean: price, sd: o.sigma * Math.sqrt((expiry - t) / 1000), tail: 'normal' as const }
          : settlementDistribution({
              nowMs: t,
              expiryMs: expiry,
              windowSec: DERIBIT_SETTLEMENT.windowSec,
              tickSec: DERIBIT_SETTLEMENT.tickSec,
              align: DERIBIT_SETTLEMENT.align,
              sampleDelayMs: DERIBIT_SETTLEMENT.sampleDelayMs,
              indexAt,
              spotNow: price,
              spotNowVar: 0,
              sigma: o.sigma,
              basisSd: 0,
              tail: 'normal',
            });
      if (!dist.ok) throw new Error(dist.reason);
      for (const s of specs) {
        const v = optionValue(dist, s.strike, s.optionType, 'inverse', 400).value;
        const h = o.halfSpread(v);
        const bidP = Math.floor((v - h) / TICK + 1e-9) * TICK;
        const askP = Math.max(TICK, Math.ceil((v + h) / TICK - 1e-9) * TICK);
        const bid = bidP >= TICK ? Math.round(bidP * 1e4) / 1e4 : undefined;
        const ask = Math.round(askP * 1e4) / 1e4;
        const prev = quoted.get(s.name);
        const bids: BookLevel[] = [];
        const asks: BookLevel[] = [];
        if (!prev) {
          if (bid !== undefined) bids.push(['new', bid, 5]);
          asks.push(['new', ask, 5]);
        } else {
          if (prev.bid !== bid) {
            if (prev.bid !== undefined) bids.push(['delete', prev.bid, 0]);
            if (bid !== undefined) bids.push(['new', bid, 5]);
          }
          if (prev.ask !== ask) asks.push(['delete', prev.ask!, 0], ['new', ask, 5]);
        }
        quoted.set(s.name, { ...(bid !== undefined ? { bid } : {}), ask });
        if (!prev || bids.length + asks.length > 0) {
          const id = changeId++;
          const before = lastChange.get(s.name);
          lastChange.set(s.name, id);
          events.push({ type: 'book', recv: t + 6, instrument: s.name, ts: t, changeId: id, ...(prev && before !== undefined ? { prevChangeId: before } : {}), snapshot: !prev, bids, asks });
        }
      }
    }
    // Official delivery price by Deribit's rule, published 25 s after expiry.
    const ticks = settlementTicks(expiry, 1800, 4, 'start');
    const avg = ticks.reduce((a, t) => a + path.get(Math.floor((t + DERIBIT_SETTLEMENT.sampleDelayMs) / 1000) * 1000)!, 0) / ticks.length;
    events.push({ type: 'delivery', recv: expiry + 25_000, index: 'btc_usd', date: new Date(expiry).toISOString().slice(0, 10), price: Math.round(avg * 100) / 100 });
  }
  return events.sort((a, b) => a.recv - b.recv);
}
