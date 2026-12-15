import { IndexHistory } from '../indexHistory.js';
import { DERIBIT_SETTLEMENT, settlementDistribution, settlementTicks, unitQuantile, type Tail, type TickAlign } from '../model/settlementPricing.js';

/** An averaging rule: DERIBIT_SETTLEMENT, CAC40_DAILY_SETTLEMENT, AEX_SETTLEMENT. */
export interface SettlementRule {
  windowSec: number;
  tickSec: number;
  align: TickAlign;
  sampleDelayMs: number;
}

/**
 * Is the settlement model's forecast right? For each expiry, from the index
 * path and the official delivery price alone (no market data needed):
 *
 * - The rule check: the average of the 450 samples taken from our index path
 *   against the official price (tests the path, and the rule, every day).
 * - Calibration: at times before expiry, the model's mean and spread of the
 *   delivery price; z = (delivery - mean) / sd. A right model gives z with
 *   mean 0 and sd 1, 68% within 1 sd and 90% within 1.645. The naive
 *   forecast (index now, spread for the index AT 08:00) is scored alongside.
 * - Log score of the official price under each forecast (higher is better):
 *   the proper scoring rule for "which forecast knew more".
 */

export interface IndexPrint {
  ts: number;
  price: number;
}

export interface CalibrationConfig {
  /** Forecast times: from this many minutes before expiry ... */
  fromMin: number;
  /** ... to this many, every `stepSec`. */
  toMin: number;
  stepSec: number;
  volLookbackMin: number;
  volStepSec: number;
  /** Multiplies the volatility estimate (1 = as measured). */
  volScale: number;
  basisSd: number;
  tail: Tail;
  indexStaleSec: number;
  /** The averaging rule being forecast (default Deribit's). */
  rule: SettlementRule;
  /**
   * Optional volatility model replacing the plain realized rate: `rate` is the
   * variance rate at profile level 1 (still multiplied by volScale^2), and
   * `profile` the time-of-day multiplier applied to the time still to come.
   */
  volModel?: { rate: (h: IndexHistory, t: number) => number | undefined; profile: (t: number) => number };
}

export const DEFAULT_CALIBRATION: CalibrationConfig = {
  fromMin: 30,
  toMin: 1,
  stepSec: 60,
  volLookbackMin: 60,
  volStepSec: 10,
  volScale: 1,
  basisSd: 0.02,
  tail: 'normal',
  indexStaleSec: 60,
  rule: DERIBIT_SETTLEMENT,
};

export interface ForecastPoint {
  minutesLeft: number;
  mean: number;
  sd: number;
  naiveMean: number;
  naiveSd: number;
  z: number;
  zNaive: number;
  logScore: number;
  logScoreNaive: number;
}

export interface DayCalibration {
  date: string;
  expiry: number;
  delivery: number;
  /** Our rule average from the path, minus the official price (USD); undefined if a sample was missing. */
  ruleErrUsd: number | undefined;
  points: ForecastPoint[];
  skipped: number;
}

