import type { EngineRecord } from './windowEngine.js';

/**
 * Live shadow against a replay of the same day's recording. Both run
 * WindowEngine on the same events, so every decision should appear in both,
 * at the same evaluation step and price. Anything else is a finding: a
 * restart mid-day (the live engine forgets its limits), events the live
 * engine saw but the recording lacks, or code that changed in between.
 */
export interface DecisionMatch {
  key: string;
  liveT: number;
  replayT: number;
  /** Price of the decision: ask (buy), cost in points (arbitrage pair) or credit (sell spread). */
  livePrice: number;
  replayPrice: number;
}

export interface ShadowComparison {
  matched: DecisionMatch[];
  liveOnly: Array<{ key: string; t: number; price: number }>;
  replayOnly: Array<{ key: string; t: number; price: number }>;
  edsp: { live: number | undefined; replay: number | undefined };
}

type Decision = { key: string; t: number; price: number };

function decisions(recs: EngineRecord[]): Decision[] {
  const out: Decision[] = [];
  for (const r of recs) {
    if (r.kind === 'trade') out.push({ key: `buy ${r.localSymbol}`, t: r.t, price: r.ask });
    else if (r.kind === 'arbitrage') out.push({ key: `arbitrage C${r.call.strike} + P${r.put.strike}`, t: r.t, price: r.costPts });
    else if (r.kind === 'sellSpread') out.push({ key: `sell ${r.short.localSymbol} / buy ${r.long.localSymbol}`, t: r.t, price: r.credit });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Pair each live decision with the replay's decision of the same key nearest in time (at most `maxGapMs` apart). */
export function compareShadow(live: EngineRecord[], replay: EngineRecord[], maxGapMs = 60_000): ShadowComparison {
  const l = decisions(live);
  const r = decisions(replay);
  const used = new Set<number>();
  const matched: DecisionMatch[] = [];
  const liveOnly: Decision[] = [];
  for (const d of l) {
    let best = -1;
    for (let i = 0; i < r.length; i++) {
      if (used.has(i) || r[i]!.key !== d.key || Math.abs(r[i]!.t - d.t) > maxGapMs) continue;
      if (best < 0 || Math.abs(r[i]!.t - d.t) < Math.abs(r[best]!.t - d.t)) best = i;
    }
    if (best < 0) liveOnly.push(d);
    else {
      used.add(best);
      matched.push({ key: d.key, liveT: d.t, replayT: r[best]!.t, livePrice: d.price, replayPrice: r[best]!.price });
    }
  }
  const replayOnly = r.filter((_, i) => !used.has(i));
  const result = (recs: EngineRecord[]) => recs.filter((x): x is Extract<EngineRecord, { kind: 'result' }> => x.kind === 'result').at(-1)?.edsp;
  return { matched, liveOnly, replayOnly, edsp: { live: result(live), replay: result(replay) } };
}
