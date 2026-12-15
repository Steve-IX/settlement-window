/**
 * Settlement-window study on IBKR's 5-second index history (scripts/ibkr-history.ts).
 * No market data for options needed: index paths only.
 *
 *  1. Volatility profile, 15:05-16:05 Paris, in 5-minute buckets: how much
 *     the index moves per second at each time of day, relative to 15:05-15:25
 *     (before the 15:30 Paris US open on almost every day).
 *  2. Calibration of the settlement model: at each minute before expiry, the
 *     model's mean and spread of the EDSP against the EDSP rebuilt from the
 *     path (exact for the CAC 40: 8339.664 vs official 8339.66 on 2026-12-10),
 *     for several volatility scales and both tails.
 *
 * Usage: tsx scripts/euronext-window-study.ts [--symbol CAC40|EOE] [--from D] [--to D]
 * IBKR market data: for this machine only, never publish the output.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IndexHistory } from '../src/deribit/indexHistory.js';
import { AEX_SETTLEMENT, CAC40_DAILY_SETTLEMENT, settlementTicks, type Tail } from '../src/deribit/model/settlementPricing.js';
import { calibrateDay, calibrationTable, type DayCalibration, type SettlementRule } from '../src/deribit/research/calibration.js';
import { parisFields, parisTime, usOpenParisMin } from '../src/euronext/calendar.js';
import { deseasonalizedVarianceRate, profileAt, sessionBlendFactor, type VolProfile } from '../src/euronext/volProfile.js';

const argv = process.argv.slice(2);
const opt = (name: string, dflt: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};
const symbol = opt('symbol', 'CAC40');
const rule: SettlementRule = symbol === 'EOE' ? AEX_SETTLEMENT : CAC40_DAILY_SETTLEMENT;
const from = opt('from', '0000');
const to = opt('to', '9999');

interface Day {
  date: string;
  expiry: number;
  h: IndexHistory;
  edsp: number;
  usOpenParisMin: number;
}

/** 1-minute bars per Paris date (scripts/ibkr-history.ts minutes), for the session before the 5-second window. */
function loadMinutes(): Map<string, Array<[number, number]>> {
  const out = new Map<string, Array<[number, number]>>();
  const file = join(process.cwd(), 'data', 'ibkr-history', `${symbol}-1m.jsonl`);
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const d = JSON.parse(line) as { date: string; bars: Array<[number, number, number, number, number]> };
    if (d.date < from || d.date > to || out.has(d.date)) continue;
    const bars = d.bars.filter((b) => parisFields(b[0] * 1000).date === d.date).map((b) => [b[0] * 1000, b[1]] as [number, number]);
    if (bars.length > 300) out.set(d.date, bars);
  }
  return out;
}

function loadDays(): Day[] {
  const file = join(process.cwd(), 'data', 'ibkr-history', `${symbol}-5s-windows.jsonl`);
  const minutes = loadMinutes();
  const seen = new Set<string>();
  const days: Day[] = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const d = JSON.parse(line) as { date: string; bars: Array<[number, number, number, number, number]> };
    if (seen.has(d.date) || d.date < from || d.date > to || d.bars.length < 300) continue;
    seen.add(d.date);
    const h = new IndexHistory(10 * 3_600_000, 60_000);
    const first = d.bars[0]![0] * 1000;
    for (const [t, px] of minutes.get(d.date) ?? []) if (t < first) h.add(t, px);
    for (const b of d.bars) h.add(b[0] * 1000, b[1]);
    const expiry = parisTime(d.date, 16, 0);
    const vals = settlementTicks(expiry, rule.windowSec, rule.tickSec, rule.align).map((t) => h.valueAt(t));
    if (vals.some((v) => v === undefined)) continue;
    const edsp = Math.round(((vals as number[]).reduce((a, b) => a + b, 0) / vals.length) * 100) / 100;
    days.push({ date: d.date, expiry, h, edsp, usOpenParisMin: usOpenParisMin(d.date) });
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

const fmt = (x: number, d = 2): string => (Number.isFinite(x) ? x.toFixed(d) : '-');
const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2 : NaN;
};

