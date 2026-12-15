import { describe, expect, it } from 'vitest';
import { DeribitReplay, type ReplayConfig } from '../../../src/deribit/replay/expiryReplay.js';
import { ShadowTrader, type ShadowRecord } from '../../../src/deribit/shadow.js';
import type { DeribitEvent } from '../../../src/deribit/types.js';
import { syntheticDeribit } from './syntheticDeribit.js';

const EXPIRY = Date.UTC(2026, 11, 7, 8);
const cfg: Partial<ReplayConfig> = { volStepSec: 10, volScale: 1, tail: 'normal', stepMs: 2000, sampleEverySec: 150, latenciesMs: [0, 250], makerLatencyMs: 50, maxPosition: 3, cooldownSec: 20 };

describe('ShadowTrader (the live engine in shadow mode)', () => {
  const market = (() => {
    const evs = syntheticDeribit({ days: 1, seed: 31, sigma: 3, strikeOffsets: [-100, 0, 100], quoting: 'naive', halfSpread: (v) => 0.0001 + 0.03 * v, quoteEveryMs: 5000, firstExpiry: EXPIRY });
    const atm = (evs.find((e) => e.type === 'instruments') as Extract<DeribitEvent, { type: 'instruments' }>).specs[2]!.name;
    const t = EXPIRY - 10 * 60_000 + 500;
    const trade: DeribitEvent = { type: 'trade', recv: t + 5, instrument: atm, ts: t, tradeId: 'x', seq: 1, price: 0.05, amount: 0.3, direction: 'buy', indexPrice: 48_000, markPrice: 0 };
    return [...evs, trade].sort((a, b) => a.recv - b.recv);
  })();

  it('logs exactly the orders, fills and result the replay computes from the same events', () => {
    const recs: ShadowRecord[] = [];
    let clock = 0;
    const shadow = new ShadowTrader({ currency: 'BTC', config: cfg, write: (r) => recs.push(r), now: () => clock });
    for (const ev of market) {
      clock = ev.recv + 3; // the engine sees each event 3 ms after it was received
      shadow.onEvent(ev);
    }
    const replay = new DeribitReplay('BTC', cfg);
    for (const ev of market) replay.onEvent(ev);
    const result = replay.finish()[0]!;

    const orders = recs.filter((r) => r.kind === 'order');
    const fills = recs.filter((r) => r.kind === 'fill');
    const results = recs.filter((r) => r.kind === 'result');
    expect(orders.length).toBe(result.traders.filter((t) => t.role === 'taker').reduce((a, t) => a + t.orders, 0));
    expect(fills.length).toBe(result.trades.length);
    expect(fills.some((f) => f.kind === 'fill' && f.role === 'maker')).toBe(true);
    expect(results).toHaveLength(1);
    const day = results[0] as Extract<ShadowRecord, { kind: 'result' }>;
    expect(day.date).toBe('2026-12-07');
    const taker250 = day.traders.find((t) => t.role === 'taker' && t.latencyMs === 250)!;
    const want = result.trades.filter((x) => x.role === 'taker' && x.latencyMs === 250).reduce((a, x) => a + x.pnlUsd!, 0);
    expect(taker250.pnlUsd).toBeCloseTo(want, 9);
    // Decisions are made when the first event after each decision point arrives: lag is measured on the wall clock.
    for (const o of orders) if (o.kind === 'order') expect(o.lagMs).toBeGreaterThanOrEqual(3);
    expect(shadow.stats.errors).toBe(0);
  });

  it('never throws into the recorder: a broken event is caught and counted', () => {
    const recs: ShadowRecord[] = [];
    const shadow = new ShadowTrader({ currency: 'BTC', config: cfg, write: (r) => recs.push(r), now: () => 1 });
    const broken = { type: 'book', recv: 1, instrument: 'BTC-7DEC26-48000-C', ts: 1, changeId: 1, snapshot: true, bids: null, asks: null } as unknown as DeribitEvent;
    expect(() => shadow.onEvent(broken)).not.toThrow();
    expect(shadow.stats.errors).toBe(1);
    expect(recs[0]).toMatchObject({ kind: 'error' });
    // A writer that fails (say, a full disk) is not fatal either.
    const failing = new ShadowTrader({ currency: 'BTC', config: cfg, write: () => { throw new Error('ENOSPC'); }, now: () => 1 });
    expect(() => failing.onEvent(broken)).not.toThrow();
  });
});
