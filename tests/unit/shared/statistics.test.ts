import { describe, expect, it } from 'vitest';
import {
  binomialInterval,
  bootstrapMeanInterval,
  incompleteBeta,
  incompleteBetaInverse,
  logGamma,
  mean,
  meanInterval,
  sampleVariance,
  seededUniform,
  standardError,
  studentTCdf,
  studentTQuantile,
  windowsNeeded,
  zeroEdgeTest,
  type WindowBet,
} from '../../../src/shared/analysis/statistics.js';
import { t4Cdf } from '../../../src/shared/model/stats.js';
import { rng } from './helpers.js';

describe('special functions (against closed forms)', () => {
  it('logGamma', () => {
    expect(logGamma(1)).toBeCloseTo(0, 12);
    expect(logGamma(5)).toBeCloseTo(Math.log(24), 12);
    expect(logGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 12);
    expect(logGamma(171)).toBeCloseTo(706.5730622457874, 8); // ln(170!)
    expect(logGamma(0.25)).toBeCloseTo(1.2880225246980774, 10);
  });

  it('incompleteBeta', () => {
    for (const x of [0, 0.1, 0.37, 0.9, 1]) expect(incompleteBeta(x, 1, 1)).toBeCloseTo(x, 12); // uniform
    expect(incompleteBeta(0.5, 2, 3)).toBeCloseTo(0.6875, 12);
    // Binomial tail identity: I_x(k, n-k+1) = P(Bin(n, x) >= k). n = 6, k = 2, x = 0.3.
    expect(incompleteBeta(0.3, 2, 5)).toBeCloseTo(1 - (0.7 ** 6 + 6 * 0.3 * 0.7 ** 5), 12);
    // Symmetry: I_x(a, b) = 1 - I_{1-x}(b, a).
    expect(incompleteBeta(0.83, 7.5, 2.25)).toBeCloseTo(1 - incompleteBeta(0.17, 2.25, 7.5), 12);
    // Extreme shape, as used for a 99% bucket with thousands of observations.
    expect(incompleteBeta(0.99, 1980, 21)).toBeGreaterThan(0.4);
    expect(incompleteBeta(0.99, 1980, 21)).toBeLessThan(0.6);
  });

  it('incompleteBetaInverse round-trips', () => {
    for (const [p, a, b] of [
      [0.025, 5, 6],
      [0.975, 50, 1],
      [0.5, 0.5, 0.5],
      [0.1, 300, 4],
    ] as const) {
      expect(incompleteBeta(incompleteBetaInverse(p, a, b), a, b)).toBeCloseTo(p, 10);
    }
  });

  it('studentTCdf and quantile', () => {
    expect(studentTCdf(0, 7)).toBe(0.5);
    expect(studentTCdf(1, 1)).toBeCloseTo(0.75, 12); // Cauchy: 1/2 + atan(1)/pi
    expect(studentTCdf(-1, 1)).toBeCloseTo(0.25, 12);
    expect(studentTCdf(2, 10)).toBeCloseTo(0.9633059826, 9);
    // Independent closed form for 4 degrees of freedom (model/stats.ts).
    for (const t of [-6, -2.5, -0.3, 0.7, 1.9, 4.2]) expect(studentTCdf(t, 4)).toBeCloseTo(t4Cdf(t), 12);
    // Textbook critical values.
    expect(studentTQuantile(0.975, 10)).toBeCloseTo(2.2281388520, 8);
    expect(studentTQuantile(0.975, 1)).toBeCloseTo(12.7062047362, 7);
    expect(studentTQuantile(0.95, 30)).toBeCloseTo(1.6972608866, 8);
    expect(studentTQuantile(0.025, 10)).toBeCloseTo(-2.2281388520, 8);
    expect(studentTQuantile(0.975, 1e6)).toBeCloseTo(1.959966, 4); // -> normal
  });
});