function volProfile(days: Day[]): void {
  console.log(`\n## 1. Volatility profile (15 s returns), ${symbol}, Paris time`);
  const buckets: Array<[number, number]> = [];
  for (let m = 15 * 60 + 5; m < 16 * 60 + 5; m += 5) buckets.push([m, m + 5]);
  const groups: Array<[string, Day[]]> = [
    ['US opens 15:30 Paris', days.filter((d) => d.usOpenParisMin === 15 * 60 + 30)],
    ['US opens 14:30 Paris', days.filter((d) => d.usOpenParisMin === 14 * 60 + 30)],
  ];
  for (const [label, ds] of groups) {
    if (ds.length < 3) continue;
    // Per bucket: pooled variance rate (points^2 per second) and the median over days of each day's ratio to its own 15:05-15:25.
    const rows: string[] = [];
    let base = NaN;
    for (const [a, b] of buckets) {
      let sum = 0;
      let n = 0;
      const ratios: number[] = [];
      for (const d of ds) {
        const t0 = parisTime(d.date, Math.floor(a / 60), a % 60);
        const t1 = parisTime(d.date, Math.floor(b / 60), b % 60);
        const v = d.h.varianceRate(t1, t1 - t0, 15_000, 10);
        const ref = d.h.varianceRate(parisTime(d.date, 15, 25), 20 * 60_000, 15_000, 40);
        if (v === undefined) continue;
        sum += v;
        n++;
        if (ref && ref > 0) ratios.push(Math.sqrt(v / ref));
      }
      const rate = sum / n;
      if (a === 15 * 60 + 5) base = rate;
      const hh = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
      rows.push(`  ${hh(a)}-${hh(b)}  vol ${fmt(Math.sqrt(rate), 3)} pt/sqrt(s)  x${fmt(Math.sqrt(rate / base))} pooled  x${fmt(median(ratios))} median day`);
    }
    console.log(`${label}: ${ds.length} days`);
    for (const r of rows) console.log(r);
  }
}

function calibration(days: Day[]): void {
  const fromMin = rule.windowSec / 60 + 5;
  console.log(`\n## 2. Calibration of the settlement model, ${symbol} (${days.length} days, forecasts ${fromMin}..1 min before 16:00 Paris)`);
  console.log('   z = (EDSP - model mean) / model sd: right model -> mean 0, sd 1, 68% within 1, 90% within 1.645.');
  console.log('   Vol: realized over the last 25 min (15 s returns), times the scale. Naive = index now, spread to 16:00.');
  const buckets: Array<[number, number]> =
    rule.windowSec === 1800
      ? [
          [35, 30],
          [30, 20],
          [20, 10],
          [10, 5],
          [5, 1],
        ]
      : [
          [25, 20],
          [20, 10],
          [10, 5],
          [5, 1],
        ];
  const lookback = symbol === 'EOE' ? 20 : 25;
  for (const tail of ['normal', 't4'] as Tail[]) {
    for (const volScale of [1, 1.25, 1.5, 2]) {
      const res: DayCalibration[] = days.map((d) =>
        calibrateDay(
          d.date,
          d.expiry,
          d.h.between(d.expiry - 2 * 3_600_000, d.expiry + 600_000),
          d.edsp,
          { rule, fromMin, toMin: 1, stepSec: 60, volLookbackMin: lookback, volStepSec: 15, volScale, basisSd: 0.005, tail, indexStaleSec: 60 },
        ),
      );
      console.log(`\n tail ${tail}, vol x${volScale}:`);
      console.log('   bucket            days  meanZ  sdZ   |z|<1  |z|<1.645  naive sdZ  naive<1.645  logScore gain vs naive [95%]');
      for (const r of calibrationTable(res, buckets)) {
        console.log(
          `   ${r.label.padEnd(17)} ${String(r.days).padStart(4)}  ${fmt(r.meanZ).padStart(5)}  ${fmt(r.sdZ).padStart(4)}  ${fmt(r.within1 * 100, 0).padStart(4)}%  ${fmt(r.within90 * 100, 0).padStart(6)}%    ${fmt(r.sdZNaive).padStart(5)}     ${fmt(r.within90Naive * 100, 0).padStart(5)}%     ${fmt(r.logScoreGain.mean)} [${fmt(r.logScoreGain.lo)}, ${fmt(r.logScoreGain.hi)}]`,
        );
      }
    }
  }
}

