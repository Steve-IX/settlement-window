import { describe, expect, it } from 'vitest';
import { CAC40_DAILY_SETTLEMENT } from '../../../src/deribit/model/settlementPricing.js';
import { CAC40_ENGINE_DEFAULTS, CAC40_STRONG_DEFAULTS, WindowEngine, tradePnlEur, winProbability, type EngineRecord, type WindowEngineConfig } from '../../../src/euronext/windowEngine.js';
import type { IbContractSpec, IbkrEvent } from '../../../src/ibkr/types.js';

// 2026-12-10, winter: the CAC 40 window is 14:40:00-15:00:00 UTC, expiry 15:00 UTC.
const T = (hhmmss: string) => Date.parse(`2026-12-10T${hhmmss}Z`);
const INDEX = 1;
const spec = (conId: number, right: 'C' | 'P', strike: number): IbContractSpec => ({
  conId,
  secType: 'OPT',
  symbol: 'CAC40',
  localSymbol: `${right}${strike}`,
  tradingClass: 'P10',
  exchange: 'MONEP',
  currency: 'EUR',
  multiplier: 10,
  expiry: '20261210',
  strike,
  right,
  minTick: 0.1,
});
const INDEX_SPEC: IbContractSpec = { conId: INDEX, secType: 'IND', symbol: 'CAC40', localSymbol: 'PX1', tradingClass: '', exchange: 'MONEP', currency: 'EUR', multiplier: 1, minTick: 0.01 };
const C8290 = spec(10, 'C', 8290);
const P8310 = spec(11, 'P', 8310);
const C8400 = spec(12, 'C', 8400);

/** A quiet index around 8300 (+/-0.5 every 15 s) from 13:30 to 15:02 UTC, with option quotes set at `quoteAt`. */
function day(quotes: Array<{ at: string; conId: number; bid: number; ask: number; size?: number }>, tracked = [INDEX, 10, 11, 12]): IbkrEvent[] {
  const evs: IbkrEvent[] = [
    { type: 'contracts', recv: T('13:00:00'), specs: [INDEX_SPEC, C8290, P8310, C8400] },
    { type: 'tracking', recv: T('13:00:00'), expiry: '20261210', conIds: tracked },
  ];
  let k = 0;
  for (let t = T('13:30:00'); t <= T('15:02:00'); t += 15_000) evs.push({ type: 'tick', recv: t + 300, conId: INDEX, f: 'LAST', v: 8300 + (k++ % 2 ? 0.5 : -0.5) });
  for (const q of quotes) {
    const recv = T(q.at);
    evs.push({ type: 'tick', recv, conId: q.conId, f: 'BID', v: q.bid });
    evs.push({ type: 'tick', recv, conId: q.conId, f: 'ASK', v: q.ask });
    evs.push({ type: 'tick', recv, conId: q.conId, f: 'BID_SIZE', v: q.size ?? 5 });
    evs.push({ type: 'tick', recv, conId: q.conId, f: 'ASK_SIZE', v: q.size ?? 5 });
  }
  return evs.sort((a, b) => a.recv - b.recv);
}

function run(evs: IbkrEvent[], over: Partial<Omit<WindowEngineConfig, 'rule'>> = {}): EngineRecord[] {
  const out: EngineRecord[] = [];
  const e = new WindowEngine('CAC40', { ...CAC40_ENGINE_DEFAULTS, ...over, rule: CAC40_DAILY_SETTLEMENT }, (r) => out.push(r));
  for (const ev of evs) e.onEvent(ev);
  e.advance(T('15:05:00'));
  return out;
}

