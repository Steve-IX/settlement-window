import { describe, expect, it } from 'vitest';
import {
  DERIBIT_SETTLEMENT,
  expectation,
  normalQuantile,
  optionValue,
  settlementDistribution,
  settlementTicks,
  t4Quantile,
  unitQuantile,
  type SettlementInput,
} from '../../../src/deribit/model/settlementPricing.js';
import { normCdf, t4Cdf } from '../../../src/shared/model/stats.js';
import { rng } from '../shared/helpers.js';

const EXPIRY = Date.UTC(2026, 11, 5, 8);
const START = EXPIRY - 1_800_000;

describe('settlementTicks', () => {
  it('places 450 ticks four seconds apart, aligned to either end of the window', () => {
    const end = settlementTicks(EXPIRY, 1800, 4, 'end');
    expect(end).toHaveLength(450);
    expect(new Date(end[0]!).toISOString()).toBe('2026-12-05T07:30:04.000Z');
    expect(new Date(end[449]!).toISOString()).toBe('2026-12-05T08:00:00.000Z');
    const start = settlementTicks(EXPIRY, 1800, 4, 'start');
    expect(new Date(start[0]!).toISOString()).toBe('2026-12-05T07:30:00.000Z');
    expect(new Date(start[449]!).toISOString()).toBe('2026-12-05T07:59:56.000Z');
  });
});

describe('Deribit rule (confirmed on the 2026-12-05 delivery prices)', () => {
  it('fixes the delivery price once the 07:59:56 sample is read, 4 s before expiry', () => {
    const r = DERIBIT_SETTLEMENT;
    const ticks = settlementTicks(EXPIRY, r.windowSec, r.tickSec, r.align);
    expect(ticks).toHaveLength(450);
    expect(new Date(ticks[0]!).toISOString()).toBe('2026-12-05T07:30:00.000Z');
    expect(new Date(ticks[449]!).toISOString()).toBe('2026-12-05T07:59:56.000Z');
    const read: number[] = [];
    const base = {
      expiryMs: EXPIRY,
      windowSec: r.windowSec,
      tickSec: r.tickSec,
      align: r.align,
      sampleDelayMs: r.sampleDelayMs,
      indexAt: (t: number) => (read.push(t), 48_000),
      spotNow: 48_000,
      spotNowVar: 0,
      sigma: 6,
      basisSd: 0,
      tail: 'normal' as const,
    };
    const before = settlementDistribution({ ...base, nowMs: EXPIRY - 4000 + 10 }); // 07:59:56.010: last sample not read yet
    const after = settlementDistribution({ ...base, nowMs: EXPIRY - 4000 + 30 });
    if (!before.ok || !after.ok) throw new Error('model failed');
    expect(before.ticksKnown).toBe(449);
    expect(before.sd).toBeGreaterThan(0);
    expect(after.ticksKnown).toBe(450);
    expect(after.sd).toBe(0);
    expect(after.mean).toBe(48_000);
    expect(read.every((t) => t % 4000 === r.sampleDelayMs)).toBe(true); // each sample read 20 ms after its time
  });
});