function edspVsSpot(days: Day[]): void {
  console.log(`\n## 3. How far the EDSP lands from the index (points), ${symbol}`);
  const startMin = 16 * 60 - rule.windowSec / 60;
  for (const minsBefore of [rule.windowSec / 60 + 5, rule.windowSec / 60, 10, 5, 1]) {
    const diffs: number[] = [];
    for (const d of days) {
      const t = d.expiry - minsBefore * 60_000;
      const v = d.h.valueAt(t);
      if (v !== undefined) diffs.push(d.edsp - v);
    }
    const abs = diffs.map(Math.abs);
    const sd = Math.sqrt(diffs.reduce((a, b) => a + b * b, 0) / diffs.length);
    const hh = Math.floor((16 * 60 - minsBefore) / 60);
    const mm = (16 * 60 - minsBefore) % 60;
    console.log(`  from ${hh}:${String(mm).padStart(2, '0')}${16 * 60 - minsBefore === startMin ? ' (window start)' : ''}: rms ${fmt(sd)}  median |diff| ${fmt(median(abs))}  95th ${fmt([...abs].sort((a, b) => a - b)[Math.floor(abs.length * 0.95)] ?? NaN)}  mean ${fmt(diffs.reduce((a, b) => a + b, 0) / diffs.length)}`);
  }
}

/** Time-of-day profile from a set of days: pooled 15 s variance per 5-minute bucket over that of 15:05-15:25. */
function fitProfile(ds: Day[]): VolProfile {
  const rate = (d: Day, a: number, b: number) => d.h.varianceRate(parisTime(d.date, Math.floor(b / 60), b % 60), (b - a) * 60_000, 15_000, 10);
  const pooled = (a: number, b: number) => {
    const xs = ds.map((d) => rate(d, a, b)).filter((x): x is number => x !== undefined);
    return xs.reduce((p, q) => p + q, 0) / xs.length;
  };
  const ref = pooled(15 * 60 + 5, 15 * 60 + 25);
  const startsMin: number[] = [];
  const levels: number[] = [];
  for (let m = 15 * 60 + 25; m < 16 * 60 + 5; m += 5) {
    startsMin.push(m);
    levels.push(Math.sqrt(pooled(m, m + 5) / ref));
  }
  return { startsMin, levels };
}

