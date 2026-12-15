/**
 * Which volatility estimate best predicts the settlement window? From IBKR's
 * 1-minute index history (scripts/ibkr-history.ts minutes), years of days:
 *
 *   target  realized variance of 1-minute returns inside the averaging window
 *           (CAC 40 15:40-16:00, AEX 15:30-16:00 Paris), per second;
 *   at the decision time (5 minutes before the window), forecasts of it:
 *     recent    last 25 minutes, time-of-day pattern taken out, put back for the window
 *     day       the whole session so far, same treatment
 *     blend     0.5 recent + 0.5 day
 *     yesterday yesterday's window, as it was
 *   scored by QLIKE (RV/F - log(RV/F) - 1; 0 = perfect, the standard loss for
 *   variance forecasts) and the median log ratio (bias). The intraday profile
 *   (5-minute buckets, 09:05-17:30 Paris) is fitted on the training years only.
 *
 * Only days with the US opening at 15:30 Paris. Usage:
 *   tsx scripts/euronext-vol-forecast.ts [--symbol CAC40|EOE] [--test-from 2022-01-01] [--emit]
 * --emit prints the profile fitted on the days before --test-from, in the engine's format.
 * IBKR market data: for this machine only, never publish the output.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IndexHistory } from '../src/deribit/indexHistory.js';
import type { Tail } from '../src/deribit/model/settlementPricing.js';
import { calibrateDay, calibrationTable, type SettlementRule } from '../src/deribit/research/calibration.js';
import { parisFields, parisTime, usOpenParisMin } from '../src/euronext/calendar.js';
import { deseasonalizedVarianceRate, profileAt, sessionBlendFactor, type VolProfile } from '../src/euronext/volProfile.js';

const argv = process.argv.slice(2);
const opt = (name: string, dflt: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};
const symbol = opt('symbol', 'CAC40');
const testFrom = opt('test-from', '2022-01-01');
const winStart = symbol === 'EOE' ? 15 * 60 + 30 : 15 * 60 + 40;
const winEnd = 16 * 60;
const decision = winStart - 5;

interface Day {
  date: string;
  /** Close by Paris minute of day. */
  px: Map<number, number>;
  /** [bar start ms, open], the day's bars in order. */
  opens: Array<[number, number]>;
}

function load(): Day[] {
  const days = new Map<string, Day>();
  for (const line of readFileSync(join('data', 'ibkr-history', `${symbol}-1m.jsonl`), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const d = JSON.parse(line) as { date: string; bars: Array<[number, number, number, number, number]> };
    const px = new Map<number, number>();
    const opens: Array<[number, number]> = [];
    for (const b of d.bars) {
      const f = parisFields(b[0] * 1000);
      if (f.date !== d.date) continue; // holidays: IBKR returns the previous session
      px.set(f.hour * 60 + f.minute, b[4]);
      opens.push([b[0] * 1000, b[1]]);
    }
    if (px.size > 400 && !days.has(d.date)) days.set(d.date, { date: d.date, px, opens });
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).filter((d) => usOpenParisMin(d.date) === 15 * 60 + 30);
}

/** Squared 1-minute returns (points^2) ending at each minute in [a, b). */
function sq(d: Day, a: number, b: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let m = a + 1; m <= b; m++) {
    const p0 = d.px.get(m - 1);
    const p1 = d.px.get(m);
    if (p0 !== undefined && p1 !== undefined) out.push([m, (p1 - p0) ** 2]);
  }
  return out;
}

const BUCKET = 5;
const OPEN = 9 * 60 + 5;
const CLOSE = 17 * 60 + 30;
function fitProfile(train: Day[]): Map<number, number> {
  const sum = new Map<number, { s: number; n: number }>();
  for (const d of train) {
    for (const [m, r2] of sq(d, OPEN, CLOSE)) {
      const k = Math.floor(m / BUCKET) * BUCKET;
      const e = sum.get(k) ?? { s: 0, n: 0 };
      e.s += r2;
      e.n++;
      sum.set(k, e);
    }
  }
  // Variance level per bucket, normalised to the session median.
  const lv = new Map<number, number>();
  for (const [k, e] of sum) lv.set(k, e.s / e.n);
  const med = [...lv.values()].sort((a, b) => a - b)[lv.size >> 1]!;
  for (const [k, v] of lv) lv.set(k, v / med);
  return lv;
}
const level = (p: Map<number, number>, m: number) => p.get(Math.floor(m / BUCKET) * BUCKET) ?? 1;

