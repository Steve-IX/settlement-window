import type { IndexHistory } from '../deribit/indexHistory.js';
import { parisOffsetMs } from './calendar.js';

/**
 * Intraday volatility profile: how lively the index is at each time of day,
 * relative to a reference level (1 = the reference). Measured from IBKR's
 * 5-second history (scripts/euronext-window-study.ts): the 15:30 Paris US open
 * roughly doubles the CAC 40's volatility, and the averaging window that
 * follows stays about 1.5 times livelier than the half hour before.
 *
 * Used twice: to take the pattern out of the realized volatility measured
 * over the last minutes (a quiet 15:05-15:30 or a busy 15:30-15:40 then
 * measure the same underlying level), and to put it back over the time still
 * to come in the settlement average.
 */
export interface VolProfile {
  /** Paris minutes after midnight at which each level starts, ascending; before the first, 1. */
  startsMin: number[];
  levels: number[];
}

/** Paris offset per UTC hour: the time-zone lookup is slow and runs for every return. */
const offsetCache = new Map<number, number>();
function parisMinuteOfDay(tMs: number): number {
  const hour = Math.floor(tMs / 3_600_000);
  let off = offsetCache.get(hour);
  if (off === undefined) {
    off = parisOffsetMs(hour * 3_600_000);
    if (offsetCache.size > 10_000) offsetCache.clear();
    offsetCache.set(hour, off);
  }
  return (((tMs + off) % 86_400_000) + 86_400_000) % 86_400_000 / 60_000;
}

export function profileAt(p: VolProfile, tMs: number): number {
  const m = parisMinuteOfDay(tMs);
  let level = 1;
  for (let i = 0; i < p.startsMin.length; i++) {
    if (m >= p.startsMin[i]!) level = p.levels[i]!;
    else break;
  }
  return level;
}

/**
 * Realized variance rate with the time-of-day pattern taken out: each squared
 * return is divided by the profile's square at its midpoint, so the result is
 * the variance rate at profile level 1.
 */
export function deseasonalizedVarianceRate(h: IndexHistory, p: VolProfile, nowMs: number, lookbackMs: number, stepMs: number, minReturns = 20): number | undefined {
  let sum = 0;
  let n = 0;
  let prev = h.valueAt(nowMs - lookbackMs);
  for (let t = nowMs - lookbackMs + stepMs; t <= nowMs + 1e-9; t += stepMs) {
    const v = h.valueAt(t);
    if (v !== undefined && prev !== undefined) {
      const f = profileAt(p, t - stepMs / 2);
      sum += (v - prev) ** 2 / (f * f);
      n++;
    }
    prev = v;
  }
  return n >= minReturns ? sum / (n * (stepMs / 1000)) : undefined;
}

/**
 * Shrink the recent volatility toward the whole session's. Measured on ten
 * years of 1-minute CAC 40 bars (scripts/euronext-vol-forecast.ts, profile and
 * weights fitted on 2016-2021, scored on 2022-2026): forecasting the
 * settlement window's variance from the session so far beat the last 25
 * minutes alone (QLIKE 0.155 against 0.198), and 0.35 recent + 0.60 session
 * + 0.05 previous days did best (0.146).
 *
 * Both rates are measured with the full-day profile `day` taken out, from
 * returns over `stepMs`; the factor is (w R + (1 - w) S) / R, which turns the
 * engine's recent rate into the blend in its own units. Undefined (no change)
 * until the session has `minSessionReturns` returns, e.g. right after a restart.
 */
export function sessionBlendFactor(
  h: IndexHistory,
  day: VolProfile,
  nowMs: number,
  sessionStartMs: number,
  recentMs: number,
  wRecent: number,
  stepMs = 60_000,
  minSessionReturns = 60,
): number | undefined {
  if (nowMs - sessionStartMs < minSessionReturns * stepMs) return undefined;
  const recent = deseasonalizedVarianceRate(h, day, nowMs, recentMs, stepMs, Math.floor((recentMs / stepMs) * 0.6));
  const session = deseasonalizedVarianceRate(h, day, nowMs, nowMs - sessionStartMs, stepMs, minSessionReturns);
  if (recent === undefined || session === undefined || !(recent > 0) || !(session > 0)) return undefined;
  return Math.min(4, Math.max(0.25, wRecent + ((1 - wRecent) * session) / recent));
}
