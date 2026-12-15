/**
 * Euronext Paris times. Euronext states its times in CET/CEST (Paris local
 * time), so the UTC instant of, say, the 16:00 CAC 40 settlement moves with
 * summer time: 15:00 UTC in winter, 14:00 UTC in summer.
 */

const PARIS = 'Europe/Paris';
const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: PARIS,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Paris wall-clock fields of a UTC instant. */
export function parisFields(utcMs: number): { date: string; hour: number; minute: number; second: number } {
  const parts = Object.fromEntries(fmt.formatToParts(new Date(utcMs)).map((p) => [p.type, p.value]));
  return { date: `${parts['year']}-${parts['month']}-${parts['day']}`, hour: Number(parts['hour']), minute: Number(parts['minute']), second: Number(parts['second']) };
}

/** Paris UTC offset (ms) in force at a UTC instant: +1 h in winter, +2 h in summer. */
export function parisOffsetMs(utcMs: number): number {
  const f = parisFields(utcMs);
  const asUtc = Date.parse(`${f.date}T${String(f.hour).padStart(2, '0')}:${String(f.minute).padStart(2, '0')}:${String(f.second).padStart(2, '0')}Z`);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** UTC instant (ms) of a Paris wall-clock time, e.g. parisTime('2026-12-10', 16, 0). */
export function parisTime(date: string, hour: number, minute = 0): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`date must be YYYY-MM-DD, got ${date}`);
  const naive = Date.parse(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`);
  // The offset at (naive - offset) is the right one except within the hour of a change; one correction settles it.
  let t = naive - parisOffsetMs(naive);
  t = naive - parisOffsetMs(t);
  return t;
}

/**
 * Paris minutes after midnight of the New York 09:30 open on a date: 930
 * (15:30) on most days, 870 (14:30) in the weeks when the US has changed its
 * clocks and Europe has not yet (March and late October/early November).
 */
export function usOpenParisMin(date: string): number {
  const ny = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' }).formatToParts(new Date(`${date}T12:00:00Z`));
  const nyOffMin = Number((ny.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT-5').replace('GMT', '')) * 60;
  const parisOffMin = (Date.parse(`${date}T12:00:00Z`) - parisTime(date, 12, 0)) / 60_000;
  return 9 * 60 + 30 - nyOffMin + parisOffMin;
}

/** The CAC 40 daily options' expiry instant (16:00 Paris) on a trading date. */
export function cac40Expiry(date: string): number {
  return parisTime(date, 16, 0);
}
