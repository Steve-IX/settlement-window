/**
 * Does the index future lead the index, and does the window engine's
 * future-implied spot (futureSpot: future mid minus the median basis of the
 * last 30 minutes) say more about where the index and the settlement are
 * going than the last index print? The engine switched to it on one day's
 * evidence (2026-12-11, AEX); this checks it on every day with data.
 *
 * Data (scripts/ibkr-history.ts, data/ibkr-history/):
 *   <SYM>-5s-windows.jsonl  the index, 5-second bars, 15:05-16:05 Paris
 *   <SYM>-fut-5s.jsonl      the front future's midpoint, 5-second bars, 14:05-16:05
 *                           (front = earliest expiry after the day, as live)
 *   <SYM>-1m.jsonl          index minutes, for the basis before 15:05
 * Values are taken at the END of each bar (bar close at start + 5 s), so
 * both series are causal; the EDSP is rebuilt as in the other studies (bar
 * open at the sample instant, which reproduces the official value).
 *
 * Usage: tsx scripts/euronext-future-lead.ts [--symbol CAC40|EOE] [--from D] [--to D]
 * IBKR market data: for this machine only, never publish the output.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IndexHistory } from '../src/deribit/indexHistory.js';
import { AEX_SETTLEMENT, CAC40_DAILY_SETTLEMENT, settlementTicks } from '../src/deribit/model/settlementPricing.js';
import { parisFields, parisTime } from '../src/euronext/calendar.js';

const argv = process.argv.slice(2);
const opt = (name: string, dflt: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};
const symbol = opt('symbol', 'CAC40');
const from = opt('from', '0000');
const to = opt('to', '9999');
const rule = symbol === 'EOE' ? AEX_SETTLEMENT : CAC40_DAILY_SETTLEMENT;
/** The engine's buy edge floor in points (CAC 40 1 point, AEX 0.1): a spot error worth more than this fakes a signal. */
const EDGE_FLOOR = symbol === 'EOE' ? 0.1 : 1;
const BASIS_WINDOW_MS = 30 * 60_000;
const dir = join(process.cwd(), 'data', 'ibkr-history');

type Bar = [number, number, number, number, number];
type Series = { t: number[]; v: number[] };

function readDays(file: string): Map<string, { bars: Bar[]; localSymbol?: string; expiry?: string }> {
  const out = new Map<string, { bars: Bar[]; localSymbol?: string; expiry?: string }>();
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const d = JSON.parse(line) as { date: string; bars: Bar[]; localSymbol?: string; expiry?: string };
    if (d.date < from || d.date > to || out.has(d.date)) continue;
    out.set(d.date, d);
  }
  return out;
}

/** Last value at or before t (binary search), undefined before the first. */
function at(s: Series, t: number): number | undefined {
  let lo = 0;
  let hi = s.t.length - 1;
  if (hi < 0 || s.t[0]! > t) return undefined;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s.t[mid]! <= t) lo = mid;
    else hi = mid - 1;
  }
  return s.v[lo];
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2 : NaN;
};
const quantile = (xs: number[], q: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : NaN;
};
const rms = (xs: number[]): number => Math.sqrt(xs.reduce((a, b) => a + b * b, 0) / xs.length);
const f = (x: number, d = 2): string => (Number.isFinite(x) ? x.toFixed(d) : '-');
function corr(x: number[], y: number[]): number {
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i]! - mx) * (y[i]! - my);
    sxx += (x[i]! - mx) ** 2;
    syy += (y[i]! - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}
/** Mean and a 95% interval from a day-level bootstrap (days resampled, 2000 draws, fixed seed). */
function bootMean(xs: number[]): [number, number, number] {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const draws: number[] = [];
  for (let k = 0; k < 2000; k++) {
    let s = 0;
    for (let i = 0; i < xs.length; i++) s += xs[Math.floor(rnd() * xs.length)]!;
    draws.push(s / xs.length);
  }
  return [mean, quantile(draws, 0.025), quantile(draws, 0.975)];
}

