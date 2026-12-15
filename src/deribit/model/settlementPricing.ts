import { clamp, unitCdf } from '../../shared/model/stats.js';

/**
 * Fair value of Deribit options from the distribution of the delivery price.
 *
 * Deribit settles options on the average of its index over the 30 minutes
 * before expiry, sampled every `tickSec` seconds. Inside that window part of
 * the average is already fixed; only the remaining ticks are uncertain. This
 * is the same idea as the project's first model, for Polymarket's 60-second Up/Down markets,
 * applied to a longer window and to option payoffs instead of a binary bet:
 *
 *   F = (1/N) * sum_k S(t_k)
 *
 * Known ticks are the index values already observed. Unknown ticks are a
 * driftless random walk started from the current (lead-adjusted) index
 * estimate. The variance of a sum of random-walk values has an exact closed
 * form, so the distribution of F costs microseconds.
 *
 * The tick rule is a parameter; Deribit's, measured from the recordings, is
 * DERIBIT_SETTLEMENT below. The recorder's daily settlement check
 * (src/deribit/settlement.ts) re-verifies it against every delivery price.
 */

/**
 * Deribit's averaging rule, confirmed on 2026-12-05 for BTC (44857.87) and ETH
 * (1408.86) to the cent: 450 samples at 07:30:00, 07:30:04, ..., 07:59:56
 * (`start` alignment: the last sample is 4 s BEFORE expiry, so the delivery
 * price is fully known at 07:59:56), each the latest published index value
 * a few tens of milliseconds after the sample time. Backing the individual
 * samples out of Deribit's running estimate (estimated_expiration_price, every
 * 4 s) and comparing them with the recorded index prints: any delay from 10 to
 * 30 ms reproduces 893-894 of the 900 BTC+ETH samples (none: 882); the few
 * left are prints landing within milliseconds of the sample. 20 ms is used.
 */
export const DERIBIT_SETTLEMENT = { windowSec: 1800, tickSec: 4, align: 'start', sampleDelayMs: 20 } as const;

/**
 * Euronext CAC 40 index options (daily, weekly and monthly) and futures: the
 * EDSP is "the arithmetic mean of all index values calculated and disseminated
 * between 15:40 and 16:00 CET/CEST, rounded to two decimal places" (contract
 * specification updated 2026-12-01; the CAC 40 is published every 15 seconds,
 * CAC rulebook). That is 81 values, 15:40:00 to 16:00:00 inclusive (`both`).
 * Checked on 2026-12-10 against Euronext's running "Options liquidation index":
 * the samples backed out of it match the published index at 79 of 80 points
 * (the 80th is a value missing from the download), and the 81-value mean is
 * 8339.664 against an official 8339.66. (An older daily-option text said "at
 * one minute intervals": 21 values gave 8339.54, which does not match.)
 * Expiry is 16:00 Paris time; see src/euronext/calendar.ts for the UTC instant.
 */
export const CAC40_DAILY_SETTLEMENT = { windowSec: 1200, tickSec: 15, align: 'both', sampleDelayMs: 0 } as const;

/**
 * Euronext AEX index options (daily, weekly and monthly): the EDSP is "the
 * average of the AEX-index values calculated and disseminated at one minute
 * intervals between, and including, 15:30 and 16:00 CET", rounded to two
 * decimals (Euronext contract specifications, checked 2026-12-11): 31 values.
 */
export const AEX_SETTLEMENT = { windowSec: 1800, tickSec: 60, align: 'both', sampleDelayMs: 0 } as const;

/** Where the averaging samples sit in the window (see settlementTicks). */
export type TickAlign = 'end' | 'start' | 'both';

export type Tail = 'normal' | 't4';

