/**
 * Download index history from IB Gateway for the settlement studies. Read-only:
 * historical data requests only, never an order.
 *
 *   windows  5-second bars 15:05-16:05 Paris for each business day (IBKR keeps
 *            bars of 30 s or less for about six months). Enough to rebuild each
 *            day's EDSP exactly (checked: 2026-12-10 gives 8339.664 vs 8339.66).
 *   minutes  1-minute bars of the regular session, one request per day.
 *   options  every option that expired on each recent business day (all classes,
 *            both rights, every strike, not only the lines the recorder streams):
 *            5-second BID_ASK bars 15:05-16:05 Paris (bar open = average bid,
 *            high = highest ask, low = lowest bid, close = average ask). IBKR finds
 *            expired options for about two days only (checked 2026-12-11: the 9th
 *            and 10th yes, the 8th no), so this runs every morning.
 *   futures  the front index future (the one the recorder prices off), 5-second
 *            MIDPOINT bars 14:05-16:05 Paris (two one-hour requests), for the
 *            chain study's future-implied spot. Front = earliest expiry after the day.
 *
 * Usage: tsx scripts/ibkr-history.ts windows|minutes|options|futures --symbol CAC40|EOE [--from YYYY-MM-DD] [--to YYYY-MM-DD]
 *                                    [--port 4001] [--client-id 20]
 * Output: data/ibkr-history/<symbol>-5s-windows.jsonl, <symbol>-1m.jsonl (one line per day,
 * appended; days already present are skipped, so a run can be resumed);
 * options: data/ibkr-history/options/<symbol>-<date>.jsonl, one line per option;
 * futures: data/ibkr-history/<symbol>-fut-5s.jsonl, one line per day.
 * IBKR market data: for this machine only, never publish it.
 */
import { createReadStream, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { IBApi } from '@stoqey/ib';
import { parisFields, parisTime } from '../src/euronext/calendar.js';

const INDEXES: Record<string, { conId: number; exchange: string }> = {
  CAC40: { conId: 946200, exchange: 'MONEP' },
  EOE: { conId: 1039246, exchange: 'FTA' },
};

const argv = process.argv.slice(2);
const mode = argv[0];
const opt = (name: string, dflt: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};
const symbol = opt('symbol', 'CAC40');
const index = INDEXES[symbol];
if ((mode !== 'windows' && mode !== 'minutes' && mode !== 'options' && mode !== 'futures') || !index) {
  console.error('usage: tsx scripts/ibkr-history.ts windows|minutes|options|futures --symbol CAC40|EOE [--from D] [--to D]');
  process.exit(2);
}
const today = new Date().toISOString().slice(0, 10);
const from = opt('from', mode === 'windows' ? isoDaysAgo(183) : mode === 'options' || mode === 'futures' ? isoDaysAgo(4) : '2016-01-01');
const to = opt('to', mode === 'options' ? today : isoDaysAgo(1));
const outDir = join(process.cwd(), 'data', 'ibkr-history');
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, mode === 'windows' ? `${symbol}-5s-windows.jsonl` : mode === 'futures' ? `${symbol}-fut-5s.jsonl` : `${symbol}-1m.jsonl`);
const optionsDir = join(outDir, 'options');

function isoDaysAgo(n: number): string {
  return new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);
}
function businessDays(a: string, b: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(a); t <= Date.parse(b); t += 86_400_000) {
    const wd = new Date(t).getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}
/** IBKR's UTC end-time format, yyyymmdd-HH:mm:ss. */
function ibUtc(ms: number): string {
  const s = new Date(ms).toISOString();
  return `${s.slice(0, 4)}${s.slice(5, 7)}${s.slice(8, 10)}-${s.slice(11, 19)}`;
}
async function doneDates(): Promise<Set<string>> {
  const done = new Set<string>();
  if (!existsSync(outFile)) return done;
  const rl = createInterface({ input: createReadStream(outFile) });
  for await (const line of rl) {
    const m = /"date":"(\d{4}-\d{2}-\d{2})"/.exec(line);
    if (m) done.add(m[1]!);
  }
  return done;
}
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api: any = new IBApi({ host: '127.0.0.1', port: Number(opt('port', '4001')) });
type Bar = [number, number, number, number, number];
let current: { id: number; bars: Bar[]; resolve: (r: { bars: Bar[]; error?: string | undefined }) => void; error?: string } | null = null;
let nextId = 5000;

api.on('error', (...args: unknown[]) => {
  const [a0, a1, a2] = args;
  const code = Number(a1 ?? 0);
  const reqId = a0 instanceof Error ? Number(a2 ?? -1) : Number(a0);
  const msg = a0 instanceof Error ? a0.message : String(a2 ?? '');
  if ([2104, 2106, 2107, 2108, 2158, 2119].includes(code)) return;
  if (current && reqId === current.id) {
    current.error = `${code}: ${msg.slice(0, 140)}`;
    const c = current;
    current = null;
    c.resolve({ bars: c.bars, error: c.error });
  } else if (code !== 0) {
    console.error(`ib ${code}: ${msg.slice(0, 160)}`);
  }
});
api.on('historicalData', (id: number, time: string, o: number, h: number, l: number, c: number) => {
  if (!current || id !== current.id) return;
  if (String(time).startsWith('finished')) {
    const cur = current;
    current = null;
    cur.resolve({ bars: cur.bars });
    return;
  }
  current.bars.push([Number(time), o, h, l, c]);
});

