/**
 * Statistics for deciding whether a measured edge is real or luck.
 *
 * Everything is deterministic: resampling uses a seeded generator, so the same
 * data always produces the same report.
 */

// ------------------------------------------------------------------ basics

export function sum(xs: readonly number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s;
}

export function mean(xs: readonly number[]): number {
  return xs.length === 0 ? NaN : sum(xs) / xs.length;
}

/** Unbiased sample variance (n - 1). NaN for fewer than two values. */
export function sampleVariance(xs: readonly number[]): number {
  const n = xs.length;
  if (n < 2) return NaN;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) ** 2;
  return s / (n - 1);
}

/** Standard error of the mean. */
export function standardError(xs: readonly number[]): number {
  return Math.sqrt(sampleVariance(xs) / xs.length);
}

/** Linear-interpolated quantile of an ascending array. */
export function quantileSorted(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = Math.min(1, Math.max(0, q)) * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

// ------------------------------------------------------------------ random

/** Deterministic uniform generator on [0, 1) (mulberry32). */
export function seededUniform(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------- special functions

/** ln Gamma(x) for x > 0 (Lanczos, g = 7, n = 9; relative error ~1e-15). */
export function logGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) {
    // Reflection: Gamma(x) Gamma(1 - x) = pi / sin(pi x).
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  }
  const y = x - 1;
  let a = c[0]!;
  const t = y + 7.5;
  for (let i = 1; i < 9; i++) a += c[i]! / (y + i);
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Regularized incomplete beta function I_x(a, b), for a, b > 0 and 0 <= x <= 1. */
export function incompleteBeta(x: number, a: number, b: number): number {
  if (!(a > 0) || !(b > 0)) return NaN;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log1p(-x));
  // The continued fraction converges fast for x < (a + 1) / (a + b + 2); otherwise use symmetry.
  if (x < (a + 1) / (a + b + 2)) return (front * betaContinuedFraction(x, a, b)) / a;
  return 1 - (front * betaContinuedFraction(1 - x, b, a)) / b;
}

/** Continued fraction for the incomplete beta function (modified Lentz). */
function betaContinuedFraction(x: number, a: number, b: number): number {
  const TINY = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 500; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-15) break;
  }
  return h;
}