export function calibrateDay(date: string, expiry: number, prints: readonly IndexPrint[], delivery: number, cfg: Partial<CalibrationConfig> = {}): DayCalibration {
  const c = { ...DEFAULT_CALIBRATION, ...cfg };
  const h = new IndexHistory(10 * 3_600_000, c.indexStaleSec * 1000);
  for (const p of prints) h.add(p.ts, p.price);
  const r = c.rule;
  const rule = settlementTicks(expiry, r.windowSec, r.tickSec, r.align).map((t) => h.valueAt(t + r.sampleDelayMs));
  const ruleErrUsd = rule.every((v) => v !== undefined) ? (rule as number[]).reduce((a, b) => a + b, 0) / rule.length - delivery : undefined;

  const points: ForecastPoint[] = [];
  let skipped = 0;
  for (let t = expiry - c.fromMin * 60_000; t <= expiry - c.toMin * 60_000; t += c.stepSec * 1000) {
    const spot = h.valueAt(t);
    const measured = c.volModel ? c.volModel.rate(h, t) : h.varianceRate(t, c.volLookbackMin * 60_000, c.volStepSec * 1000);
    const varRate = measured === undefined ? undefined : measured * c.volScale ** 2;
    if (spot === undefined || varRate === undefined || !(varRate > 0)) {
      skipped++;
      continue;
    }
    const d = settlementDistribution({
      nowMs: t,
      expiryMs: expiry,
      windowSec: r.windowSec,
      tickSec: r.tickSec,
      align: r.align,
      sampleDelayMs: r.sampleDelayMs,
      indexAt: (x) => h.valueAt(x),
      spotNow: spot,
      spotNowVar: 0,
      sigma: Math.sqrt(varRate),
      ...(c.volModel ? { volProfile: c.volModel.profile } : {}),
      basisSd: c.basisSd,
      tail: c.tail,
    });
    if (!d.ok) {
      skipped++;
      continue;
    }
    const naiveSd = Math.sqrt((varRate * (expiry - t)) / 1000);
    const z = (delivery - d.mean) / d.sd;
    const zNaive = (delivery - spot) / naiveSd;
    points.push({
      minutesLeft: (expiry - t) / 60_000,
      mean: d.mean,
      sd: d.sd,
      naiveMean: spot,
      naiveSd,
      z,
      zNaive,
      logScore: logDensity(z, c.tail) - Math.log(d.sd),
      logScoreNaive: logDensity(zNaive, c.tail) - Math.log(naiveSd),
    });
  }
  return { date, expiry, delivery, ruleErrUsd, points, skipped };
}

/** Log density of the unit distribution (normal, or Student t with 4 df scaled to unit variance). */
function logDensity(z: number, tail: Tail): number {
  if (tail === 'normal') return -0.5 * z * z - 0.5 * Math.log(2 * Math.PI);
  // t4 with variance 2, scaled to variance 1: x = z * sqrt(2).
  const x = z * Math.SQRT2;
  return Math.log(3 / 8) - 2.5 * Math.log(1 + (x * x) / 4) + Math.log(Math.SQRT2);
}

export interface CalibrationRow {
  label: string;
  days: number;
  meanZ: number;
  sdZ: number;
  /** Share with |z| <= 1 (68% if right) and <= 1.645 (90%). */
  within1: number;
  within90: number;
  meanZNaive: number;
  sdZNaive: number;
  within90Naive: number;
  /** Mean log score per forecast, and the model minus naive difference with its 95% interval over days. */
  logScore: number;
  logScoreNaive: number;
  logScoreGain: { mean: number; lo: number; hi: number };
}

/** One forecast per day per bucket (the first in it), so days, not minutes, are the sample. */
export function calibrationTable(days: readonly DayCalibration[], buckets: readonly [number, number][] = [
  [30, 20],
  [20, 10],
  [10, 5],
  [5, 1],
]): CalibrationRow[] {
  const rows: CalibrationRow[] = [];
  for (const [hi, lo] of buckets) {
    const pts = days.flatMap((d) => {
      const p = d.points.find((x) => x.minutesLeft <= hi + 1e-9 && x.minutesLeft >= lo - 1e-9);
      return p ? [p] : [];
    });
    if (pts.length < 2) continue;
    const z = pts.map((p) => p.z);
    const zn = pts.map((p) => p.zNaive);
    const gain = pts.map((p) => p.logScore - p.logScoreNaive);
    const m = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = (xs: number[]) => {
      const mu = m(xs);
      return Math.sqrt(xs.reduce((a, b) => a + (b - mu) ** 2, 0) / (xs.length - 1));
    };
    const g = m(gain);
    const se = sd(gain) / Math.sqrt(gain.length);
    const q = unitQuantile(0.975, 'normal');
    rows.push({
      label: `${hi}-${lo} min before`,
      days: pts.length,
      meanZ: m(z),
      sdZ: sd(z),
      within1: z.filter((x) => Math.abs(x) <= 1).length / z.length,
      within90: z.filter((x) => Math.abs(x) <= 1.645).length / z.length,
      meanZNaive: m(zn),
      sdZNaive: sd(zn),
      within90Naive: zn.filter((x) => Math.abs(x) <= 1.645).length / zn.length,
      logScore: m(pts.map((p) => p.logScore)),
      logScoreNaive: m(pts.map((p) => p.logScoreNaive)),
      logScoreGain: { mean: g, lo: g - q * se, hi: g + q * se },
    });
  }
  return rows;
}
