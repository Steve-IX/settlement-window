/**
 * Daily CAC 40 collector (free data, no account): saves Euronext's intraday
 * download of the CAC 40 (every 15 s, plus the running "Options liquidation
 * index") and checks our settlement rule against Euronext's own EDSP.
 *
 *   pnpm euronext:collect                 download today's file (run after 16:00 Paris; the timer runs at 17:45)
 *   pnpm euronext:collect --file x.csv    use a saved download instead
 *
 * Writes data/euronext/<date>/cac40-intraday.csv.gz and data/euronext/edsp-checks.json.
 * Since 2026-12-11 also the AEX: data/euronext/<date>/aex-intraday.csv.gz and
 * data/euronext/aex-edsp-checks.json (our 31-value rule, and Euronext's
 * liquidation value if its download carries one). An AEX failure never stops the CAC 40 check.
 * Euronext serves only the current day: a day the machine is off is lost.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { join } from 'path';
import { gzipSync } from 'zlib';
import { checkAexEdsp, checkEdsp, parseIntradayCsv, type AexEdspCheck, type EdspCheck } from '../src/euronext/intraday.js';

const URL =
  'https://live.euronext.com/en/ajax/AwlIntradayPrice/getFullDownloadAjax/FR0003500008-XPAR?format=csv&decimal_separator=.&date_form=d/m/Y';
const AEX_URL =
  'https://live.euronext.com/en/ajax/AwlIntradayPrice/getFullDownloadAjax/NL0000000107-XAMS?format=csv&decimal_separator=.&date_form=d/m/Y';

async function collectAex(out: string): Promise<void> {
  const res = await fetch(AEX_URL, { headers: { 'user-agent': 'euronext-research', accept: 'text/csv' }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Euronext AEX download: HTTP ${res.status}`);
  const text = await res.text();
  const day = parseIntradayCsv(text);
  const dir = join(out, day.date);
  mkdirSync(dir, { recursive: true });
  atomic(join(dir, 'aex-intraday.csv.gz'), gzipSync(text));
  const check = checkAexEdsp(day);
  const path = join(out, 'aex-edsp-checks.json');
  const all: Record<string, AexEdspCheck> = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, AexEdspCheck>) : {};
  all[day.date] = check;
  atomic(path, JSON.stringify(all, null, 1));
  const f = (x: number | undefined) => (x === undefined ? '-' : x.toFixed(4));
  console.log(
    `${new Date().toISOString()} AEX ${day.date}: ${day.rows.length} rows; our rule ${f(check.rule)} (${check.minutesFound}/31 minutes); ` +
      `Euronext liquidation ${f(check.liquidation)}${check.liquidationTime ? ` at ${check.liquidationTime}` : ''}`,
  );
}

function atomic(path: string, data: Buffer | string): void {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const fileArg = argv.indexOf('--file');
  const out = argv.includes('--out') ? argv[argv.indexOf('--out') + 1]! : 'data/euronext';
  let text: string;
  if (fileArg >= 0) text = readFileSync(argv[fileArg + 1]!, 'utf8');
  else {
    const res = await fetch(URL, { headers: { 'user-agent': 'euronext-research', accept: 'text/csv' }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`Euronext download: HTTP ${res.status}`);
    text = await res.text();
  }
  const day = parseIntradayCsv(text);
  const dir = join(out, day.date);
  mkdirSync(dir, { recursive: true });
  atomic(join(dir, 'cac40-intraday.csv.gz'), gzipSync(text));
  const check = checkEdsp(day);
  const path = join(out, 'edsp-checks.json');
  const all: Record<string, EdspCheck> = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, EdspCheck>) : {};
  all[day.date] = check;
  atomic(path, JSON.stringify(all, null, 1));
  const fmt = (x: number | undefined) => (x === undefined ? '-' : x.toFixed(4));
  console.log(
    `${new Date().toISOString()} CAC 40 ${day.date}: ${day.rows.length} rows; EDSP official ${fmt(check.official)}, our rule ${fmt(check.rule)} ` +
      `(error ${fmt(check.errAbs)}); samples ${check.matched}/${check.compared} match the running mean; ` +
      `${check.latePrints.length} late prints, ${check.filled.length} filled -> ${check.verdict.toUpperCase()}`,
  );
  const counts = Object.values(all).reduce<Record<string, number>>((a, c) => ((a[c.verdict] = (a[c.verdict] ?? 0) + 1), a), {});
  console.log(`All days so far: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  if (check.verdict === 'mismatch') process.exitCode = 2;
  if (fileArg < 0) {
    try {
      await collectAex(out);
    } catch (err) {
      console.error(`AEX collection failed (CAC 40 unaffected): ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
