import { describe, expect, it } from 'vitest';
import { CAC40_DAILY_SETTLEMENT, settlementDistribution, settlementTicks } from '../../../src/deribit/model/settlementPricing.js';
import { cac40Expiry, parisFields, parisTime } from '../../../src/euronext/calendar.js';
import { rng } from '../shared/helpers.js';

describe('Paris time', () => {
  it('puts 16:00 Paris at 15:00 UTC in winter and 14:00 UTC in summer, including the changeover days', () => {
    expect(new Date(cac40Expiry('2026-12-10')).toISOString()).toBe('2026-12-10T15:00:00.000Z');
    expect(new Date(cac40Expiry('2026-07-10')).toISOString()).toBe('2026-07-10T14:00:00.000Z');
    // Summer time starts on 2026-03-29 and ends on 2026-10-25 (02:00/03:00 Paris).
    expect(new Date(cac40Expiry('2026-03-29')).toISOString()).toBe('2026-03-29T14:00:00.000Z');
    expect(new Date(cac40Expiry('2026-10-25')).toISOString()).toBe('2026-10-25T15:00:00.000Z');
    expect(new Date(parisTime('2026-03-27', 15, 40)).toISOString()).toBe('2026-03-27T14:40:00.000Z');
    expect(parisFields(Date.UTC(2026, 6, 10, 14, 0, 0))).toEqual({ date: '2026-07-10', hour: 16, minute: 0, second: 0 });
    expect(() => parisTime('10/12/2026', 16)).toThrow(/YYYY-MM-DD/);
  });
});

describe('CAC 40 settlement (81 values, every 15 s from 15:40:00 to 16:00:00 inclusive)', () => {
  const r = CAC40_DAILY_SETTLEMENT;
  const expiry = cac40Expiry('2026-12-10');

  it('samples every 15 s from 15:40 to 16:00, both included', () => {
    const ticks = settlementTicks(expiry, r.windowSec, r.tickSec, r.align);
    expect(ticks).toHaveLength(81);
    expect(ticks[1]! - ticks[0]!).toBe(15_000);
    expect(new Date(ticks[0]!).toISOString()).toBe('2026-12-10T14:40:00.000Z');
    expect(ticks.at(-1)).toBe(expiry);
  });

  /** Monte Carlo of the EDSP for a random walk at one-second steps, from `now` on, with the past fixed by `path`. */
  function simulate(now: number, start: number, sigma: number, path: (t: number) => number, runs: number) {
    const ticks = settlementTicks(expiry, r.windowSec, r.tickSec, r.align);
    const g = rng(7);
    const out: number[] = [];
    for (let k = 0; k < runs; k++) {
      let x = start;
      let t = now;
      let sum = 0;
      for (const tick of ticks) {
        if (tick <= now) {
          sum += path(tick);
          continue;
        }
        while (t < tick) {
          x += sigma * g.normal();
          t += 1000;
        }
        sum += x;
      }
      out.push(sum / ticks.length);
    }
    const mean = out.reduce((a, b) => a + b, 0) / runs;
    const sd = Math.sqrt(out.reduce((a, b) => a + (b - mean) ** 2, 0) / (runs - 1));
    return { mean, sd };
  }

  it('matches a simulation of the average before the window and halfway through it', () => {
    const sigma = 2.5; // index points per sqrt(second)
    const spot = 8000;
    for (const [label, now] of [
      ['before', expiry - 30 * 60_000],
      ['halfway', expiry - 9 * 60_000 - 30_000],
    ] as const) {
      // A known path for the samples already taken: a gentle drift away from the spot.
      const path = (t: number) => spot + (t - (expiry - 20 * 60_000)) / 60_000;
      const d = settlementDistribution({
        nowMs: now,
        expiryMs: expiry,
        ...r,
        indexAt: path,
        spotNow: spot,
        spotNowVar: 0,
        sigma,
        basisSd: 0,
        tail: 'normal',
      });
      if (!d.ok) throw new Error(d.reason);
      const mc = simulate(now, spot, sigma, path, 20_000);
      expect(d.ticksTotal).toBe(81);
      expect(d.ticksKnown).toBe(label === 'before' ? 0 : 43); // 15:40:00 .. 15:50:30
      expect(d.mean).toBeCloseTo(mc.mean, 0);
      expect(Math.abs(d.sd / mc.sd - 1)).toBeLessThan(0.03);
    }
  });

  it('is exact once the last value is in', () => {
    const d = settlementDistribution({ nowMs: expiry + 1, expiryMs: expiry, ...r, indexAt: (t) => 8000 + (t - expiry) / 60_000, spotNow: 8000, spotNowVar: 0, sigma: 3, basisSd: 0, tail: 'normal' });
    if (!d.ok) throw new Error(d.reason);
    expect(d.sd).toBe(0);
    expect(d.mean).toBeCloseTo(8000 - 10, 9); // a straight line from 7980 to 8000: its mean
  });
});