interface DayOut {
  date: string;
  future: string;
  /** Pooled samples on the 5-second grid 15:05-16:00 Paris. */
  dI: number[]; // index change over 15 s ending at t
  dF: Map<number, number[]>; // future change over 15 s ending at t - lag, per lag in seconds
  gap: number[]; // future-implied spot - last index print
  phase: Array<'before' | 'first' | 'second'>;
  known: number[]; // fraction of the average fixed at t
  ahead: Map<number, { idx: number[]; fut: number[] }>; // index h s later minus each predictor
  /** EDSP forecast errors at fixed checkpoints, with the last print and with the future-implied spot. */
  edspErr: Map<string, { idx: number; fut: number }>;
  basisMad: number;
  basisDrift: number;
}

const LAGS = [-15, -10, -5, 0, 5, 10, 15, 20, 30];
const HORIZONS = [15, 30, 60];
const CHECKPOINTS: Array<[string, number, number]> = [
  ['15:20', 15, 20],
  ['15:30', 15, 30],
  ['15:40', 15, 40],
  ['15:50', 15, 50],
  ['15:55', 15, 55],
  ['15:59', 15, 59],
];

function studyDay(date: string, idx5: Bar[], idx1: Bar[] | undefined, fut: { bars: Bar[]; localSymbol?: string }): DayOut | undefined {
  const t5 = parisTime(date, 15, 5);
  // Index at bar ends: minutes before 15:05, 5-second bars after.
  const I: Series = { t: [], v: [] };
  const prints: number[] = [];
  for (const b of idx1 ?? []) {
    const end = b[0] * 1000 + 60_000;
    if (end > parisTime(date, 14, 0) && end <= t5 && parisFields(b[0] * 1000).date === date) {
      I.t.push(end);
      I.v.push(b[4]);
      prints.push(end);
    }
  }
  for (const b of idx5) {
    const end = b[0] * 1000 + 5_000;
    if (I.t.length && end <= I.t[I.t.length - 1]!) continue;
    if (!I.v.length || b[4] !== I.v[I.v.length - 1]) prints.push(end);
    I.t.push(end);
    I.v.push(b[4]);
  }
  const F: Series = { t: fut.bars.map((b) => b[0] * 1000 + 5_000), v: fut.bars.map((b) => b[4]) };
  if (I.t.length < 300 || F.t.length < 300) return undefined;

  // The EDSP as the other studies rebuild it (bar open at the sample instant).
  const h = new IndexHistory(10 * 3_600_000, 60_000);
  for (const b of idx5) h.add(b[0] * 1000, b[1]);
  const expiry = parisTime(date, 16, 0);
  const ticks = settlementTicks(expiry, rule.windowSec, rule.tickSec, rule.align);
  const vals = ticks.map((t) => h.valueAt(t));
  if (vals.some((v) => v === undefined)) return undefined;
  const edsp = (vals as number[]).reduce((a, b) => a + b, 0) / vals.length;

  // Basis samples at index prints: (time, future - index), as the engine records them.
  const basis: Array<[number, number]> = [];
  for (const p of prints) {
    const fv = at(F, p);
    const iv = at(I, p);
    if (fv !== undefined && iv !== undefined) basis.push([p, fv - iv]);
  }
  const basisAt = (t: number): number | undefined => {
    const xs = basis.filter(([s]) => s <= t && s > t - BASIS_WINDOW_MS).map(([, b]) => b);
    return xs.length >= 10 ? median(xs) : undefined;
  };
  const spotF = (t: number): number | undefined => {
    const fv = at(F, t);
    const b = basisAt(t);
    return fv === undefined || b === undefined ? undefined : fv - b;
  };

  const out: DayOut = {
    date,
    future: fut.localSymbol ?? '?',
    dI: [],
    dF: new Map(LAGS.map((l) => [l, []])),
    gap: [],
    phase: [],
    known: [],
    ahead: new Map(HORIZONS.map((hz) => [hz, { idx: [], fut: [] }])),
    edspErr: new Map(),
    basisMad: NaN,
    basisDrift: NaN,
  };
  const windowStart = expiry - rule.windowSec * 1000;
  const half = expiry - (rule.windowSec / 2) * 1000;
  for (let t = t5 + 20_000; t <= expiry; t += 5_000) {
    const i0 = at(I, t);
    const i15 = at(I, t - 15_000);
    const s = spotF(t);
    if (i0 === undefined || i15 === undefined || s === undefined) continue;
    const lagged = LAGS.map((l) => [l, at(F, t - l * 1000), at(F, t - l * 1000 - 15_000)] as const);
    if (lagged.some(([, a, b]) => a === undefined || b === undefined)) continue;
    out.dI.push(i0 - i15);
    for (const [l, a, b] of lagged) out.dF.get(l)!.push(a! - b!);
    out.gap.push(s - i0);
    out.phase.push(t < windowStart ? 'before' : t < half ? 'first' : 'second');
    out.known.push(ticks.filter((x) => x <= t).length / ticks.length);
    for (const hz of HORIZONS) {
      const later = at(I, t + hz * 1000);
      if (later === undefined || t + hz * 1000 > parisTime(date, 16, 5)) continue;
      out.ahead.get(hz)!.idx.push(later - i0);
      out.ahead.get(hz)!.fut.push(later - s);
    }
  }
  for (const [label, hh, mm] of CHECKPOINTS) {
    const c = parisTime(date, hh, mm);
    const i0 = at(I, c);
    const s = spotF(c);
    if (i0 === undefined || s === undefined) continue;
    let fixedSum = 0;
    let remaining = 0;
    ticks.forEach((x, k) => {
      if (x <= c) fixedSum += vals[k]!;
      else remaining++;
    });
    out.edspErr.set(label, { idx: edsp - (fixedSum + remaining * i0) / ticks.length, fut: edsp - (fixedSum + remaining * s) / ticks.length });
  }
  const inWindow = basis.filter(([s]) => s >= t5).map(([, b]) => b);
  if (inWindow.length >= 10) {
    const m = median(inWindow);
    out.basisMad = median(inWindow.map((b) => Math.abs(b - m)));
    out.basisDrift = inWindow[inWindow.length - 1]! - inWindow[0]!;
  }
  return out.dI.length > 100 ? out : undefined;
}