describe('intervals', () => {
  it('basic moments', () => {
    const xs = [2, 4, 4, 4, 5, 5, 7, 9];
    expect(mean(xs)).toBe(5);
    expect(sampleVariance(xs)).toBeCloseTo(32 / 7, 12);
    expect(standardError(xs)).toBeCloseTo(Math.sqrt(32 / 7 / 8), 12);
    expect(Number.isNaN(sampleVariance([1]))).toBe(true);
  });

  it('exact binomial interval', () => {
    // All successes / no successes have closed forms: (alpha/2)^(1/n).
    const all = binomialInterval(50, 50);
    expect(all.hi).toBe(1);
    expect(all.lo).toBeCloseTo(0.025 ** (1 / 50), 10);
    const none = binomialInterval(0, 50);
    expect(none.lo).toBe(0);
    expect(none.hi).toBeCloseTo(1 - 0.025 ** (1 / 50), 10);
    // Published Clopper-Pearson value for 5 of 10.
    const half = binomialInterval(5, 10);
    expect(half.lo).toBeCloseTo(0.187086, 5);
    expect(half.hi).toBeCloseTo(0.812914, 5);
    expect(binomialInterval(0, 0)).toEqual({ lo: 0, hi: 1 });
  });

  it('exact binomial interval covers the truth at least 95% of the time', () => {
    const r = rng(7);
    const p = 0.97;
    const n = 120;
    let covered = 0;
    const trials = 2000;
    for (let t = 0; t < trials; t++) {
      let k = 0;
      for (let i = 0; i < n; i++) if (r.uniform() < p) k++;
      const ci = binomialInterval(k, n);
      if (ci.lo <= p && p <= ci.hi) covered++;
    }
    expect(covered / trials).toBeGreaterThanOrEqual(0.95);
  });

  it('t interval for a mean', () => {
    const ci = meanInterval([2, 4, 4, 4, 5, 5, 7, 9]);
    const half = 2.3646242516 * Math.sqrt(32 / 7 / 8); // t(0.975, 7)
    expect(ci.lo).toBeCloseTo(5 - half, 7);
    expect(ci.hi).toBeCloseTo(5 + half, 7);
  });

  it('bootstrap interval agrees with the t interval on well-behaved data and is deterministic', () => {
    const r = rng(11);
    const xs = Array.from({ length: 400 }, () => 3 + 2 * r.normal());
    const t = meanInterval(xs);
    const b = bootstrapMeanInterval(xs, { seed: 5 });
    expect(b.lo).toBeCloseTo(t.lo, 1);
    expect(b.hi).toBeCloseTo(t.hi, 1);
    expect(b.lo).toBeLessThan(mean(xs));
    expect(b.hi).toBeGreaterThan(mean(xs));
    expect(bootstrapMeanInterval(xs, { seed: 5 })).toEqual(b);
  });

  it('seededUniform is uniform on [0, 1) and repeatable', () => {
    const u = seededUniform(99);
    const xs = Array.from({ length: 20000 }, () => u());
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    expect(mean(xs)).toBeCloseTo(0.5, 2);
    expect(sampleVariance(xs)).toBeCloseTo(1 / 12, 2);
    const again = seededUniform(99);
    expect(again()).toBe(xs[0]);
  });
});