describe('settlementDistribution', () => {
  const sigma = 6; // $/sqrt(s), about 55% annualised at $48k
  /** A fixed observed path for the past, and the model input for time `now`. */
  function input(now: number, over: Partial<SettlementInput> = {}): SettlementInput {
    const path = (t: number) => 48_000 + 30 * Math.sin((t - START) / 120_000);
    return {
      nowMs: now,
      expiryMs: EXPIRY,
      windowSec: 1800,
      tickSec: 4,
      align: 'end',
      indexAt: (t) => (t <= now ? path(t) : undefined),
      spotNow: path(now) + 5,
      spotNowVar: 0,
      sigma,
      basisSd: 0,
      tail: 'normal',
      ...over,
    };
  }

  /** Monte Carlo of the average: random walk from spotNow at each unknown tick, exact past values. */
  function simulate(i: SettlementInput, trials: number, seed: number): { mean: number; sd: number } {
    const r = rng(seed);
    const ticks = settlementTicks(i.expiryMs, i.windowSec, i.tickSec, i.align);
    const known = ticks.filter((t) => t <= i.nowMs).reduce((a, t) => a + i.indexAt(t)!, 0);
    const future = ticks.filter((t) => t > i.nowMs);
    const xs: number[] = [];
    for (let n = 0; n < trials; n++) {
      let x = i.spotNow;
      let prev = i.nowMs;
      let sum = known;
      for (const t of future) {
        x += i.sigma * Math.sqrt((t - prev) / 1000) * r.normal();
        prev = t;
        sum += x;
      }
      xs.push(sum / ticks.length);
    }
    const mean = xs.reduce((a, b) => a + b, 0) / trials;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (trials - 1));
    return { mean, sd };
  }

  for (const [label, now] of [
    ['10 minutes before the window', START - 600_000],
    ['half-way through the window', START + 900_000],
    ['10 seconds before expiry', EXPIRY - 10_000],
  ] as const) {
    it(`matches a Monte Carlo of the average ${label}`, () => {
      const i = input(now);
      const d = settlementDistribution(i);
      if (!d.ok) throw new Error(d.reason);
      const mc = simulate(i, 12_000, 7);
      expect(Math.abs(d.mean - mc.mean)).toBeLessThan((5 * d.sd) / Math.sqrt(12_000) + 1e-9);
      expect(d.sd / mc.sd).toBeGreaterThan(0.97);
      expect(d.sd / mc.sd).toBeLessThan(1.03);
    });
  }

  it('narrows as the window fills: most of the average is known near expiry', () => {
    const before = settlementDistribution(input(START - 600_000));
    const half = settlementDistribution(input(START + 900_000));
    const late = settlementDistribution(input(EXPIRY - 10_000));
    if (!before.ok || !half.ok || !late.ok) throw new Error('model failed');
    expect(before.knownFraction).toBe(0);
    expect(half.knownFraction).toBeCloseTo(0.5, 2);
    expect(late.ticksTotal - late.ticksKnown).toBe(3); // 07:59:52, :56, 08:00:00
    expect(before.sd).toBeGreaterThan(half.sd);
    expect(half.sd).toBeGreaterThan(20 * late.sd);
    // With 3 of 450 ticks left, sd is a few cents on a $48,000 index.
    expect(late.sd).toBeLessThan(0.2);
  });

  it('is exact once every tick is known, apart from the stated reconstruction noise', () => {
    const d = settlementDistribution(input(EXPIRY + 1000, { basisSd: 0.25 }));
    if (!d.ok) throw new Error(d.reason);
    const ticks = settlementTicks(EXPIRY, 1800, 4, 'end');
    const i = input(EXPIRY + 1000);
    expect(d.mean).toBeCloseTo(ticks.reduce((a, t) => a + i.indexAt(t)!, 0) / 450, 9);
    expect(d.sd).toBeCloseTo(0.25, 12);
    expect(d.knownFraction).toBe(1);
  });

  it('adds the uncertainty of the current index estimate', () => {
    const now = START + 900_000;
    const a = settlementDistribution(input(now));
    const b = settlementDistribution(input(now, { spotNowVar: 4 }));
    if (!a.ok || !b.ok) throw new Error('model failed');
    // 225 unknown ticks of 450 move one-for-one with the estimate: extra sd = 0.5 * 2.
    expect(b.sd ** 2 - a.sd ** 2).toBeCloseTo((0.5 * 2) ** 2, 9);
  });

  it('refuses to price with gaps in the observed ticks or an inconsistent window', () => {
    const now = START + 600_000;
    const gap = settlementDistribution(input(now, { indexAt: (t) => (t <= now && Math.abs(t - (START + 300_000)) > 2000 ? 48_000 : undefined) }));
    expect(gap.ok).toBe(false);
    if (!gap.ok) expect(gap.reason).toContain('07:35:00');
    expect(settlementDistribution(input(now, { tickSec: 7 })).ok).toBe(false);
    expect(settlementDistribution(input(now, { spotNow: 0 })).ok).toBe(false);
  });
});