function main(): void {
  const idx5 = readDays(join(dir, `${symbol}-5s-windows.jsonl`));
  const idx1 = readDays(join(dir, `${symbol}-1m.jsonl`));
  const fut = readDays(join(dir, `${symbol}-fut-5s.jsonl`));
  const days: DayOut[] = [];
  let skipped = 0;
  for (const [date, d] of [...idx5].sort((a, b) => a[0].localeCompare(b[0]))) {
    const fd = fut.get(date);
    if (!fd || fd.bars.length < 300 || d.bars.length < 300) {
      skipped++;
      continue;
    }
    const r = studyDay(date, d.bars, idx1.get(date)?.bars, fd);
    if (r) days.push(r);
    else skipped++;
  }
  if (!days.length) {
    console.log(`${symbol}: no day with both the index windows and the future (run ibkr-history.ts windows and futures)`);
    return;
  }
  const all = <K extends 'dI' | 'gap' | 'known'>(k: K): number[] => days.flatMap((d) => d[k]);
  console.log(`${symbol}: ${days.length} days with index and future (${days[0]!.date}..${days.at(-1)!.date}), ${skipped} skipped; futures ${[...new Set(days.map((d) => d.future))].join(' ')}`);

  console.log('\n## 1. Lead: correlation of 15 s index changes with 15 s future changes ending `lag` s earlier (5 s grid, 15:05-16:00 Paris)');
  console.log('lag s   pooled corr   median of daily corr');
  const dI = all('dI');
  for (const l of LAGS) {
    const pooled = corr(dI, days.flatMap((d) => d.dF.get(l)!));
    const daily = days.map((d) => corr(d.dI, d.dF.get(l)!)).filter(Number.isFinite);
    console.log(`${String(l).padStart(5)}   ${f(pooled, 3).padStart(11)}   ${f(median(daily), 3).padStart(20)}`);
  }

  console.log('\n## 2. Where the index goes next: error of each predictor of the index h s later (points)');
  console.log('h s    rms last print   rms future-implied   share of the gap closed (slope)');
  for (const hz of HORIZONS) {
    const idx = days.flatMap((d) => d.ahead.get(hz)!.idx);
    const fu = days.flatMap((d) => d.ahead.get(hz)!.fut);
    // Regress (index later - index now) on (future-implied - index now): the share of the gap the index closes.
    const gaps = idx.map((x, k) => x - fu[k]!);
    const slope = idx.reduce((a, x, k) => a + x * gaps[k]!, 0) / gaps.reduce((a, g) => a + g * g, 0);
    console.log(`${String(hz).padStart(4)}   ${f(rms(idx), 3).padStart(14)}   ${f(rms(fu), 3).padStart(18)}   ${f(slope, 2).padStart(10)}`);
  }

  console.log('\n## 3. Gap between the future-implied spot and the last index print (points)');
  console.log(`phase              samples   median |gap|   90%     99%    share where 0.5 x |gap| x unfixed > ${EDGE_FLOOR} pt (fake ATM signal)`);
  const gap = all('gap');
  const known = all('known');
  const phase = days.flatMap((d) => d.phase);
  for (const ph of ['before', 'first', 'second'] as const) {
    const ks = phase.map((p, k) => (p === ph ? k : -1)).filter((k) => k >= 0);
    if (!ks.length) continue;
    const abs = ks.map((k) => Math.abs(gap[k]!));
    const fake = ks.filter((k) => 0.5 * Math.abs(gap[k]!) * (1 - known[k]!) > EDGE_FLOOR).length / ks.length;
    const label = ph === 'before' ? 'before the window' : ph === 'first' ? 'window 1st half' : 'window 2nd half';
    console.log(`${label.padEnd(18)} ${String(ks.length).padStart(7)}   ${f(median(abs), 3).padStart(12)}   ${f(quantile(abs, 0.9), 2).padStart(5)}   ${f(quantile(abs, 0.99), 2).padStart(5)}   ${f(fake * 100, 1).padStart(6)}%`);
  }

  console.log('\n## 4. Settlement forecast: fixed part + the rest at the last print, or at the future-implied spot');
  console.log('Paris   days   rms err print   rms err future   mean (err print^2 - err future^2) [95% CI, days resampled]');
  for (const [label] of CHECKPOINTS) {
    const e = days.map((d) => d.edspErr.get(label)).filter((x): x is { idx: number; fut: number } => x !== undefined);
    if (e.length < 5) continue;
    const [m, lo, hi] = bootMean(e.map((x) => x.idx ** 2 - x.fut ** 2));
    console.log(`${label}   ${String(e.length).padStart(4)}   ${f(rms(e.map((x) => x.idx)), 3).padStart(13)}   ${f(rms(e.map((x) => x.fut)), 3).padStart(14)}   ${f(m, 3)} [${f(lo, 3)}, ${f(hi, 3)}]`);
  }

  console.log('\n## 5. Basis (future - index) within 15:05-16:05 Paris');
  const mads = days.map((d) => d.basisMad).filter(Number.isFinite);
  const drifts = days.map((d) => Math.abs(d.basisDrift)).filter(Number.isFinite);
  console.log(`daily MAD of the basis: median ${f(median(mads), 3)}, 90% ${f(quantile(mads, 0.9), 3)}; |drift| 15:05 -> 16:00: median ${f(median(drifts), 2)}, 90% ${f(quantile(drifts, 0.9), 2)}, max ${f(Math.max(...drifts), 2)}`);
  const worst = [...days].sort((a, b) => Math.abs(b.basisDrift) - Math.abs(a.basisDrift)).slice(0, 3);
  console.log(`largest drifts: ${worst.map((d) => `${d.date} ${f(d.basisDrift, 2)} (${d.future})`).join(', ')}`);
}

main();
