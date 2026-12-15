import { parisTime } from './calendar.js';

/**
 * Euronext's free intraday download for the CAC 40 (live.euronext.com,
 * "AwlIntradayPrice ... FR0003500008-XPAR", semicolon-separated): one row per
 * published index value, every 15 seconds ("Real-time index"), plus, from
 * 15:40:15 to 16:00:00 on each day, the running mean Euronext publishes as
 * the "Options liquidation index": the EDSP as it builds up.
 *
 * checkEdsp() verifies our settlement rule (CAC40_DAILY_SETTLEMENT: mean of
 * the 81 values from 15:40:00 to 16:00:00) against that series every day,
 * the way the Deribit recorder checks Deribit's running estimate: each sample
 * is backed out of the running mean and compared with the published value.
 * The download sometimes prints a value a second late (15:43:46 for 15:43:45)
 * or leaves one out; late prints are put back on their 15-second slot and a
 * missing one is filled from the running mean.
 */

export interface IntradayRow {
  /** Paris wall-clock time HH:MM:SS. */
  time: string;
  utc: number;
  price: number;
  type: string;
}

export interface IntradayDay {
  date: string;
  rows: IntradayRow[];
}

export const REAL_TIME = 'Real-time index';
export const LIQUIDATION = 'Options liquidation index';

export function parseIntradayCsv(text: string): IntradayDay {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2 || !/Time/.test(lines[0]!)) throw new Error('not a Euronext intraday download (no header)');
  const rows: IntradayRow[] = [];
  let date: string | undefined;
  for (const line of lines.slice(1)) {
    const cells = line.split(';').map((c) => c.replace(/^"|"$/g, ''));
    const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(cells[1] ?? '');
    const price = Number(cells[2]);
    if (!m || !Number.isFinite(price)) continue;
    const d = `${m[3]}-${m[2]}-${m[1]}`;
    if (date === undefined) date = d;
    else if (d !== date) throw new Error(`download mixes days: ${date} and ${d}`);
    const time = `${m[4]}:${m[5]}:${m[6]}`;
    rows.push({ time, utc: parisTime(d, Number(m[4]), Number(m[5])) + Number(m[6]) * 1000, price, type: cells[4] ?? '' });
  }
  if (!date) throw new Error('no rows in the download');
  return { date, rows };
}

export interface EdspCheck {
  date: string;
  /** Euronext's running mean at 16:00:00: the EDSP before its final rounding. */
  official: number | undefined;
  /** Our rule: mean of the 81 values 15:40:00 .. 16:00:00 (with late prints moved and gaps filled). */
  rule: number | undefined;
  errAbs: number | undefined;
  samples: number;
  /** Samples backed out of the running mean that agree with the published value (to the cent, allowing for rounding). */
  matched: number;
  compared: number;
  latePrints: string[];
  filled: string[];
  verdict: 'confirmed' | 'mismatch' | 'incomplete';
}