function fetchBars(
  end: string,
  duration: string,
  barSize: string,
  useRth: number,
  contract: object = { conId: index!.conId, exchange: index!.exchange },
  what = 'TRADES',
): Promise<{ bars: Bar[]; error?: string | undefined }> {
  return new Promise((resolve) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      if (current?.id === id) {
        current = null;
        resolve({ bars: [], error: 'timeout' });
      }
    }, 90_000);
    current = {
      id,
      bars: [],
      resolve: (r) => {
        clearTimeout(timer);
        resolve(r);
      },
    };
    api.reqHistoricalData(id, contract, end, duration, barSize, what, useRth, 2, false);
  });
}

interface OptionContract {
  conId: number;
  localSymbol?: string;
  tradingClass?: string;
  right?: string;
  strike?: number;
  multiplier?: string;
  lastTradeDateOrContractMonth?: string;
}
let currentDetails: { id: number; items: OptionContract[]; resolve: (r: { items: OptionContract[]; error?: string }) => void } | null = null;
api.on('contractDetails', (id: number, d: { contract: OptionContract }) => {
  if (currentDetails && id === currentDetails.id) currentDetails.items.push(d.contract);
});
api.on('contractDetailsEnd', (id: number) => {
  if (!currentDetails || id !== currentDetails.id) return;
  const c = currentDetails;
  currentDetails = null;
  c.resolve({ items: c.items });
});
api.on('error', (...args: unknown[]) => {
  const [a0, a1, a2] = args;
  const reqId = a0 instanceof Error ? Number(a2 ?? -1) : Number(a0);
  if (currentDetails && reqId === currentDetails.id) {
    const c = currentDetails;
    currentDetails = null;
    c.resolve({ items: c.items, error: `${Number(a1 ?? 0)}: ${(a0 instanceof Error ? a0.message : String(a2 ?? '')).slice(0, 140)}` });
  }
});
function contractDetails(contract: object): Promise<{ items: OptionContract[]; error?: string }> {
  return new Promise((resolve) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      if (currentDetails?.id === id) {
        currentDetails = null;
        resolve({ items: [], error: 'timeout' });
      }
    }, 60_000);
    currentDetails = {
      id,
      items: [],
      resolve: (r) => {
        clearTimeout(timer);
        resolve(r);
      },
    };
    api.reqContractDetails(id, contract);
  });
}

/** The front future's 5-second midpoints, 14:05-16:05 Paris, for each business day not saved yet. */
async function runFutures(): Promise<void> {
  const done = await doneDates();
  const futs = await contractDetails({ symbol, secType: 'FUT', exchange: index!.exchange, currency: 'EUR', includeExpired: true });
  const days = businessDays(from, to).filter((d) => !done.has(d) && parisTime(d, 16, 5) < Date.now());
  console.log(`futures ${symbol}: ${futs.items.length} contracts known${futs.error ? ` (${futs.error})` : ''}; ${days.length} days to fetch`);
  for (const date of days) {
    const ymd = date.replace(/-/g, '');
    const front = futs.items
      .filter((c) => (c.lastTradeDateOrContractMonth ?? '') > ymd)
      .sort((a, b) => (a.lastTradeDateOrContractMonth ?? '').localeCompare(b.lastTradeDateOrContractMonth ?? ''))[0];
    if (!front) {
      console.log(`  ${date}: no future`);
      continue;
    }
    const contract = { conId: front.conId, exchange: index!.exchange, includeExpired: true };
    const bars: Bar[] = [];
    let error: string | undefined;
    for (const endHour of [15, 16]) {
      const r = await fetchBars(ibUtc(parisTime(date, endHour, 5)), '3600 S', '5 secs', 0, contract, 'MIDPOINT');
      if (r.error && !/no data/i.test(r.error)) error = r.error;
      bars.push(...r.bars.filter((b) => !bars.length || b[0] > bars[bars.length - 1]![0]));
      await sleep(10_500);
    }
    if (error) console.log(`  ${date}: ${error} (not saved; rerun to retry)`);
    else {
      appendFileSync(outFile, JSON.stringify({ date, symbol, conId: front.conId, localSymbol: front.localSymbol, expiry: front.lastTradeDateOrContractMonth, bars }) + '\n');
      console.log(`  ${date}: ${front.localSymbol} ${bars.length} bars`);
    }
  }
}

function expiringOn(yyyymmdd: string): Promise<{ items: OptionContract[]; error?: string }> {
  return contractDetails({ symbol, secType: 'OPT', exchange: index!.exchange, currency: 'EUR', lastTradeDateOrContractMonth: yyyymmdd, includeExpired: true });
}