/** Deseasonalized variance per minute over [a, b): sum r^2 / level / n. */
function deseason(d: Day, p: Map<number, number>, a: number, b: number): number | undefined {
  const xs = sq(d, a, b);
  if (xs.length < (b - a) * 0.7) return undefined;
  return xs.reduce((s, [m, r2]) => s + r2 / level(p, m), 0) / xs.length;
}

function main(): void {
  const days = load();
  const train = days.filter((d) => d.date < testFrom);
  const test = days.filter((d) => d.date >= testFrom);
  console.log(`${symbol}: ${days.length} days with the US open at 15:30 Paris; train ${train.length} (to ${testFrom}), test ${test.length}`);
  if (argv.includes('--emit')) {
    // As a VolProfile (src/euronext/volProfile.ts): volatility multipliers; a bucket keyed k holds the
    // returns ending at minutes k..k+4, whose midpoints start at k - 0.5, so it starts at minute k - 1.
    const fit = fitProfile(train);
    const keys = [...fit.keys()].sort((a, b) => a - b);
    console.log(JSON.stringify({ startsMin: keys.map((k) => k - 1), levels: keys.map((k) => Number(Math.sqrt(fit.get(k)!).toFixed(3))) }));
    return;
  }
  if (train.length < 100 || test.length < 50) {
    console.log('not enough days yet');
    return;
  }
  const p = fitProfile(train);
  const winLevel = (() => {
    let s = 0;
    for (let m = winStart + 1; m <= winEnd; m++) s += level(p, m);
    return s / (winEnd - winStart);
  })();
  const hh = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  console.log(`profile (variance vs session median), 14:00-16:30: ${[...p.entries()].filter(([k]) => k >= 14 * 60 && k <= 16 * 60 + 30).sort((a, b) => a[0] - b[0]).map(([k, v]) => `${hh(k)} ${v.toFixed(2)}`).join(', ')}`);
  console.log(`window level ${winLevel.toFixed(2)} x the session median`);

  type F = { name: string; f: (d: Day, prev: Day | undefined) => number | undefined };
  const forecasts: F[] = [
    { name: 'recent 25 min', f: (d) => mul(deseason(d, p, decision - 25, decision), winLevel) },
    { name: 'session so far', f: (d) => mul(deseason(d, p, OPEN, decision), winLevel) },
    {
      name: 'blend 50/50',
      f: (d) => {
        const a = deseason(d, p, decision - 25, decision);
        const b = deseason(d, p, OPEN, decision);
        return a !== undefined && b !== undefined ? (0.5 * a + 0.5 * b) * winLevel : undefined;
      },
    },
    {
      name: 'blend 25/75',
      f: (d) => {
        const a = deseason(d, p, decision - 25, decision);
        const b = deseason(d, p, OPEN, decision);
        return a !== undefined && b !== undefined ? (0.25 * a + 0.75 * b) * winLevel : undefined;
      },
    },
    { name: "yesterday's window", f: (_d, prev) => (prev ? realized(prev) : undefined) },
  ];
  // HAR-style: recent, today's session and the previous 5 sessions, weights fitted on the training days.
  const sessionCache = new Map<string, number | undefined>();
  const sessionRate = (d: Day) => {
    if (!sessionCache.has(d.date)) sessionCache.set(d.date, deseason(d, p, OPEN, CLOSE));
    return sessionCache.get(d.date);
  };
  const prev5 = (d: Day): number | undefined => {
    const i = days.indexOf(d);
    const xs: number[] = [];
    for (let j = i - 1; j >= 0 && j >= i - 5; j--) {
      const v = sessionRate(days[j]!);
      if (v !== undefined) xs.push(v);
    }
    return xs.length >= 3 ? xs.reduce((s, v) => s + v, 0) / xs.length : undefined;
  };
  const parts = (d: Day) => {
    const a = deseason(d, p, decision - 25, decision);
    const b = deseason(d, p, OPEN, decision);
    const c = prev5(d);
    return a !== undefined && b !== undefined && c !== undefined ? [a, b, c] : undefined;
  };
  const partsCache = new Map<string, number[] | undefined>();
  const partsOf = (d: Day) => {
    if (!partsCache.has(d.date)) partsCache.set(d.date, parts(d));
    return partsCache.get(d.date);
  };
  const qlikeOf = (ds: Day[], w: number[]) => {
    let s = 0;
    let n = 0;
    const pairs: Array<[number, number]> = [];
    for (const d of ds) {
      const x = partsOf(d);
      const rv = realized(d);
      if (!x || rv === undefined || rv <= 0) continue;
      pairs.push([rv, (w[0]! * x[0]! + w[1]! * x[1]! + w[2]! * x[2]!) * winLevel]);
    }
    const scale = pairs.reduce((t, [rv]) => t + rv, 0) / pairs.reduce((t, [, f]) => t + f, 0);
    for (const [rv, f] of pairs) {
      s += rv / (f * scale) - Math.log(rv / (f * scale)) - 1;
      n++;
    }
    return { q: s / n, scale, n };
  };
  let best: { w: number[]; q: number } | undefined;
  for (let a = 0; a <= 20; a++) {
    for (let b = 0; a + b <= 20; b++) {
      const w = [a / 20, b / 20, (20 - a - b) / 20];
      const { q } = qlikeOf(train, w);
      if (!best || q < best.q) best = { w, q };
    }
  }
  const har = best!.w;
  forecasts.push({
    name: `HAR ${har.map((x) => x.toFixed(2)).join('/')}`,
    f: (d) => {
      const x = partsOf(d);
      return x ? (har[0]! * x[0]! + har[1]! * x[1]! + har[2]! * x[2]!) * winLevel : undefined;
    },
  });
  forecasts.push({ name: 'previous 5 sessions', f: (d) => mul(prev5(d), winLevel) });
  if (argv.includes('--edsp')) {
    edspTest(train, test, p);
    return;
  }
  function mul(x: number | undefined, k: number): number | undefined {
    return x === undefined ? undefined : x * k;
  }
  function realized(d: Day): number | undefined {
    const xs = sq(d, winStart, winEnd);
    return xs.length >= (winEnd - winStart) * 0.8 ? xs.reduce((s, [, r2]) => s + r2, 0) / xs.length : undefined;
  }
  // Scale each forecast on the training days (mean RV / mean F), then score on the test days.
  console.log('\nforecast              scale(train)  QLIKE test  median log(RV/F) test  days');
  for (const fc of forecasts) {
    const fit = (ds: Day[]) => {
      const pairs: Array<[number, number]> = [];
      for (let i = 0; i < ds.length; i++) {
        const prevIdx = days.indexOf(ds[i]!) - 1;
        const f = fc.f(ds[i]!, prevIdx >= 0 ? days[prevIdx] : undefined);
        const rv = realized(ds[i]!);
        if (f !== undefined && rv !== undefined && f > 0 && rv > 0) pairs.push([rv, f]);
      }
      return pairs;
    };
    const tr = fit(train);
    const scale = tr.reduce((s, [rv]) => s + rv, 0) / tr.reduce((s, [, f]) => s + f, 0);
    const te = fit(test).map(([rv, f]) => [rv, f * scale] as [number, number]);
    const qlike = te.reduce((s, [rv, f]) => s + rv / f - Math.log(rv / f) - 1, 0) / te.length;
    const logs = te.map(([rv, f]) => Math.log(rv / f)).sort((a, b) => a - b);
    console.log(`${fc.name.padEnd(20)}  ${scale.toFixed(2).padStart(11)}  ${qlike.toFixed(3).padStart(10)}  ${logs[logs.length >> 1]!.toFixed(3).padStart(21)}  ${te.length}`);
  }
}