function outOfSample(all: Day[]): void {
  const cut = Math.floor(all.length * 0.6);
  const train = all.slice(0, cut);
  const test = all.slice(cut);
  if (train.length < 20 || test.length < 15) {
    console.log('\n## 4. Out of sample: not enough days yet');
    return;
  }
  const fromMin = rule.windowSec / 60 + 5;
  const lookback = symbol === 'EOE' ? 20 : 25;
  const buckets: Array<[number, number]> = rule.windowSec === 1800 ? [[35, 30], [30, 20], [20, 10], [10, 5], [5, 1]] : [[25, 20], [20, 10], [10, 5], [5, 1]];
  const profile = fitProfile(train);
  const hh = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  console.log(`\n## 4. Out of sample: fit on ${train.length} days (${train[0]!.date}..${train.at(-1)!.date}), test on ${test.length} (${test[0]!.date}..${test.at(-1)!.date})`);
  console.log(`   profile fitted on the training days (x vs 15:05-15:25): ${profile.startsMin.map((m, i) => `${hh(m)} ${profile.levels[i]!.toFixed(2)}`).join(', ')}`);
  type Model = { name: string; cfg: (scale: number) => Parameters<typeof calibrateDay>[4]; scales: number[] };
  const base = { rule, fromMin, toMin: 1, stepSec: 60, volLookbackMin: lookback, volStepSec: 15, basisSd: 0.005, tail: 't4' as Tail, indexStaleSec: 60 };
  const models: Model[] = [
    { name: 'constant scale', scales: [1, 1.25, 1.5, 1.75, 2, 2.5], cfg: (volScale) => ({ ...base, volScale }) },
    {
      name: 'time-of-day profile',
      scales: [0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8],
      cfg: (volScale) => ({
        ...base,
        volScale,
        volModel: { rate: (h, t) => deseasonalizedVarianceRate(h, profile, t, lookback * 60_000, 15_000), profile: (t) => profileAt(profile, t) },
      }),
    },
  ];
  if (dayProfile) {
    const dp = dayProfile;
    models.push({
      name: 'profile + session blend',
      scales: [0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8],
      cfg: (volScale) => ({
        ...base,
        volScale,
        volModel: {
          rate: (h, t) => {
            const r = deseasonalizedVarianceRate(h, profile, t, lookback * 60_000, 15_000);
            const k = sessionBlendFactor(h, dp, t, parisTime(parisFields(t).date, 9, 5), lookback * 60_000, 0.35);
            return r === undefined ? undefined : r * (k ?? 1);
          },
          profile: (t) => profileAt(profile, t),
        },
      }),
    });
  }
  const run = (ds: Day[], c: Parameters<typeof calibrateDay>[4]) => ds.map((d) => calibrateDay(d.date, d.expiry, d.h.between(d.expiry - 8 * 3_600_000, d.expiry + 600_000), d.edsp, c));
  const meanLog = (res: DayCalibration[]) => {
    const rows = calibrationTable(res, buckets);
    return rows.reduce((a, r) => a + r.logScore, 0) / rows.length;
  };
  const chosen: Array<{ name: string; scale: number; res: DayCalibration[] }> = [];
  for (const m of models) {
    let best = { scale: m.scales[0]!, score: -Infinity };
    for (const sc of m.scales) {
      const sco = meanLog(run(train, m.cfg(sc)));
      if (sco > best.score) best = { scale: sc, score: sco };
    }
    const res = run(test, m.cfg(best.scale));
    chosen.push({ name: m.name, scale: best.scale, res });
    console.log(`\n   ${m.name}: scale chosen on the training days x${best.scale}; on the TEST days:`);
    console.log('   bucket            days  meanZ  sdZ   |z|<1  |z|<1.645  logScore');
    for (const r of calibrationTable(res, buckets)) {
      console.log(`   ${r.label.padEnd(17)} ${String(r.days).padStart(4)}  ${fmt(r.meanZ).padStart(5)}  ${fmt(r.sdZ).padStart(4)}  ${fmt(r.within1 * 100, 0).padStart(4)}%  ${fmt(r.within90 * 100, 0).padStart(6)}%   ${fmt(r.logScore)}`);
    }
  }
  // Paired, per bucket, first forecast of each day in the bucket.
  const paired = (a: (typeof chosen)[number], b: (typeof chosen)[number]) => {
  console.log(`\n   ${b.name} minus ${a.name}, log score per forecast on the test days (positive = ${b.name} better):`);
  for (const [hi, lo] of buckets) {
    const diffs: number[] = [];
    for (let i = 0; i < test.length; i++) {
      const pa = a.res[i]!.points.find((x) => x.minutesLeft <= hi + 1e-9 && x.minutesLeft >= lo - 1e-9);
      const pb = b.res[i]!.points.find((x) => x.minutesLeft <= hi + 1e-9 && x.minutesLeft >= lo - 1e-9);
      if (pa && pb) diffs.push(pb.logScore - pa.logScore);
    }
    const mu = diffs.reduce((p, q) => p + q, 0) / diffs.length;
    const sd = Math.sqrt(diffs.reduce((p, q) => p + (q - mu) ** 2, 0) / (diffs.length - 1));
    const se = sd / Math.sqrt(diffs.length);
    console.log(`   ${hi}-${lo} min before: ${fmt(mu, 3)} [${fmt(mu - 1.96 * se, 3)}, ${fmt(mu + 1.96 * se, 3)}] over ${diffs.length} days`);
  }
  };
  paired(chosen[0]!, chosen[1]!);
  if (chosen[2]) paired(chosen[1]!, chosen[2]);
}

/** Full-day profile for the session blend: --day-profile <json from euronext-vol-forecast.ts --emit>. */
const dayProfileFile = opt('day-profile', '');
const dayProfile: VolProfile | undefined = dayProfileFile ? (JSON.parse(readFileSync(dayProfileFile, 'utf8')) as VolProfile) : undefined;
const days = loadDays();
if (argv.includes('--profile')) {
  const fit = fitProfile(days.filter((d) => d.usOpenParisMin === 15 * 60 + 30));
  console.log(`profile on all ${days.length} days (US open 15:30 Paris): startsMin ${JSON.stringify(fit.startsMin)} levels ${JSON.stringify(fit.levels.map((x) => Number(x.toFixed(3))))}`);
  process.exit(0);
}
console.log(`${symbol}: ${days.length} days with a full window (${days[0]?.date ?? '-'} .. ${days.at(-1)?.date ?? '-'}), rule ${rule.windowSec / rule.tickSec + 1} values every ${rule.tickSec} s`);
volProfile(days);
edspVsSpot(days);
if (!argv.includes('--brief')) calibration(days);
outOfSample(days);