/** Every option that expired on each business day in [from, to] whose 16:05 Paris has passed. */
async function runOptions(): Promise<void> {
  mkdirSync(optionsDir, { recursive: true });
  const days = businessDays(from, to).filter((d) => parisTime(d, 16, 5) < Date.now());
  console.log(`options ${symbol}: ${days.join(', ')}`);
  for (const date of days) {
    const file = join(optionsDir, `${symbol}-${date}.jsonl`);
    const have = new Set<number>();
    if (existsSync(file)) {
      const rl = createInterface({ input: createReadStream(file) });
      for await (const line of rl) {
        const m = /"conId":(\d+)/.exec(line);
        if (m) have.add(Number(m[1]));
      }
    }
    const found = await expiringOn(date.replace(/-/g, ''));
    await sleep(2_000);
    const todo = found.items.filter((c) => c.lastTradeDateOrContractMonth === date.replace(/-/g, '') && !have.has(c.conId)).sort((a, b) => (a.strike ?? 0) - (b.strike ?? 0));
    console.log(`  ${date}: ${found.items.length} options found${found.error ? ` (${found.error})` : ''}, ${have.size} saved before, ${todo.length} to fetch`);
    let ok = 0;
    for (const c of todo) {
      const end = ibUtc(parisTime(date, 16, 5));
      const contract = { conId: c.conId, exchange: index!.exchange, includeExpired: true };
      let r = await fetchBars(end, '3600 S', '5 secs', 0, contract, 'BID_ASK');
      if (r.error && /pacing/i.test(r.error)) {
        console.log(`  pacing violation at ${c.localSymbol}; waiting 10 min`);
        await sleep(600_000);
        r = await fetchBars(end, '3600 S', '5 secs', 0, contract, 'BID_ASK');
      }
      if (r.error && !/no data/i.test(r.error)) {
        console.log(`  ${c.localSymbol}: ${r.error} (not saved; rerun to retry)`);
      } else {
        appendFileSync(
          file,
          JSON.stringify({ date, symbol, conId: c.conId, localSymbol: c.localSymbol, tradingClass: c.tradingClass, right: c.right, strike: c.strike, multiplier: Number(c.multiplier), bars: r.bars }) + '\n',
        );
        if (r.bars.length) ok++;
      }
      await sleep(10_500);
    }
    console.log(`  ${date}: ${ok} of ${todo.length} with quotes -> ${file}`);
  }
}

async function run(): Promise<void> {
  if (mode === 'options') return runOptions();
  if (mode === 'futures') return runFutures();
  const done = await doneDates();
  const days = businessDays(from, to).filter((d) => !done.has(d));
  console.log(`${mode} ${symbol}: ${days.length} days to fetch (${from}..${to}), ${done.size} already in ${outFile}`);
  // Bars of 30 s or less: at most 60 requests in 10 minutes, so one every 10.5 s.
  const spacingMs = mode === 'windows' ? 10_500 : 2_000;
  let ok = 0;
  let empty = 0;
  for (const date of days) {
    const end = mode === 'windows' ? parisTime(date, 16, 5) : parisTime(date, 18, 0);
    let r = await fetchBars(ibUtc(end), mode === 'windows' ? '3600 S' : '1 D', mode === 'windows' ? '5 secs' : '1 min', mode === 'windows' ? 0 : 1);
    if (r.error && /pacing/i.test(r.error)) {
      console.log(`  pacing violation at ${date}; waiting 10 min`);
      await sleep(600_000);
      r = await fetchBars(ibUtc(end), mode === 'windows' ? '3600 S' : '1 D', mode === 'windows' ? '5 secs' : '1 min', mode === 'windows' ? 0 : 1);
    }
    if (r.error && !/no data|HMDS query returned no data/i.test(r.error)) {
      console.log(`  ${date}: ${r.error} (not saved; rerun to retry)`);
    } else {
      // A day IBKR has no bars for (holiday) is saved empty so it is not asked again.
      // On a holiday IBKR answers with the previous session: keep only bars of the requested Paris date.
      const bars = r.bars.filter((b) => (mode === 'minutes' ? parisFields(b[0] * 1000).date === date : b[0] * 1000 <= end));
      appendFileSync(outFile, JSON.stringify({ date, symbol, bars }) + '\n');
      if (bars.length) ok++;
      else empty++;
    }
    if ((ok + empty) % 20 === 0) console.log(`  ${date}: ${ok} days with bars, ${empty} empty`);
    await sleep(spacingMs);
  }
  console.log(`done: ${ok} days with bars, ${empty} empty -> ${outFile}`);
}

api.on('nextValidId', () => {
  run()
    .catch((err) => console.error('history failed:', err))
    .finally(() => {
      api.disconnect();
      setTimeout(() => process.exit(0), 500);
    });
});
api.connect(Number(opt('client-id', '20')));
