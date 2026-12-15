/**
 * Import Deribit expiry days from Tardis.dev as recordings the replay reads.
 *
 *   pnpm deribit:tardis                                   every free day (the 1st of each month), BTC and ETH
 *   pnpm deribit:tardis --currency btc --dates 2024-12-01
 *   pnpm deribit:replay data/deribit-tardis               then replay them
 *
 * See `--help` and DERIBIT.md ("Historical data: Tardis.dev").
 */
import dotenv from 'dotenv';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { join } from 'path';
import { DeribitRest } from '../src/deribit/rest.js';
import { TardisAccessError, TardisClient, isFreeDay } from '../src/deribit/tardis/client.js';
import { DeribitHistoryMeta, IMPORTER_VERSION, TardisImporter, TardisOptionLister, type DayImport } from '../src/deribit/tardis/importer.js';
import type { Currency } from '../src/deribit/types.js';

const HELP = `usage: pnpm deribit:tardis [options]

  --currency btc|eth|all   which options (default all)
  --from YYYY-MM-DD        first day (default 2019-11-01)
  --to YYYY-MM-DD          last day (default yesterday)
  --dates d1,d2,...        exactly these days
  --every-day              every day in the range, not only the 1st (needs TARDIS_API_KEY)
  --out DIR                recordings (default data/deribit-tardis)
  --cache DIR              downloads, kept so imports resume and re-run offline (default data/tardis-cache)
  --write-from-min N       write events from N minutes before expiry (default 95: 06:25 UTC)
  --marks                  also import Deribit's mark prices (whole chain every second: large, uses up
                           the free transfer allowance quickly)
  --concurrency N          Tardis.dev requests in flight (default 4)
  --force                  import again days already imported by this version
  --refresh-symbols        download Tardis.dev's symbol list again

Without TARDIS_API_KEY (environment or .env) only the first day of each month
is available: Tardis.dev makes those free. Days without a BTC/ETH expiry are skipped.
`;