export interface SettlementInput {
  nowMs: number;
  expiryMs: number;
  /** Averaging window before expiry (Deribit: 1800 s). */
  windowSec: number;
  /** Seconds between averaging samples (Deribit's total_ticks gives windowSec / totalTicks). */
  tickSec: number;
  /** `end`: ticks at start+tick .. expiry; `start`: start .. expiry-tick (Deribit); `both`: start .. expiry inclusive (Euronext). */
  align: TickAlign;
  /** The sampler reads the index this long after each nominal tick time (Deribit: ~20 ms). Default 0. */
  sampleDelayMs?: number;
  /** Index value the averaging sampler read at time t (last print at or before t), or undefined if unknown. */
  indexAt: (tMs: number) => number | undefined;
  /** Best estimate of the index right now. */
  spotNow: number;
  /** Variance ($^2) of that estimate. */
  spotNowVar: number;
  /** Random-walk volatility of the index, $ per sqrt(second). */
  sigma: number;
  /**
   * Optional time-of-day multiplier on `sigma` at instant t (ms): the index is
   * livelier after the US open than before it, so the variance still to come
   * is sigma^2 * integral of profile(t)^2 dt rather than sigma^2 * time.
   * Each interval between unknown ticks uses the profile at its midpoint.
   */
  volProfile?: (tMs: number) => number;
  /** Reconstruction noise ($) between our tick values and Deribit's. */
  basisSd: number;
  tail: Tail;
}

export interface SettlementDistribution {
  ok: true;
  mean: number;
  sd: number;
  tail: Tail;
  ticksTotal: number;
  ticksKnown: number;
  /** Share of the average already fixed. */
  knownFraction: number;
}

export type SettlementResult = SettlementDistribution | { ok: false; reason: string };

/**
 * Averaging sample times (ms) for an expiry: windowSec / tickSec of them for
 * `start` and `end`, one more for `both` (both ends of the window included).
 */
export function settlementTicks(expiryMs: number, windowSec: number, tickSec: number, align: TickAlign): number[] {
  const n = Math.round(windowSec / tickSec) + (align === 'both' ? 1 : 0);
  const start = expiryMs - windowSec * 1000;
  const first = align === 'end' ? 1 : 0;
  return Array.from({ length: n }, (_, k) => start + (k + first) * tickSec * 1000);
}

export function settlementDistribution(i: SettlementInput): SettlementResult {
  if (!(i.tickSec > 0) || !(i.windowSec > 0)) return { ok: false, reason: 'bad window' };
  const ratio = i.windowSec / i.tickSec;
  if (Math.abs(ratio - Math.round(ratio)) > 1e-9) return { ok: false, reason: 'tickSec must divide windowSec' };
  if (!(i.spotNow > 0) || !(i.sigma >= 0) || !(i.spotNowVar >= 0) || !(i.basisSd >= 0)) return { ok: false, reason: 'bad inputs' };
  const ticks = settlementTicks(i.expiryMs, i.windowSec, i.tickSec, i.align);
  const n = ticks.length;
  let knownSum = 0;
  let known = 0;
  const unknownSec: number[] = [];
  const delay = i.sampleDelayMs ?? 0;
  for (const nominal of ticks) {
    const t = nominal + delay;
    if (t <= i.nowMs) {
      const v = i.indexAt(t);
      if (v === undefined) return { ok: false, reason: `index history missing at ${new Date(t).toISOString()}` };
      knownSum += v;
      known++;
    } else {
      unknownSec.push((t - i.nowMs) / 1000);
    }
  }
  const m = unknownSec.length;
  // Var(sum_j Z(u_j)) for a random walk Z(0) = 0 with ascending u: sum over intervals of dt * (ticks still ahead)^2.
  let walk = 0;
  let prev = 0;
  for (let j = 0; j < m; j++) {
    const u = unknownSec[j]!;
    const f = i.volProfile ? i.volProfile(i.nowMs + ((u + prev) / 2) * 1000) : 1;
    walk += (u - prev) * f * f * (m - j) ** 2;
    prev = u;
  }
  const mean = (knownSum + m * i.spotNow) / n;
  const variance = (i.sigma * i.sigma * walk + i.spotNowVar * m * m) / (n * n) + i.basisSd * i.basisSd;
  return { ok: true, mean, sd: Math.sqrt(variance), tail: i.tail, ticksTotal: n, ticksKnown: known, knownFraction: known / n };
}

// ------------------------------------------------------------- distribution

/** Standard normal quantile (Acklam's rational approximation, relative error < 1.2e-9). */
export function normalQuantile(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  }
  if (p > 1 - lo) return -normalQuantile(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}