/** x with I_x(a, b) = p, by bisection (I is increasing in x). */
export function incompleteBetaInverse(p: number, a: number, b: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 200 && hi - lo > 1e-15; i++) {
    const mid = (lo + hi) / 2;
    if (incompleteBeta(mid, a, b) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** CDF of Student's t with `df` degrees of freedom. */
export function studentTCdf(t: number, df: number): number {
  if (!(df > 0)) return NaN;
  if (t === Infinity) return 1;
  if (t === -Infinity) return 0;
  const tail = 0.5 * incompleteBeta(df / (df + t * t), df / 2, 0.5);
  return t >= 0 ? 1 - tail : tail;
}

/** t with P(T <= t) = p for Student's t with `df` degrees of freedom. */
export function studentTQuantile(p: number, df: number): number {
  if (!(p > 0 && p < 1)) return p <= 0 ? -Infinity : Infinity;
  if (p === 0.5) return 0;
  if (p < 0.5) return -studentTQuantile(1 - p, df);
  let lo = 0;
  let hi = 1;
  while (studentTCdf(hi, df) < p && hi < 1e12) hi *= 2;
  for (let i = 0; i < 200 && hi - lo > 1e-12 * Math.max(1, hi); i++) {
    const mid = (lo + hi) / 2;
    if (studentTCdf(mid, df) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// ---------------------------------------------------- confidence intervals

export interface Interval {
  lo: number;
  hi: number;
}

/**
 * Exact (Clopper-Pearson) confidence interval for a binomial proportion:
 * k successes in n trials. Never narrower than the truth, which is what is
 * wanted when the question is "has this been proven yet?".
 */
export function binomialInterval(k: number, n: number, level = 0.95): Interval {
  if (!(n > 0)) return { lo: 0, hi: 1 };
  const alpha = 1 - level;
  const lo = k <= 0 ? 0 : incompleteBetaInverse(alpha / 2, k, n - k + 1);
  const hi = k >= n ? 1 : incompleteBetaInverse(1 - alpha / 2, k + 1, n - k);
  return { lo, hi };
}

/** Student-t confidence interval for a mean. */
export function meanInterval(xs: readonly number[], level = 0.95): Interval {
  const n = xs.length;
  if (n < 2) return { lo: NaN, hi: NaN };
  const m = mean(xs);
  const half = studentTQuantile(1 - (1 - level) / 2, n - 1) * standardError(xs);
  return { lo: m - half, hi: m + half };
}

export interface BootstrapOptions {
  /** Resamples (default 2000). */
  resamples?: number;
  seed?: number;
  level?: number;
}

/**
 * Percentile bootstrap interval for the mean of independent observations.
 * Makes no normality assumption, so it is the interval of choice for skewed
 * data (many small wins, a rare large loss). It cannot see an event that has
 * not happened yet: for that, see zeroEdgeTest.
 */
export function bootstrapMeanInterval(xs: readonly number[], o: BootstrapOptions = {}): Interval {
  const n = xs.length;
  if (n === 0) return { lo: NaN, hi: NaN };
  const resamples = o.resamples ?? 2000;
  const level = o.level ?? 0.95;
  const uniform = seededUniform(o.seed ?? 1);
  const means = new Array<number>(resamples);
  for (let r = 0; r < resamples; r++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += xs[Math.floor(uniform() * n)]!;
    means[r] = s / n;
  }
  means.sort((a, b) => a - b);
  return { lo: quantileSorted(means, (1 - level) / 2), hi: quantileSorted(means, 1 - (1 - level) / 2) };
}

// ------------------------------------------------------------ zero-edge test

/** One settled window as two possible results: the P&L if UP won and if DOWN won. */
export interface WindowBet {
  pnlIfUp: number;
  pnlIfDown: number;
  /** What actually happened. */
  upWon: boolean;
}

export interface ZeroEdgeResult {
  /** Windows whose result depended on the outcome. */
  windows: number;
  /** Windows whose result was the same under either outcome (e.g. a complete UP + DOWN set). */
  lockedWindows: number;
  observedPnl: number;
  /** P&L of those windows. An outcome test cannot say anything about it, so it is left out. */
  lockedPnl: number;
  /** Outcome-dependent P&L: the quantity being tested. */
  riskPnl: number;
  /** Standard deviation of the outcome-dependent P&L if every position had zero expected value. */
  nullSd: number;
  /** riskPnl / nullSd. */
  z: number;
  /**
   * One-sided p-value: the chance that positions with zero expected value
   * would have made at least riskPnl by luck alone.
   */
  pValue: number;
  /** 5th / 50th / 95th percentile of outcome-dependent P&L under the null. */
  nullQuantiles: { p05: number; p50: number; p95: number };
  simulations: number;
}

export interface ZeroEdgeOptions {
  /** Monte Carlo draws (default 20000). */
  simulations?: number;
  seed?: number;
}

/**
 * "Could this profit be luck?" for binary bets.
 *
 * A P&L series made of bets bought near $1 is deceptive: forty-nine small
 * wins look like a strong, steady edge until the one loss that pays for them
 * all. Averages and t-tests on such a series are badly over-confident,
 * because the sample usually contains too few losses, or none.
 *
 * This test uses what is known exactly instead: the price paid. For each
 * window, the null hypothesis sets the probability of UP to the value that
 * makes the position worth exactly zero on average (for one side bought at an
 * all-in cost of 97c a share: a 97% chance of winning). Outcomes are then
 * re-drawn many times with those probabilities. The p-value is the share of
 * those fair worlds that made at least as much as was actually made.
 *
 * Windows are treated as independent, which holds for outcomes of separate
 * windows but not for a model fault that persists across them.
 */
export function zeroEdgeTest(bets: readonly WindowBet[], o: ZeroEdgeOptions = {}): ZeroEdgeResult {
  const simulations = o.simulations ?? 20_000;
  const uniform = seededUniform(o.seed ?? 1);
  const risky: { q: number; up: number; down: number }[] = [];
  let observedPnl = 0;
  let lockedPnl = 0;
  let lockedWindows = 0;
  let riskPnl = 0;
  let nullVar = 0;
  for (const b of bets) {
    const actual = b.upWon ? b.pnlIfUp : b.pnlIfDown;
    observedPnl += actual;
    // No probability makes a position fair if it wins (or loses) either way.
    const sameSign = b.pnlIfUp * b.pnlIfDown >= 0;
    if (sameSign || Math.abs(b.pnlIfUp - b.pnlIfDown) < 1e-12) {
      lockedPnl += actual;
      lockedWindows++;
      continue;
    }
    // q * pnlIfUp + (1 - q) * pnlIfDown = 0
    const q = -b.pnlIfDown / (b.pnlIfUp - b.pnlIfDown);
    risky.push({ q, up: b.pnlIfUp, down: b.pnlIfDown });
    riskPnl += actual;
    nullVar += q * (1 - q) * (b.pnlIfUp - b.pnlIfDown) ** 2;
  }
  const nullSd = Math.sqrt(nullVar);
  const totals = new Array<number>(simulations);
  let atLeast = 0;
  for (let s = 0; s < simulations; s++) {
    let total = 0;
    for (const r of risky) total += uniform() < r.q ? r.up : r.down;
    totals[s] = total;
    if (total >= riskPnl - 1e-9) atLeast++;
  }
  totals.sort((a, b) => a - b);
  return {
    windows: risky.length,
    lockedWindows,
    observedPnl,
    lockedPnl,
    riskPnl,
    nullSd,
    z: nullSd > 0 ? riskPnl / nullSd : 0,
    // Add-one smoothing: a Monte Carlo p-value is never exactly zero.
    pValue: risky.length === 0 ? 1 : (atLeast + 1) / (simulations + 1),
    nullQuantiles: {
      p05: quantileSorted(totals, 0.05),
      p50: quantileSorted(totals, 0.5),
      p95: quantileSorted(totals, 0.95),
    },
    simulations,
  };
}

/**
 * Roughly how many outcome-dependent windows it takes for an edge of this size
 * to become distinguishable from luck (one-sided 5% test, 80% power), given
 * the average edge per window and the per-window spread under zero edge.
 */
export function windowsNeeded(meanEdgePerWindow: number, nullSdPerWindow: number): number {
  if (!(meanEdgePerWindow > 0) || !(nullSdPerWindow > 0)) return Infinity;
  const z = 1.6449 + 0.8416;
  return Math.ceil(((z * nullSdPerWindow) / meanEdgePerWindow) ** 2);
}