describe('zeroEdgeTest', () => {
  /** n one-share bets at an all-in cost of `cost`, of which `wins` won. */
  const bets = (n: number, wins: number, cost: number): WindowBet[] =>
    Array.from({ length: n }, (_, i) => ({ pnlIfUp: 1 - cost, pnlIfDown: -cost, upWon: i < wins }));

  it('fifty straight wins at 97c prove nothing: p = 0.97^50', () => {
    const r = zeroEdgeTest(bets(50, 50, 0.97), { simulations: 200_000, seed: 3 });
    expect(r.observedPnl).toBeCloseTo(1.5, 10);
    expect(r.windows).toBe(50);
    expect(r.pValue).toBeCloseTo(0.97 ** 50, 2); // 0.218
    expect(r.pValue).toBeGreaterThan(0.05);
    // A naive t-test on the same P&L series would see zero variance and "certainty".
    expect(sampleVariance(bets(50, 50, 0.97).map((b) => b.pnlIfUp))).toBeCloseTo(0, 20);
  });

  it('two hundred straight wins at 97c are significant: p = 0.97^200', () => {
    const r = zeroEdgeTest(bets(200, 200, 0.97), { simulations: 200_000, seed: 3 });
    expect(r.pValue).toBeCloseTo(0.97 ** 200, 3); // 0.0023
    expect(r.pValue).toBeLessThan(0.01);
  });

  it('matches the exact binomial tail when losses are present', () => {
    // 100 bets at 90c, 96 won. P(Bin(100, 0.9) >= 96) = I_0.9(96, 5).
    const r = zeroEdgeTest(bets(100, 96, 0.9), { simulations: 400_000, seed: 8 });
    expect(r.pValue).toBeCloseTo(incompleteBeta(0.9, 96, 5), 2);
    expect(r.nullSd).toBeCloseTo(Math.sqrt(100 * 0.9 * 0.1), 10);
    expect(r.z).toBeCloseTo((96 - 90) / 3, 10);
  });

  it('a 97% win rate at 97c is no edge, and a loss-making record is never significant', () => {
    const fair = zeroEdgeTest(bets(1000, 970, 0.97), { seed: 1 });
    expect(fair.observedPnl).toBeCloseTo(0, 9);
    expect(fair.pValue).toBeGreaterThan(0.4);
    expect(fair.pValue).toBeLessThan(0.6);
    const losing = zeroEdgeTest(bets(1000, 955, 0.97), { seed: 1 });
    expect(losing.observedPnl).toBeLessThan(0);
    expect(losing.pValue).toBeGreaterThan(0.95);
  });

  it('is calibrated: fair bets give p < 0.05 about 5% of the time', () => {
    const r = rng(21);
    let significant = 0;
    const trials = 400;
    for (let t = 0; t < trials; t++) {
      const b: WindowBet[] = [];
      for (let i = 0; i < 150; i++) {
        const cost = 0.9 + 0.09 * r.uniform();
        const shares = 5 + 20 * r.uniform();
        b.push({ pnlIfUp: shares * (1 - cost), pnlIfDown: -shares * cost, upWon: r.uniform() < cost });
      }
      if (zeroEdgeTest(b, { simulations: 2000, seed: t + 1 }).pValue < 0.05) significant++;
    }
    // Discrete outcomes make the test slightly conservative; it must not be liberal.
    expect(significant / trials).toBeLessThan(0.08);
    expect(significant / trials).toBeGreaterThan(0.01);
  });

  it('detects a real edge of two cents a share given enough windows', () => {
    const r = rng(5);
    const b: WindowBet[] = [];
    for (let i = 0; i < 2000; i++) b.push({ pnlIfUp: 0.05, pnlIfDown: -0.95, upWon: r.uniform() < 0.97 });
    const res = zeroEdgeTest(b, { seed: 2 });
    expect(res.observedPnl).toBeGreaterThan(0);
    expect(res.pValue).toBeLessThan(0.01);
  });

  it('handles DOWN bets and keeps outcome-independent P&L out of the test', () => {
    const mixed: WindowBet[] = [
      { pnlIfUp: -9.6, pnlIfDown: 0.4, upWon: false }, // bought DOWN at 96c, won
      { pnlIfUp: 0.25, pnlIfDown: 0.25, upWon: true }, // complete set: same either way
      { pnlIfUp: -0.1, pnlIfDown: -0.3, upWon: true }, // lost either way (fees on a hedged position)
    ];
    const r = zeroEdgeTest(mixed, { seed: 4 });
    expect(r.windows).toBe(1);
    expect(r.lockedWindows).toBe(2);
    expect(r.lockedPnl).toBeCloseTo(0.15, 12);
    expect(r.riskPnl).toBeCloseTo(0.4, 12);
    expect(r.observedPnl).toBeCloseTo(0.55, 12);
    expect(r.pValue).toBeCloseTo(0.96, 1); // one fair 96c bet wins 96% of the time
  });

  it('with nothing at risk there is nothing to test', () => {
    expect(zeroEdgeTest([]).pValue).toBe(1);
    expect(zeroEdgeTest([{ pnlIfUp: 1, pnlIfDown: 1, upWon: true }]).pValue).toBe(1);
  });
});

describe('windowsNeeded', () => {
  it('follows (z * sd / edge)^2 with z = 1.645 + 0.842', () => {
    expect(windowsNeeded(0.02, 0.17)).toBe(Math.ceil(((1.6449 + 0.8416) * 0.17 / 0.02) ** 2));
    expect(windowsNeeded(0, 0.17)).toBe(Infinity);
    expect(windowsNeeded(-0.01, 0.17)).toBe(Infinity);
  });
});