/** Student-t(4) quantile in closed form (Shaw, 2006). */
export function t4Quantile(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;
  const alpha = 4 * p * (1 - p);
  const sa = Math.sqrt(alpha);
  const q = Math.cos(Math.acos(clamp(sa, -1, 1)) / 3) / sa;
  return Math.sign(p - 0.5) * 2 * Math.sqrt(Math.max(0, q - 1));
}

/** Quantile of the unit-variance distribution (t4 is rescaled by 1/sqrt(2) to variance 1). */
export function unitQuantile(p: number, tail: Tail): number {
  return tail === 'normal' ? normalQuantile(p) : t4Quantile(p) / Math.SQRT2;
}

/**
 * E[g(F)] for F = mean + sd * Z, Z unit-variance normal or t4, integrated in
 * probability space: uniform midpoint cells over the body, and cells that
 * halve in width towards 0 and 1 for the tails, so a heavy tail is integrated
 * rather than cut off at the last grid cell. Both distributions are
 * symmetric, so the upper tail uses Q(1 - u) = -Q(u), which stays exact
 * where 1 - u would round to 1.
 */
export function expectation(d: { mean: number; sd: number; tail: Tail }, g: (x: number) => number, points = 4000): number {
  if (!(d.sd > 0)) return g(d.mean);
  const { z, w } = quadratureNodes(d.tail, points);
  let s = 0;
  for (let i = 0; i < z.length; i++) s += w[i]! * g(d.mean + d.sd * z[i]!);
  return s;
}

const nodeCache = new Map<string, { z: Float64Array; w: Float64Array }>();

/**
 * Unit-distribution nodes and weights for `expectation`. They depend only on
 * the tail and the grid, so they are built once: a replay prices thousands of
 * options a minute and would otherwise spend its time in quantile functions.
 */
function quadratureNodes(tail: Tail, points: number): { z: Float64Array; w: Float64Array } {
  const key = `${tail}:${points}`;
  const hit = nodeCache.get(key);
  if (hit) return hit;
  const h = 1 / points;
  const z: number[] = [];
  const w: number[] = [];
  for (let k = 1; k < points - 1; k++) {
    z.push(unitQuantile((k + 0.5) * h, tail));
    w.push(h);
  }
  // Tails (0, h] and [1 - h, 1): cells [c, 2c] for c = h/2, h/4, ...; the mass left out is below 1e-17.
  let c = h;
  for (let j = 0; j < 48; j++) {
    c /= 2;
    const q = unitQuantile(1.5 * c, tail);
    z.push(q, -q);
    w.push(c, c);
  }
  const nodes = { z: Float64Array.from(z), w: Float64Array.from(w) };
  nodeCache.set(key, nodes);
  return nodes;
}

export type Payout = 'inverse' | 'linear';

export interface OptionValue {
  /**
   * Fair premium in the option's own price unit, directly comparable with
   * Deribit's quotes: BTC/ETH per contract for inverse options, USD for linear.
   */
  value: number;
  /** Probability of finishing in the money. */
  probItm: number;
}

/**
 * Fair value at expiry of a Deribit option given the delivery-price
 * distribution. Inverse ("reversed") options pay max(F-K, 0)/F BTC for a call
 * and max(K-F, 0)/F for a put; linear options pay the USD difference.
 */
export function optionValue(
  d: { mean: number; sd: number; tail: Tail },
  strike: number,
  type: 'call' | 'put',
  payout: Payout,
  points = 4000,
): OptionValue {
  const intrinsic = type === 'call' ? (f: number) => Math.max(f - strike, 0) : (f: number) => Math.max(strike - f, 0);
  // An index can't go to zero within an hour; the floor only guards the far tail of the approximation.
  const floor = Math.max(d.mean * 1e-3, 1e-9);
  const g = payout === 'inverse' ? (f: number) => intrinsic(f) / Math.max(f, floor) : intrinsic;
  const value = expectation(d, g, points);
  const z = d.sd > 0 ? (strike - d.mean) / d.sd : d.mean > strike ? -Infinity : Infinity;
  const below = d.sd > 0 ? unitCdf(z, d.tail) : d.mean < strike ? 1 : 0;
  return { value, probItm: type === 'call' ? 1 - below : below };
}