const SLOTS = ((): string[] => {
  const out: string[] = [];
  for (let m = 40; m < 60; m++) for (const s of [0, 15, 30, 45]) out.push(`15:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
  out.push('16:00:00');
  return out;
})();

/** The 15-second slot a print belongs to: its own time, or the slot one or two seconds before a late print. */
export function slotOf(time: string): string | undefined {
  if (SLOTS.includes(time)) return time;
  const [h, m, s] = time.split(':').map(Number) as [number, number, number];
  const t = h * 3600 + m * 60 + s;
  for (const late of [1, 2]) {
    const u = t - late;
    const slot = `${String(Math.floor(u / 3600)).padStart(2, '0')}:${String(Math.floor((u % 3600) / 60)).padStart(2, '0')}:${String(u % 60).padStart(2, '0')}`;
    if (SLOTS.includes(slot)) return slot;
  }
  return undefined;
}

export function checkEdsp(day: IntradayDay): EdspCheck {
  const published = new Map<string, number>();
  const running = new Map<string, number>();
  const latePrints: string[] = [];
  for (const r of day.rows) {
    if (r.type !== REAL_TIME && r.type !== LIQUIDATION) continue;
    const slot = slotOf(r.time);
    if (!slot) continue;
    const into = r.type === REAL_TIME ? published : running;
    if (into.has(slot)) continue;
    into.set(slot, r.price);
    if (slot !== r.time) latePrints.push(`${r.time} (${r.type === REAL_TIME ? 'index' : 'running mean'})`);
  }
  const official = running.get('16:00:00');

  // Back each sample out of the running mean: x_j = (j+1) L_j - j L_{j-1}, with L_0 = x_0 (15:40:00).
  const values: (number | undefined)[] = [];
  const filled: string[] = [];
  let matched = 0;
  let compared = 0;
  let prevMean = published.get(SLOTS[0]!);
  values.push(prevMean);
  for (let j = 1; j < SLOTS.length; j++) {
    const slot = SLOTS[j]!;
    const L = running.get(slot);
    const backed = L !== undefined && prevMean !== undefined ? (j + 1) * L - j * prevMean : undefined;
    const pub = published.get(slot);
    if (backed !== undefined && pub !== undefined) {
      compared++;
      // The running mean is rounded to the cent, so the backed-out value is good to about (2j+1) half-cents.
      if (Math.abs(backed - pub) <= 0.005 * (2 * j + 1) + 0.006) matched++;
    }
    if (pub !== undefined) values.push(pub);
    else if (backed !== undefined) {
      values.push(backed);
      filled.push(slot);
    } else values.push(undefined);
    prevMean = L ?? undefined;
  }
  const complete = values.every((v) => v !== undefined);
  const rule = complete ? (values as number[]).reduce((a, b) => a + b, 0) / values.length : undefined;
  const errAbs = rule !== undefined && official !== undefined ? Math.abs(rule - official) : undefined;
  const verdict: EdspCheck['verdict'] =
    rule === undefined || official === undefined ? 'incomplete' : errAbs! <= 0.006 && matched >= compared - 1 && compared >= 75 ? 'confirmed' : 'mismatch';
  return { date: day.date, official, rule, errAbs, samples: values.length, matched, compared, latePrints, filled, verdict };
}

export interface AexEdspCheck {
  date: string;
  /** Our rule: mean of the 31 index values at 15:30:00, 15:31:00, ..., 16:00:00 (a print up to 2 s late counts for its minute). */
  rule: number | undefined;
  minutesFound: number;
  /** Euronext's last "Options liquidation index" value of the day, if the AEX download carries one. */
  liquidation: number | undefined;
  liquidationTime: string | undefined;
}

/**
 * AEX rule check from Euronext's intraday download: the EDSP is the average of
 * the AEX values "calculated and disseminated at one minute intervals between,
 * and including, 15:30 and 16:00 CET" (31 values).
 */
export function checkAexEdsp(day: IntradayDay): AexEdspCheck {
  const byTime = new Map<string, number>();
  for (const r of day.rows) if (r.type === REAL_TIME) byTime.set(r.time, r.price);
  const vals: number[] = [];
  for (let m = 30; m <= 60; m++) {
    const hh = m === 60 ? '16' : '15';
    const mm = String(m % 60).padStart(2, '0');
    const v = byTime.get(`${hh}:${mm}:00`) ?? byTime.get(`${hh}:${mm}:01`) ?? byTime.get(`${hh}:${mm}:02`);
    if (v !== undefined) vals.push(v);
  }
  const liq = day.rows.filter((r) => r.type === LIQUIDATION).at(-1);
  return {
    date: day.date,
    rule: vals.length === 31 ? vals.reduce((a, b) => a + b, 0) / 31 : undefined,
    minutesFound: vals.length,
    liquidation: liq?.price,
    liquidationTime: liq?.time,
  };
}