describe('quantiles', () => {
  it('normal quantile inverts the normal CDF', () => {
    // The reference CDF (erfc, Numerical Recipes) is itself accurate to ~1.2e-7 relative: test to that.
    for (const p of [1e-6, 0.001, 0.02425, 0.1, 0.3, 0.5, 0.77, 0.975, 0.999999]) {
      expect(Math.abs(normCdf(normalQuantile(p)) - p)).toBeLessThan(2e-7 * Math.min(p, 1 - p) + 1e-12);
    }
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 5);
  });

  it('t4 quantile inverts the t4 CDF, and the unit version has variance one', () => {
    for (const p of [1e-6, 0.001, 0.05, 0.25, 0.5, 0.6, 0.95, 0.999, 0.999999]) expect(t4Cdf(t4Quantile(p))).toBeCloseTo(p, 9);
    expect(t4Quantile(0.975)).toBeCloseTo(2.776445, 5); // textbook critical value
    // The variance integral is the hardest case for the tails (x^2 against a 1/x^5 density).
    const v = expectation({ mean: 0, sd: 1, tail: 't4' }, (x) => x * x, 20_000);
    expect(v).toBeGreaterThan(0.99);
    expect(v).toBeLessThan(1.001);
    expect(expectation({ mean: 0, sd: 1, tail: 'normal' }, (x) => x * x)).toBeCloseTo(1, 3); // default 4000-point grid
    expect(unitQuantile(0.9, 't4')).toBeCloseTo(t4Quantile(0.9) / Math.SQRT2, 12);
  });
});

describe('optionValue', () => {
  const d = { mean: 48_000, sd: 40, tail: 'normal' as const };
  const phi = (z: number) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  /** Bachelier: closed form for a normally distributed underlying. */
  const bachelierCall = (m: number, s: number, k: number) => (m - k) * normCdf((m - k) / s) + s * phi((m - k) / s);

  it('matches the closed-form price for a normal settlement (linear payout)', () => {
    for (const k of [47_900, 47_980, 48_000, 48_030, 48_120]) {
      const v = optionValue(d, k, 'call', 'linear');
      expect(Math.abs(v.value - bachelierCall(d.mean, d.sd, k))).toBeLessThan(0.02); // cents on a $40 sd
      expect(v.probItm).toBeCloseTo(1 - normCdf((k - d.mean) / d.sd), 9);
    }
  });

  it('satisfies put-call parity, linear and inverse', () => {
    for (const tail of ['normal', 't4'] as const) {
      const dd = { ...d, tail };
      const k = 48_050;
      const c = optionValue(dd, k, 'call', 'linear').value;
      const p = optionValue(dd, k, 'put', 'linear').value;
      expect(c - p).toBeCloseTo(d.mean - k, 6);
      // Inverse: C - P = E[(F - K) / F] = 1 - K E[1/F].
      const ci = optionValue(dd, k, 'call', 'inverse').value;
      const pi = optionValue(dd, k, 'put', 'inverse').value;
      // Exact apart from the far-tail floor that keeps the BTC payout finite (F > 0.1% of the mean).
      expect(ci - pi).toBeCloseTo(1 - k * expectation(dd, (f) => 1 / f), 8);
    }
  });

  it('prices an inverse option the way a Monte Carlo of the BTC payout does', () => {
    const r = rng(3);
    const k = 48_020;
    const dd = { mean: 48_000, sd: 60, tail: 't4' as const };
    let sum = 0;
    let sum2 = 0;
    const n = 400_000;
    for (let i = 0; i < n; i++) {
      // Unit-variance t4: T / sqrt(2), with T = Z / sqrt(chi2_4 / 4).
      let chi = 0;
      for (let j = 0; j < 4; j++) chi += r.normal() ** 2;
      const f = dd.mean + (dd.sd * (r.normal() / Math.sqrt(chi / 4))) / Math.SQRT2;
      const x = Math.max(f - k, 0) / f;
      sum += x;
      sum2 += x * x;
    }
    const mc = sum / n;
    const se = Math.sqrt((sum2 / n - mc * mc) / n);
    const v = optionValue(dd, k, 'call', 'inverse').value;
    // Within 4 Monte Carlo standard errors (fat tails make the simulation itself noisy: ~0.3% here).
    expect(Math.abs(v - mc)).toBeLessThan(4 * se);
    expect(se / mc).toBeLessThan(0.005);
  });

  it('pays intrinsic value when the settlement is already known', () => {
    const known = { mean: 48_010, sd: 0, tail: 'normal' as const };
    expect(optionValue(known, 48_000, 'call', 'linear')).toEqual({ value: 10, probItm: 1 });
    expect(optionValue(known, 48_000, 'put', 'linear')).toEqual({ value: 0, probItm: 0 });
    expect(optionValue(known, 48_000, 'call', 'inverse').value).toBeCloseTo(10 / 48_010, 15);
  });
});