interface Args {
  currencies: Currency[];
  from: string;
  to: string;
  dates?: string[];
  everyDay: boolean;
  out: string;
  cache: string;
  writeFromMin: number;
  marks: boolean;
  concurrency: number;
  force: boolean;
  refreshSymbols: boolean;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function parseArgs(argv: string[]): Args {
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const a: Args = {
    currencies: ['BTC', 'ETH'],
    from: '2019-11-01',
    to: yesterday,
    everyDay: false,
    out: 'data/deribit-tardis',
    cache: 'data/tardis-cache',
    writeFromMin: 95,
    marks: false,
    concurrency: 4,
    force: false,
    refreshSymbols: false,
  };
  const day = (v: string | undefined, name: string): string => {
    if (!v || !DAY.test(v) || !Number.isFinite(Date.parse(`${v}T00:00:00Z`))) throw new Error(`${name} needs a date YYYY-MM-DD`);
    return v;
  };
  const num = (v: string | undefined, name: string): number => {
    const x = Number(v);
    if (v === undefined || !Number.isFinite(x)) throw new Error(`${name} needs a number`);
    return x;
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    const next = () => argv[++i];
    switch (k) {
      case '--help':
      case '-h':
        console.log(HELP);
        process.exit(0);
      case '--currency': {
        const v = (next() ?? '').toUpperCase();
        if (v === 'ALL') a.currencies = ['BTC', 'ETH'];
        else if (v === 'BTC' || v === 'ETH') a.currencies = [v];
        else throw new Error('--currency must be btc, eth or all');
        break;
      }
      case '--from':
        a.from = day(next(), k);
        break;
      case '--to':
        a.to = day(next(), k);
        break;
      case '--dates':
        a.dates = (next() ?? '').split(',').map((d) => day(d.trim(), k));
        break;
      case '--every-day':
        a.everyDay = true;
        break;
      case '--out':
        a.out = next() ?? a.out;
        break;
      case '--cache':
        a.cache = next() ?? a.cache;
        break;
      case '--write-from-min':
        a.writeFromMin = num(next(), k);
        break;
      case '--marks':
        a.marks = true;
        break;
      case '--concurrency':
        a.concurrency = num(next(), k);
        break;
      case '--force':
        a.force = true;
        break;
      case '--refresh-symbols':
        a.refreshSymbols = true;
        break;
      default:
        throw new Error(`unknown option ${k} (see --help)`);
    }
  }
  return a;
}

function daysOf(a: Args, hasKey: boolean): string[] {
  if (a.dates) return [...new Set(a.dates)].sort();
  if (a.everyDay && !hasKey) throw new Error('--every-day needs TARDIS_API_KEY: without one, only the first day of each month is free');
  const out: string[] = [];
  for (let t = Date.parse(`${a.from}T00:00:00Z`); t <= Date.parse(`${a.to}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10);
    if (a.everyDay || isFreeDay(d)) out.push(d);
  }
  return out;
}

interface Manifest {
  importer: number;
  updated: string;
  days: Record<string, DayImport>;
}

function loadManifest(path: string): Manifest {
  if (existsSync(path)) {
    try {
      return JSON.parse(readFileSync(path, 'utf8')) as Manifest;
    } catch {
      /* rebuilt below */
    }
  }
  return { importer: IMPORTER_VERSION, updated: '', days: {} };
}

function saveManifest(path: string, m: Manifest): void {
  m.updated = new Date().toISOString();
  m.importer = IMPORTER_VERSION;
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(m, null, 1));
  renameSync(tmp, path);
}

function line(r: DayImport): string {
  const s = r.settlement;
  const rule =
    s.verdict === 'confirmed' || s.verdict === 'matches' || s.verdict === 'mismatch'
      ? `rule ${s.verdict} (${s.ruleErrUsd! >= 0 ? '+' : ''}${s.ruleErrUsd!.toFixed(2)})`
      : `rule ${s.verdict}`;
  const disc = r.disconnects.market + r.disconnects.book + r.disconnects.trades;
  return (
    `${r.date} ${r.currency}  ${String(r.instruments).padStart(3)} options  ${String(Object.values(r.events).reduce((x, y) => x + y, 0)).padStart(7)} events  ` +
    `books ${r.booksAtWindow ?? 0}/${r.instruments} at 07:30  gaps ${r.gaps}  disconnects ${disc}  index gap ${r.maxIndexGapSec}s  ${rule}  ` +
    `${r.requests} req${r.cacheHits ? ` (+${r.cacheHits} cached)` : ''}  ${r.seconds}s`
  );
}

async function main(): Promise<void> {
  dotenv.config({ path: process.env['DERIBIT_ENV_FILE'] ?? '.env', quiet: true });
  const args = parseArgs(process.argv.slice(2));
  const apiKey = process.env['TARDIS_API_KEY']?.trim() || undefined;
  const log = (msg: string) => process.stderr.write(`${msg}\n`);
  const client = new TardisClient({ ...(apiKey ? { apiKey } : {}), cacheDir: args.cache, concurrency: args.concurrency, log });
  const lister = new TardisOptionLister(join(args.cache, 'deribit-options.json'), undefined, log, args.refreshSymbols);
  const meta = new DeribitHistoryMeta(new DeribitRest('https://www.deribit.com/api/v2', 20_000), join(args.cache, 'deribit-meta'));
  const importer = new TardisImporter({ client, lister, meta, outDir: args.out });
  const manifestPath = join(args.out, 'tardis-import.json');
  const manifest = loadManifest(manifestPath);

  const days = daysOf(args, !!apiKey);
  log(`Tardis.dev import: ${days.length} day(s) x ${args.currencies.join('+')} -> ${args.out}${apiKey ? ' (API key set)' : ' (free days only)'}`);
  const counts = { imported: 0, alreadyDone: 0, noExpiry: 0, failed: 0 };
  const started = Date.now();
  let stopped: string | undefined;
  outer: for (const day of days) {
    for (const currency of args.currencies) {
      const key = `${day}/${currency}`;
      const done = manifest.days[key];
      if (!args.force && done && done.version === IMPORTER_VERSION && existsSync(done.file)) {
        counts.alreadyDone++;
        continue;
      }
      try {
        const r = await importer.importDay(currency, day, { writeFromMin: args.writeFromMin, marks: args.marks });
        if (!r) {
          counts.noExpiry++;
          continue;
        }
        manifest.days[key] = r;
        saveManifest(manifestPath, manifest);
        counts.imported++;
        log(line(r));
      } catch (err) {
        if (err instanceof TardisAccessError) {
          // Nothing more can be downloaded: stop, and report what is there.
          stopped = err.message;
          break outer;
        }
        counts.failed++;
        log(`${key}: FAILED: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  // Summary over everything imported so far (this run and earlier ones).
  const all = Object.values(manifest.days).filter((r) => args.currencies.includes(r.currency));
  const verdicts: Record<string, number> = {};
  for (const r of all) verdicts[r.settlement.verdict] = (verdicts[r.settlement.verdict] ?? 0) + 1;
  const problems = all.filter(
    (r) =>
      r.gaps > 0 ||
      r.disconnects.market + r.disconnects.book > 0 ||
      (r.booksAtWindow ?? 0) < r.instruments * 0.5 ||
      r.maxIndexGapSec > 60 || // the replay holds the last index print for 60 s
      r.settlement.verdict === 'mismatch' ||
      r.settlement.verdict === 'not scored',
  );
  console.log(
    `\nTardis.dev import: ${counts.imported} imported, ${counts.alreadyDone} already done, ${counts.noExpiry} without an expiry, ${counts.failed} failed ` +
      `(${((Date.now() - started) / 60_000).toFixed(1)} min; ${client.stats.requests} requests, ${client.stats.cacheHits} from cache, ${client.stats.retries} retries).`,
  );
  console.log(`Imported days: ${all.length}. Settlement rule: ${Object.entries(verdicts).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}.`);
  if (problems.length > 0) {
    console.log(`Days to look at (${problems.length}):`);
    for (const r of problems.sort((x, y) => (x.date < y.date ? -1 : 1))) console.log(`  ${line(r)}`);
  }
  console.log(`Manifest: ${manifestPath}`);
  if (stopped) console.log(`\nSTOPPED before the end: ${stopped}`);
  if (counts.failed > 0 || stopped) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
