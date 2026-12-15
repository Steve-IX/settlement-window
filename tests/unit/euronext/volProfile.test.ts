import { describe, expect, it } from 'vitest';
import { IndexHistory } from '../../../src/deribit/indexHistory.js';
import { CAC40_DAY_PROFILE } from '../../../src/euronext/dayProfiles.js';
import { parisTime } from '../../../src/euronext/calendar.js';
import { deseasonalizedVarianceRate, profileAt, sessionBlendFactor, type VolProfile } from '../../../src/euronext/volProfile.js';

const flat: VolProfile = { startsMin: [0], levels: [1] };
const date = '2026-12-10';
const open = parisTime(date, 9, 5);

/** A path that moves +-amp(t) points every minute from 09:05 Paris to `end`. */
function zigzag(end: number, amp: (t: number) => number): IndexHistory {
  const h = new IndexHistory(12 * 3_600_000, 60_000);
  let px = 8000;
  let sign = 1;
  for (let t = open; t <= end; t += 60_000) {
    h.add(t, px);
    px += sign * amp(t);
    sign = -sign;
  }
  return h;
}

describe('sessionBlendFactor', () => {
  const now = parisTime(date, 15, 10);
  const recentMs = 25 * 60_000;

  it('is 1 when the session and the last 25 minutes move alike', () => {
    const h = zigzag(now, () => 2);
    expect(sessionBlendFactor(h, flat, now, open, recentMs, 0.35)).toBeCloseTo(1, 6);
  });

  it('pulls a busy last 25 minutes down toward a quiet session', () => {
    const h = zigzag(now, (t) => (t >= now - recentMs ? 4 : 2));
    const k = sessionBlendFactor(h, flat, now, open, recentMs, 0.35)!;
    const recent = deseasonalizedVarianceRate(h, flat, now, recentMs, 60_000)!;
    const session = deseasonalizedVarianceRate(h, flat, now, now - open, 60_000)!;
    expect(k).toBeCloseTo(0.35 + (0.65 * session) / recent, 9);
    expect(k).toBeLessThan(1);
    expect(k).toBeGreaterThan(0.35);
  });

  it('lifts a quiet last 25 minutes toward a busy session, within the clamp', () => {
    const h = zigzag(now, (t) => (t >= now - recentMs ? 1 : 3));
    const k = sessionBlendFactor(h, flat, now, open, recentMs, 0.35)!;
    expect(k).toBeGreaterThan(1);
    expect(k).toBeLessThanOrEqual(4);
  });

  it('waits for an hour of session, e.g. after a restart', () => {
    const start = parisTime(date, 14, 30);
    const h = zigzag(parisTime(date, 15, 31), () => 2);
    expect(sessionBlendFactor(h, flat, now, start, recentMs, 0.35)).toBeUndefined();
    expect(sessionBlendFactor(h, flat, parisTime(date, 15, 31), start, recentMs, 0.35)).toBeDefined();
  });

  it('takes the time-of-day pattern out of both rates', () => {
    // Moves exactly as large as the CAC 40 day profile says: the blend sees no surprise.
    const h = zigzag(now, (t) => 2 * profileAt(CAC40_DAY_PROFILE, t + 30_000));
    expect(sessionBlendFactor(h, CAC40_DAY_PROFILE, now, open, recentMs, 0.35)).toBeCloseTo(1, 6);
  });
});

describe('CAC40_DAY_PROFILE', () => {
  it('covers 09:05-17:30 Paris in 5-minute buckets, US releases and open marked', () => {
    expect(CAC40_DAY_PROFILE.startsMin.length).toBe(CAC40_DAY_PROFILE.levels.length);
    expect(CAC40_DAY_PROFILE.startsMin[0]).toBe(9 * 60 + 4);
    expect(profileAt(CAC40_DAY_PROFILE, parisTime(date, 14, 32))).toBeGreaterThan(1.5);
    expect(profileAt(CAC40_DAY_PROFILE, parisTime(date, 15, 32))).toBeGreaterThan(1.2);
    expect(profileAt(CAC40_DAY_PROFILE, parisTime(date, 12, 32))).toBeLessThan(1);
  });
});