describe('WindowEngine', () => {
  it('buys an ask well under fair value and settles it at the rebuilt EDSP', () => {
    // Index ~8300 with tiny moves: the 8290 call is worth ~10 points; an ask of 5 is cheap.
    const recs = run(day([{ at: '14:45:00', conId: 10, bid: 4, ask: 5 }]));
    const trades = recs.filter((r) => r.kind === 'trade');
    expect(trades).toHaveLength(1);
    expect(trades[0]).toMatchObject({ localSymbol: 'C8290', ask: 5, reason: 'model' });
    const result = recs.find((r) => r.kind === 'result');
    expect(result).toMatchObject({ kind: 'result', date: '2026-12-10', ticksMissing: 0 });
    if (result?.kind !== 'result') throw new Error('no result');
    expect(result.edsp).toBeCloseTo(8300, 0);
    expect(result.pnlEur).toBeCloseTo((result.edsp! - 8290 - 5) * 10 - 1.23, 6);
  });

  it('writes no day result when no option of the market expires that day (weekend, holiday)', () => {
    // Saturday 2026-12-12 in effect: the recorder tracks Monday's options, nothing expires today.
    const evs = day([{ at: '14:45:00', conId: 10, bid: 4, ask: 5 }]).map((ev) =>
      ev.type === 'contracts' ? { ...ev, specs: ev.specs.map((s) => (s.secType === 'OPT' ? { ...s, expiry: '20261211' } : s)) } : ev,
    );
    const recs = run(evs);
    expect(recs.filter((r) => r.kind === 'trade')).toHaveLength(0);
    expect(recs.filter((r) => r.kind === 'result')).toHaveLength(0);
  });

  it('leaves fairly priced asks alone', () => {
    const recs = run(day([{ at: '14:45:00', conId: 10, bid: 9.5, ask: 10.5 }]));
    expect(recs.filter((r) => r.kind === 'trade')).toHaveLength(0);
    expect(recs.filter((r) => r.kind === 'result')).toHaveLength(1);
  });

  it('flags a call and a higher-strike put that cost less than their guaranteed payout', () => {
    // C8290 + P8310 pays at least 20 points whatever the EDSP; asks of 3 + 4 are an arbitrage.
    const recs = run(day([
      { at: '14:20:00', conId: 10, bid: 2, ask: 3 },
      { at: '14:20:00', conId: 11, bid: 3, ask: 4 },
    ]));
    const arb = recs.filter((r) => r.kind === 'arbitrage');
    expect(arb).toHaveLength(1);
    expect(arb[0]).toMatchObject({ floorPts: 20, call: { strike: 8290 }, put: { strike: 8310 } });
  });

  it('ignores quotes of contracts no longer subscribed', () => {
    const recs = run(day([{ at: '14:45:00', conId: 10, bid: 4, ask: 5 }], [INDEX, 11, 12]));
    expect(recs.filter((r) => r.kind === 'trade')).toHaveLength(0);
  });

  it('respects the daily premium budget and the size on offer', () => {
    const quotes = [
      { at: '14:45:00', conId: 10, bid: 4, ask: 5 },
      { at: '14:45:00', conId: 11, bid: 4, ask: 5 },
    ];
    // Budget for one lot only (5 points = EUR 50 + fee).
    expect(run(day(quotes), { maxPremiumEurPerDay: 60 }).filter((r) => r.kind === 'trade')).toHaveLength(1);
    // Nothing on offer: no fill.
    expect(run(day([{ at: '14:45:00', conId: 10, bid: 4, ask: 5, size: 0 }])).filter((r) => r.kind === 'trade')).toHaveLength(0);
  });

  describe('pricing off the index future', () => {
    const FUT = 20;
    const futSpec = (expiry: string): IbContractSpec => ({ ...INDEX_SPEC, conId: FUT, secType: 'FUT', localSymbol: 'FCEZ6', tradingClass: 'FCE', multiplier: 10, expiry, minTick: 0.5 });
    /** The future trades 5 points over the index all afternoon, then jumps 20 points at 14:44:50; the index has not followed by 14:45. */
    function withFuture(expiry: string): IbkrEvent[] {
      const evs = day([{ at: '14:45:00', conId: 10, bid: 11, ask: 12 }], [INDEX, 10, 11, 12, FUT]);
      evs.push({ type: 'contracts', recv: T('13:00:00'), specs: [futSpec(expiry)] });
      const q = (at: string, mid: number) => [
        { type: 'tick' as const, recv: T(at), conId: FUT, f: 'BID', v: mid - 0.5 },
        { type: 'tick' as const, recv: T(at), conId: FUT, f: 'ASK', v: mid + 0.5 },
      ];
      evs.push(...q('13:30:00', 8305), ...q('14:44:50', 8325));
      // The index only catches up after the decision.
      evs.push({ type: 'tick', recv: T('14:45:30'), conId: INDEX, f: 'LAST', v: 8320 });
      return evs.sort((a, b) => a.recv - b.recv);
    }
    const runWith = (evs: IbkrEvent[], futureSpot: boolean) => {
      const out: EngineRecord[] = [];
      const spots: number[] = [];
      const e = new WindowEngine('CAC40', { ...CAC40_ENGINE_DEFAULTS, futureSpot, rule: CAC40_DAILY_SETTLEMENT }, (r) => out.push(r), (s) => {
        if (s.t === T('14:45:05')) spots.push(s.spot);
      });
      for (const ev of evs) e.onEvent(ev);
      e.advance(T('15:05:00'));
      return { trades: out.filter((r) => r.kind === 'trade'), spots, futureEvals: e.stats.futureEvals };
    };

    it('sees a move in the future before the index prints it', () => {
      const r = runWith(withFuture('20261218'), true);
      // Spot = 8325 - median basis (4.5 or 5.5: the index alternated 8299.5/8300.5 while the future sat at 8305).
      expect(Math.abs(r.spots[0]! - 8320)).toBeLessThanOrEqual(0.5);
      expect(r.futureEvals).toBeGreaterThan(0);
      expect(r.trades).toHaveLength(1);
      expect(r.trades[0]).toMatchObject({ localSymbol: 'C8290', ask: 12, spotSource: 'future' });
      // With the index alone the 8290 call is worth ~10 and an ask of 12 is not cheap.
      expect(runWith(withFuture('20261218'), false).trades).toHaveLength(0);
    });

    it('ignores a future that expires today (it converges to the settlement average)', () => {
      const r = runWith(withFuture('20261210'), true);
      expect(r.futureEvals).toBe(0);
      expect(r.trades).toHaveLength(0);
    });

    it("prices off the next future when the recorder carries the expiring one too (monthly expiry day)", () => {
      const EXPIRING = 21;
      const evs = withFuture('20261218');
      evs.push({ type: 'contracts', recv: T('13:00:00'), specs: [{ ...futSpec('20261210'), conId: EXPIRING, localSymbol: 'FCEX6' }] });
      evs.push({ type: 'tracking', recv: T('13:00:01'), expiry: '20261210', conIds: [INDEX, 10, 11, 12, FUT, EXPIRING] });
      // The expiring future sits on the running average and never sees the jump.
      for (const at of ['13:30:00', '14:44:50']) {
        evs.push({ type: 'tick', recv: T(at), conId: EXPIRING, f: 'BID', v: 8299.5 }, { type: 'tick', recv: T(at), conId: EXPIRING, f: 'ASK', v: 8300.5 });
      }
      const r = runWith(evs.sort((a, b) => a.recv - b.recv), true);
      expect(r.futureEvals).toBeGreaterThan(0);
      expect(Math.abs(r.spots[0]! - 8320)).toBeLessThanOrEqual(0.5);
      expect(r.trades).toHaveLength(1);
      expect(r.trades[0]).toMatchObject({ localSymbol: 'C8290', spotSource: 'future' });
    });
  });

  it("with the parity filter, skips options that are cheap only against our forward, not the market's", () => {
    // Index at 8300; the market's calls and puts imply a forward of 8305 (C - P = 15, 5, -5 at 8290, 8300, 8310).
    const extra = [spec(13, 'P', 8290), spec(14, 'C', 8310), spec(15, 'C', 8300), spec(16, 'P', 8300)];
    const evs = day(
      [
        { at: '14:45:00', conId: 10, bid: 14.9, ask: 15.1 },
        { at: '14:45:00', conId: 13, bid: 0.05, ask: 0.1 },
        { at: '14:45:00', conId: 15, bid: 4.9, ask: 5.1 },
        { at: '14:45:00', conId: 16, bid: 0.05, ask: 0.1 },
        { at: '14:45:00', conId: 14, bid: 0.05, ask: 0.1 },
        { at: '14:45:00', conId: 11, bid: 5, ask: 5.2 },
      ],
      [INDEX, 10, 11, 12, 13, 14, 15, 16],
    );
    evs.unshift({ type: 'contracts', recv: T('13:00:00'), specs: [INDEX_SPEC, C8290, P8310, C8400, ...extra] });
    const go = (parityFilter: { maxPairSpreadPts: number; minPairs: number } | undefined) => {
      const out: EngineRecord[] = [];
      const e = new WindowEngine('CAC40', { ...CAC40_ENGINE_DEFAULTS, parityFilter, rule: CAC40_DAILY_SETTLEMENT }, (r) => out.push(r));
      for (const ev of evs) e.onEvent(ev);
      e.advance(T('15:05:00'));
      return { trades: out.filter((r) => r.kind === 'trade'), parityEvals: e.stats.parityEvals };
    };
    // Against our forward (8300) the 8310 put at 5.2 is worth ~10: a buy without the filter.
    const without = go(undefined);
    expect(without.trades.some((t) => t.kind === 'trade' && t.localSymbol === 'P8310')).toBe(true);
    // Against the market's 8305 it is worth ~5: no edge, no buy while the market's forward still means something.
    const withFilter = go({ maxPairSpreadPts: 1, minPairs: 3 });
    expect(withFilter.parityEvals).toBeGreaterThan(0);
    expect(withFilter.trades.filter((t) => t.kind === 'trade' && t.right === 'P' && t.knownFraction < 0.95)).toHaveLength(0);
    // In the last minute, with 95% of the average fixed at 8300, quotes still implying 8305 are stale,
    // the filter stands aside, and the put is bought: the stale-quote edge is kept.
    expect(withFilter.trades.every((t) => t.kind !== 'trade' || t.knownFraction >= 0.95)).toBe(true);
  });

  it('records a hypothetical credit spread when a bid is rich, with its capped risk, and settles it', () => {
    // The 8290 call is worth ~10 but bid 15; the 8400 call is offered at 0.1 as the wing.
    const recs = run(day([
      { at: '14:45:00', conId: 10, bid: 15, ask: 15.2 },
      { at: '14:45:00', conId: 12, bid: 0.05, ask: 0.1 },
    ]));
    const spreads = recs.filter((r) => r.kind === 'sellSpread');
    expect(spreads).toHaveLength(1);
    expect(spreads[0]).toMatchObject({ right: 'C', short: { localSymbol: 'C8290', bid: 15 }, long: { localSymbol: 'C8400', ask: 0.1 }, width: 110 });
    if (spreads[0]?.kind !== 'sellSpread') throw new Error('no spread');
    expect(spreads[0].credit).toBeCloseTo(14.9, 9);
    expect(spreads[0].maxLossEur).toBeCloseTo((110 - 14.9) * 10 + 2 * 1.23, 6);
    // No buys: the sell side never touches the buy-only decisions.
    expect(recs.filter((r) => r.kind === 'trade')).toHaveLength(0);
    const result = recs.find((r) => r.kind === 'result');
    if (result?.kind !== 'result') throw new Error('no result');
    expect(result.sellSpreads).toHaveLength(1);
    expect(result.sellPnlEur).toBeCloseTo((14.9 - (result.edsp! - 8290)) * 10 - 2 * 1.23, 6);
    // Off when not configured.
    expect(run(day([{ at: '14:45:00', conId: 10, bid: 15, ask: 15.2 }, { at: '14:45:00', conId: 12, bid: 0.05, ask: 0.1 }]), { shadowSells: undefined }).filter((r) => r.kind === 'sellSpread')).toHaveLength(0);
  });

  describe('the strong profile (near-certain buys, for real money)', () => {
    const trades = (recs: EngineRecord[]) => recs.filter((r): r is Extract<EngineRecord, { kind: 'trade' }> => r.kind === 'trade');

    it('buys a quote far under its value and writes down the stressed win probability', () => {
      // Quiet index at 8300, 15 minutes left: the 8290 call at 5 pays back unless the average falls 5 points.
      const t = trades(run(day([{ at: '14:45:00', conId: 10, bid: 4, ask: 5 }]), { winProb: { min: 0.95, sdStress: 1.5 } }));
      expect(t).toHaveLength(1);
      expect(t[0]!.reason).toBe('model');
      expect(t[0]!.winProb).toBeGreaterThanOrEqual(0.95);
      // The ordinary profile writes no win probability.
      expect(trades(run(day([{ at: '14:45:00', conId: 10, bid: 4, ask: 5 }])))[0]!.winProb).toBeUndefined();
    });

    it('leaves alone an edge that is real on average but far from certain', () => {
      // The same quote with a volatility 12 times higher, on offer for one minute: still cheap on
      // average (the ordinary profile buys it), but the average can easily settle under 8295.
      const quotes = [
        { at: '14:45:00', conId: 10, bid: 4, ask: 5 },
        { at: '14:46:00', conId: 10, bid: -1, ask: -1, size: 0 },
      ];
      expect(trades(run(day(quotes), { volScale: 12 }))).toHaveLength(1);
      expect(trades(run(day(quotes), { volScale: 12, winProb: { min: 0.95, sdStress: 1.5 } }))).toHaveLength(0);
      // Left standing, the same quote becomes near-certain late in the window, once most of the
      // average is fixed around 8300: the strong profile buys it then, not before.
      const late = trades(run(day([{ at: '14:45:00', conId: 10, bid: 4, ask: 5 }]), { volScale: 12, winProb: { min: 0.95, sdStress: 1.5 } }));
      expect(late).toHaveLength(1);
      expect(late[0]!.t).toBeGreaterThan(T('14:50:00'));
      expect(late[0]!.knownFraction).toBeGreaterThan(0.5);
    });

    it('gives each arbitrage leg its model value, so the stale leg can be told from the hedge', () => {
      const t = trades(run(day([
        { at: '14:20:00', conId: 10, bid: 2, ask: 3 },
        { at: '14:20:00', conId: 11, bid: 3, ask: 4 },
      ]), { edgeMinPts: 100 }));
      expect(t.map((x) => x.reason)).toEqual(['arbitrage', 'arbitrage']);
      // Index 8300: the 8290 call and the 8310 put are each worth about 10.
      for (const x of t) expect(x.value).toBeGreaterThan(8);
    });

    it('lets a held leg hedge one arbitrage pair only', () => {
      // C8290 + P8310 (floor 20) and C8295 + P8310 (floor 15) both cost 7: the put can hedge only one call.
      const C8295 = spec(13, 'C', 8295);
      const evs = day(
        [
          { at: '14:20:00', conId: 10, bid: 2, ask: 3 },
          { at: '14:20:00', conId: 13, bid: 2, ask: 3 },
          { at: '14:20:00', conId: 11, bid: 3, ask: 4 },
        ],
        [INDEX, 10, 11, 12, 13],
      );
      evs.unshift({ type: 'contracts', recv: T('13:00:00'), specs: [INDEX_SPEC, C8290, P8310, C8400, C8295] });
      const recs = run(evs, { edgeMinPts: 100 });
      expect(recs.filter((r) => r.kind === 'arbitrage')).toHaveLength(2);
      const t = trades(recs);
      expect(t.map((x) => x.localSymbol).sort()).toEqual(['C8290', 'P8310']);
    });

    it('buys an arbitrage pair only once it locks in the minimum, looking again while it stands', () => {
      // 14:20: 9.7 + 9.7 + fees is 0.35 under the floor of 20: seen, too thin. 14:30: the call's ask
      // drops to 5 while the put's stays: 5 points locked in, bought.
      const recs = run(
        day([
          { at: '14:20:00', conId: 10, bid: 9, ask: 9.7 },
          { at: '14:20:00', conId: 11, bid: 9, ask: 9.7 },
          { at: '14:30:00', conId: 10, bid: 4, ask: 5 },
        ]),
        { edgeMinPts: 100, arbMinEdgePts: 1 },
      );
      expect(recs.filter((r) => r.kind === 'arbitrage')).toHaveLength(1);
      const t = trades(recs);
      expect(t).toHaveLength(2);
      expect(t.every((x) => x.reason === 'arbitrage' && x.t > T('14:30:00'))).toBe(true);
      expect(t.map((x) => x.ask).sort()).toEqual([5, 9.7]);
      // Without a minimum the thin pair is taken at first sight, as before.
      const before = trades(run(day([
        { at: '14:20:00', conId: 10, bid: 9, ask: 9.7 },
        { at: '14:20:00', conId: 11, bid: 9, ask: 9.7 },
      ]), { edgeMinPts: 100 }));
      expect(before).toHaveLength(2);
    });

    it('ships with a 95% rule at 1.5 standard deviations, a EUR 10 arbitrage minimum and no hypothetical sells', () => {
      expect(CAC40_STRONG_DEFAULTS.winProb).toEqual({ min: 0.95, sdStress: 1.5 });
      expect(CAC40_STRONG_DEFAULTS.arbMinEdgePts).toBe(1);
      expect(CAC40_STRONG_DEFAULTS.shadowSells).toBeUndefined();
    });
  });

  it('computes the probability that a buy pays back its ask and fee, at the least favourable mean', () => {
    const n = (mean: number, sd: number) => ({ mean, sd, tail: 'normal' as const });
    // Call 100 at 5 + 0.1: breakeven 105.1; mean 110, sd 2: z = 2.45.
    expect(winProbability('C', 100, 5, 0.1, [n(110, 2)], 1)).toBeCloseTo(0.99286, 4);
    // The same at twice the standard deviation: z = 1.225.
    expect(winProbability('C', 100, 5, 0.1, [n(110, 2)], 2)).toBeCloseTo(0.88971, 4);
    // Two candidate means: the lower one decides for a call, the higher one for a put.
    expect(winProbability('C', 100, 5, 0.1, [n(110, 2), n(107, 2)], 1)).toBeCloseTo(winProbability('C', 100, 5, 0.1, [n(107, 2)], 1), 12);
    expect(winProbability('P', 100, 5, 0.1, [n(90, 2), n(93, 2)], 1)).toBeCloseTo(winProbability('P', 100, 5, 0.1, [n(93, 2)], 1), 12);
    expect(winProbability('P', 100, 5, 0.1, [n(90, 2)], 1)).toBeCloseTo(0.99286, 4);
    // Nothing left to move: certain one way or the other.
    expect(winProbability('C', 100, 5, 0.1, [n(110, 0)], 1.5)).toBe(1);
    expect(winProbability('C', 100, 5, 0.1, [n(104, 0)], 1.5)).toBe(0);
  });

  it('computes settlement P&L after fees', () => {
    expect(tradePnlEur({ right: 'C', strike: 8290, ask: 5 }, 8300, 10, 1.23)).toBeCloseTo(48.77, 6);
    expect(tradePnlEur({ right: 'P', strike: 8290, ask: 5 }, 8300, 10, 1.23)).toBeCloseTo(-51.23, 6);
  });
});

describe('usOpenParisMin', () => {
  it('is 15:30 Paris most of the year and 14:30 in the clock-change gaps', async () => {
    const { usOpenParisMin } = await import('../../../src/euronext/calendar.js');
    expect(usOpenParisMin('2026-12-10')).toBe(930);
    expect(usOpenParisMin('2026-07-01')).toBe(930);
    // US summer time from 8 March 2026, Europe's from 29 March.
    expect(usOpenParisMin('2026-03-10')).toBe(870);
    // Europe back to winter time on 25 October 2026, the US on 1 November.
    expect(usOpenParisMin('2026-10-28')).toBe(870);
    expect(usOpenParisMin('2026-11-02')).toBe(930);
  });
});