/**
 * --edsp: the engine's settlement model on the 1-minute paths, with and without
 * the session blend. The settlement is approximated by the average of the
 * 1-minute values in the window (the real one samples every 15 s for the CAC 40),
 * which is the same for both models. Scale chosen on the training days by mean
 * log score, then scored on the test days; paired differences per bucket.
 */
function edspTest(train: Day[], test: Day[], p: Map<number, number>): void {
  const keys = [...p.keys()].sort((a, b) => a - b);
  const prof: VolProfile = { startsMin: keys.map((k) => k - 1), levels: keys.map((k) => Math.sqrt(p.get(k)!)) };
  const rule: SettlementRule = { windowSec: (winEnd - winStart) * 60, tickSec: 60, align: 'both', sampleDelayMs: 0 };
  const buckets: Array<[number, number]> = rule.windowSec === 1800 ? [[35, 30], [30, 20], [20, 10], [10, 5], [5, 1]] : [[25, 20], [20, 10], [10, 5], [5, 1]];
  const prepared = (ds: Day[]) =>
    ds.flatMap((d) => {
      const expiry = parisTime(d.date, 16, 0);
      const h = new IndexHistory(12 * 3_600_000, 90_000);
      for (const [t, v] of d.opens) h.add(t, v);
      const ticks: number[] = [];
      for (let t = expiry - rule.windowSec * 1000; t <= expiry; t += 60_000) ticks.push(t);
      const vals = ticks.map((t) => h.valueAt(t));
      if (vals.some((v) => v === undefined)) return [];
      return [{ d, expiry, edsp: (vals as number[]).reduce((a, b) => a + b, 0) / vals.length }];
    });
  const tr = prepared(train);
  const te = prepared(test);
  const base = { rule, fromMin: rule.windowSec / 60 + 5, toMin: 1, stepSec: 60, volLookbackMin: 25, volStepSec: 60, basisSd: 0.005, tail: 't4' as Tail, indexStaleSec: 90 };
  const recent = (h: IndexHistory, t: number) => deseasonalizedVarianceRate(h, prof, t, 25 * 60_000, 60_000, 15);
  const models = [
    { name: 'profile', rate: recent },
    {
      name: 'profile + session blend',
      rate: (h: IndexHistory, t: number) => {
        const r = recent(h, t);
        const k = sessionBlendFactor(h, prof, t, parisTime(parisFields(t).date, 9, 5), 25 * 60_000, Number(opt('w-recent', '0.35')));
        return r === undefined ? undefined : r * (k ?? 1);
      },
    },
  ];
  type Prep = ReturnType<typeof prepared>;
  const run = (ds: Prep, m: (typeof models)[number], volScale: number) =>
    ds.map((x) => calibrateDay(x.d.date, x.expiry, x.d.opens.map(([ts, price]) => ({ ts, price })), x.edsp, { ...base, volScale, volModel: { rate: m.rate, profile: (t) => profileAt(prof, t) } }));
  const meanLog = (res: ReturnType<typeof run>) => {
    const rows = calibrationTable(res, buckets);
    return rows.reduce((a, r) => a + r.logScore, 0) / rows.length;
  };
  console.log(`\nsettlement model on 1-minute paths: train ${tr.length} days, test ${te.length}`);
  const out: Array<ReturnType<typeof run>> = [];
  for (const m of models) {
    let best = { scale: 1, score: -Infinity };
    for (const sc of opt('scales', '0.8,0.9,1,1.1,1.2,1.3,1.4').split(',').map(Number)) {
      const sco = meanLog(run(tr, m, sc));
      if (sco > best.score) best = { scale: sc, score: sco };
    }
    const res = run(te, m, best.scale);
    out.push(res);
    console.log(`\n${m.name}: scale x${best.scale} (training days); test days:`);
    console.log('bucket            days  meanZ  sdZ   |z|<1  |z|<1.645  logScore');
    for (const r of calibrationTable(res, buckets)) {
      const f = (x: number, k = 2) => x.toFixed(k);
      console.log(`${r.label.padEnd(17)} ${String(r.days).padStart(4)}  ${f(r.meanZ).padStart(5)}  ${f(r.sdZ).padStart(4)}  ${f(r.within1 * 100, 0).padStart(4)}%  ${f(r.within90 * 100, 0).padStart(6)}%   ${f(r.logScore)}`);
    }
  }
  console.log('\nsession blend minus profile, log score per forecast on the test days (positive = blend better):');
  for (const [hi, lo] of buckets) {
    const diffs: number[] = [];
    for (let i = 0; i < te.length; i++) {
      const pa = out[0]![i]!.points.find((x) => x.minutesLeft <= hi + 1e-9 && x.minutesLeft >= lo - 1e-9);
      const pb = out[1]![i]!.points.find((x) => x.minutesLeft <= hi + 1e-9 && x.minutesLeft >= lo - 1e-9);
      if (pa && pb) diffs.push(pb.logScore - pa.logScore);
    }
    const mu = diffs.reduce((a, b) => a + b, 0) / diffs.length;
    const sd = Math.sqrt(diffs.reduce((a, b) => a + (b - mu) ** 2, 0) / (diffs.length - 1));
    const se = sd / Math.sqrt(diffs.length);
    console.log(`${hi}-${lo} min before: ${mu.toFixed(3)} [${(mu - 1.96 * se).toFixed(3)}, ${(mu + 1.96 * se).toFixed(3)}] over ${diffs.length} days`);
  }
}

main();
