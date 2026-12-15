/**
 * Read-only IB Gateway probe. Never sends an order.
 *
 * 1. Markets: for each candidate index, does IBKR know it, which option classes
 *    (and expiries) does it list, and does this account get live (1) or only
 *    delayed (3) data for the index and for one of its options?
 * 2. History: how far back IBKR's CAC 40 bars go, and whether its 5-second bars
 *    reproduce an official EDSP (mean of the 81 values 15:40:00-16:00:00 Paris).
 *
 * 3. optbars: historical bars for one option (by conId): does IBKR serve option
 *    bid/ask history, and for how long after expiry?
 *
 * Usage: tsx scripts/ibkr-probe.ts [markets|history|all] [--port 4001] [--client-id 19]
 *        tsx scripts/ibkr-probe.ts expired --symbol EOE --exchange FTA --expiry yyyymmdd --strike K --right C [--class AX2]
 *        tsx scripts/ibkr-probe.ts optbars --con-id N [--exchange MONEP] --end yyyymmdd-HH:mm:ss (UTC) [--dur "1800 S"] [--bar "5 secs"] [--what BID_ASK] [--expired]
 * Output is IBKR market data: for this machine only, never publish it.
 */
import { IBApi } from '@stoqey/ib';

const argv = process.argv.slice(2);
const mode = argv.find((a) => !a.startsWith('--') && !/^\d+$/.test(a)) ?? 'all';
const flag = (name: string, dflt: number): number => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? Number(argv[i + 1]) : dflt;
};
const sflag = (name: string, dflt: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};
const port = flag('port', 4001);
const clientId = flag('client-id', 19);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api: any = new IBApi({ host: '127.0.0.1', port });
let nextId = 1000;
type Pending = { items: unknown[]; resolve: (v: unknown[]) => void; error?: string };
const pending = new Map<number, Pending>();
const errors = new Map<number, string[]>();

function request<T>(send: (id: number) => void, timeoutMs = 20_000): Promise<{ items: T[]; error?: string | undefined }> {
  const id = nextId++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => done('timeout'), timeoutMs);
    const done = (why?: string): void => {
      clearTimeout(timer);
      const p = pending.get(id);
      pending.delete(id);
      resolve({ items: (p?.items ?? []) as T[], error: why ?? p?.error });
    };
    pending.set(id, { items: [], resolve: () => done() });
    send(id);
  });
}
const finish = (id: number): void => pending.get(id)?.resolve([]);

api.on('error', (...args: unknown[]) => {
  let reqId = -1;
  let code = 0;
  let msg = '';
  if (args[0] instanceof Error) {
    msg = args[0].message;
    code = Number(args[1] ?? 0);
    reqId = Number(args[2] ?? -1);
  } else {
    reqId = Number(args[0]);
    code = Number(args[1] ?? 0);
    msg = String(args[2] ?? '');
  }
  if ([2104, 2106, 2107, 2108, 2158, 2119].includes(code)) return;
  const list = errors.get(reqId) ?? [];
  list.push(`${code}: ${msg.slice(0, 160)}`);
  errors.set(reqId, list);
  const p = pending.get(reqId);
  // 200 no contract, 162 historical error, 354/10089/10090/10167 data permissions, 321 bad request
  if (p && [200, 162, 321, 322, 354, 366, 10089, 10090, 10167, 10168, 10197].includes(code)) {
    p.error = `${code}: ${msg.slice(0, 120)}`;
    if (code !== 10090 && code !== 10167) finish(reqId);
  }
});
api.on('contractDetails', (id: number, d: unknown) => pending.get(id)?.items.push(d));
api.on('contractDetailsEnd', (id: number) => finish(id));
api.on('securityDefinitionOptionParameter', (id: number, exchange: string, _u: number, tradingClass: string, multiplier: string, expirations: unknown, strikes: unknown) =>
  pending.get(id)?.items.push({ exchange, tradingClass, multiplier, expirations: [...(expirations as Iterable<string>)].sort(), strikes: [...(strikes as Iterable<number>)].sort((a, b) => a - b) }),
);
api.on('securityDefinitionOptionParameterEnd', (id: number) => finish(id));
api.on('marketDataType', (id: number, mdt: number) => pending.get(id)?.items.push({ mdt }));
api.on('tickPrice', (id: number, field: number, value: number) => pending.get(id)?.items.push({ field, value }));
api.on('tickSnapshotEnd', (id: number) => finish(id));
api.on('headTimestamp', (id: number, ts: string) => {
  pending.get(id)?.items.push(ts);
  finish(id);
});
api.on('historicalData', (id: number, time: string, open: number, high: number, low: number, close: number) => {
  if (String(time).startsWith('finished')) return finish(id);
  pending.get(id)?.items.push({ time: Number(time), open, high, low, close });
});

interface Details {
  contract: { conId: number; symbol: string; secType: string; exchange: string; currency: string; localSymbol?: string; strike?: number; right?: string; tradingClass?: string; lastTradeDateOrContractMonth?: string; multiplier?: string };
  longName?: string;
  timeZoneId?: string;
  tradingHours?: string;
}
interface OptClass { exchange: string; tradingClass: string; multiplier: string; expirations: string[]; strikes: number[] }

const details = (c: object) => request<Details>((id) => api.reqContractDetails(id, c));
async function snapshot(contract: object): Promise<string> {
  const r = await request<{ mdt?: number; field?: number; value?: number }>((id) => api.reqMktData(id, contract, '', true, false), 15_000);
  const mdt = r.items.find((x) => x.mdt !== undefined)?.mdt;
  const px = (f: number[]): number | undefined => r.items.find((x) => f.includes(x.field ?? -1) && (x.value ?? -1) > 0)?.value;
  const last = px([4, 68]);
  const close = px([9, 75]);
  const bid = px([1, 66]);
  const ask = px([2, 67]);
  const parts = [`mdt ${mdt ?? '?'}`];
  if (last) parts.push(`last ${last}`);
  if (close) parts.push(`close ${close}`);
  if (bid || ask) parts.push(`bid/ask ${bid ?? '-'}/${ask ?? '-'}`);
  if (r.error) parts.push(`(${r.error})`);
  return parts.join(', ');
}

const CANDIDATES: Array<{ name: string; symbol: string; exchange: string; currency: string }> = [
  { name: 'CAC 40 (control)', symbol: 'CAC40', exchange: 'MONEP', currency: 'EUR' },
  { name: 'AEX', symbol: 'EOE', exchange: 'FTA', currency: 'EUR' },
  { name: 'AEX (alt symbol)', symbol: 'AEX', exchange: 'FTA', currency: 'EUR' },
  { name: 'BEL 20', symbol: 'BEL20', exchange: 'BELFOX', currency: 'EUR' },
  { name: 'EURO STOXX 50', symbol: 'ESTX50', exchange: 'EUREX', currency: 'EUR' },
  { name: 'DAX', symbol: 'DAX', exchange: 'EUREX', currency: 'EUR' },
  { name: 'FTSE MIB', symbol: 'FTSEMIB', exchange: 'IDEM', currency: 'EUR' },
  { name: 'FTSE 100', symbol: 'Z', exchange: 'ICEEU', currency: 'GBP' },
  { name: 'S&P 500', symbol: 'SPX', exchange: 'CBOE', currency: 'USD' },
  { name: 'Mini-SPX', symbol: 'XSP', exchange: 'CBOE', currency: 'USD' },
];

async function markets(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  for (const c of CANDIDATES) {
    const idx = await details({ symbol: c.symbol, secType: 'IND', exchange: c.exchange, currency: c.currency });
    const d = idx.items[0];
    if (!d) {
      console.log(`\n## ${c.name}: ${c.symbol}@${c.exchange} not found (${idx.error ?? 'no details'})`);
      continue;
    }
    console.log(`\n## ${c.name}: ${d.contract.symbol}@${d.contract.exchange} conId ${d.contract.conId} "${d.longName ?? ''}" tz ${d.timeZoneId ?? '?'}`);
    console.log(`   index data: ${await snapshot({ conId: d.contract.conId, exchange: d.contract.exchange })}`);
    const params = await request<OptClass>((id) => api.reqSecDefOptParams(id, d.contract.symbol, '', 'IND', d.contract.conId));
    const classes = params.items.filter((p) => p.expirations.length > 0);
    if (!classes.length) {
      console.log(`   no option classes (${params.error ?? 'none listed'})`);
      continue;
    }
    for (const k of classes) {
      const next = k.expirations.filter((e) => e >= today);
      console.log(`   class ${k.tradingClass}@${k.exchange} x${k.multiplier}: ${next.length} expiries, next ${next.slice(0, 6).join(' ')}; ${k.strikes.length} strikes`);
    }
    // One near-the-money option of the nearest expiry: is option data live?
    const first = classes.flatMap((k) => k.expirations.filter((e) => e >= today).map((e) => ({ k, e }))).sort((a, b) => a.e.localeCompare(b.e))[0];
    if (!first) continue;
    const opts = await details({ symbol: d.contract.symbol, secType: 'OPT', exchange: first.k.exchange, currency: c.currency, tradingClass: first.k.tradingClass, lastTradeDateOrContractMonth: first.e, right: 'C' });
    const strikes = opts.items.map((o) => o.contract.strike ?? 0).sort((a, b) => a - b);
    const mid = strikes[Math.floor(strikes.length / 2)];
    const o = opts.items.find((x) => x.contract.strike === mid);
    if (!o) {
      console.log(`   option details for ${first.k.tradingClass} ${first.e}: none (${opts.error ?? ''})`);
      continue;
    }
    console.log(`   option ${o.contract.localSymbol ?? ''} (${first.e} ${mid}C, ${opts.items.length} calls listed) tradingHours ${(o.tradingHours ?? '').split(';')[0]}`);
    console.log(`   option data: ${await snapshot({ conId: o.contract.conId, exchange: o.contract.exchange })}`);
  }
}

/** 5-second bars over the window; the bar starting at each 15 s mark carries that publication. */
function edspFromBars(bars: Array<{ time: number; open: number; close: number }>, startUtcSec: number): { n: number; byOpen: number; byPrevClose: number } {
  const byTime = new Map(bars.map((b) => [b.time, b]));
  let sumOpen = 0;
  let sumPrev = 0;
  let n = 0;
  for (let k = 0; k <= 80; k++) {
    const t = startUtcSec + k * 15;
    const bar = byTime.get(t);
    const prev = byTime.get(t - 5);
    if (!bar) continue;
    sumOpen += bar.open;
    sumPrev += prev ? prev.close : bar.open;
    n++;
  }
  return { n, byOpen: sumOpen / n, byPrevClose: sumPrev / n };
}

async function history(): Promise<void> {
  const cac = { conId: 946200, exchange: 'MONEP' };
  for (const what of ['TRADES', 'MIDPOINT']) {
    const head = await request<string>((id) => api.reqHeadTimestamp(id, cac, what, false, 1));
    console.log(`CAC 40 earliest ${what} bar: ${head.items[0] ?? '-'} ${head.error ?? ''}`);
  }
  // 2026-12-10: window 14:40:00-15:00:00 UTC, official EDSP 8339.66 (Euronext, confirmed by the collector).
  const day = Date.UTC(2026, 11, 10, 14, 40) / 1000;
  const r = await request<{ time: number; open: number; high: number; low: number; close: number }>(
    (id) => api.reqHistoricalData(id, cac, '20261210-15:02:00', '1800 S', '5 secs', 'TRADES', 0, 2, false),
    60_000,
  );
  console.log(`\n5 s bars 2026-12-10: ${r.items.length} bars ${r.error ?? ''}`);
  if (r.items.length) {
    const e = edspFromBars(r.items, day);
    console.log(`  rebuilt EDSP from ${e.n}/81 marks: bar open ${e.byOpen.toFixed(3)}, previous bar close ${e.byPrevClose.toFixed(3)} (official 8339.66)`);
    const sample = r.items.filter((b) => b.time >= day - 30 && b.time <= day + 30);
    console.log('  bars around 14:40:00 UTC:', sample.map((b) => `${new Date(b.time * 1000).toISOString().slice(11, 19)} o${b.open} c${b.close}`).join(' | '));
  }
  // How old can 5 s and 1 min bars be?
  for (const [label, end, dur, bar] of [
    ['5 s, 2026-06-15 (6 months back)', '20260615-15:02:00', '1800 S', '5 secs'],
    ['5 s, 2026-03-16 (9 months back)', '20260316-15:02:00', '1800 S', '5 secs'],
    ['1 min, 2024-12-10 (2 years back)', '20241210-16:00:00', '1 D', '1 min'],
    ['1 min, 2021-12-10 (5 years back)', '20211210-16:00:00', '1 D', '1 min'],
  ] as const) {
    const h = await request<{ time: number }>((id) => api.reqHistoricalData(id, cac, end, dur, bar, 'TRADES', 0, 2, false), 60_000);
    console.log(`${label}: ${h.items.length} bars ${h.error ?? ''}`);
  }
}

async function optbars(): Promise<void> {
  const contract = { conId: flag('con-id', 0), exchange: sflag('exchange', 'MONEP'), ...(process.argv.includes('--expired') ? { includeExpired: true } : {}) };
  const what = sflag('what', 'BID_ASK');
  const d = await details(contract);
  console.log(`details: ${d.items[0] ? `${d.items[0].contract.localSymbol} ${d.items[0].contract.lastTradeDateOrContractMonth}` : `none (${d.error ?? ''})`}`);
  const r = await request<{ time: number; open: number; high: number; low: number; close: number }>(
    (id) => api.reqHistoricalData(id, contract, sflag('end', ''), sflag('dur', '1800 S'), sflag('bar', '5 secs'), what, 0, 2, false),
    60_000,
  );
  console.log(`${what} bars: ${r.items.length} ${r.error ?? ''}`);
  for (const b of [...r.items.slice(0, 3), ...r.items.slice(-3)]) console.log(`  ${new Date(b.time * 1000).toISOString().slice(11, 19)} o ${b.open} h ${b.high} l ${b.low} c ${b.close}`);
}

/** Can an expired option still be found and its quotes read? Looks it up by its terms with includeExpired. */
async function expired(): Promise<void> {
  const contract = {
    symbol: sflag('symbol', 'EOE'),
    secType: 'OPT',
    exchange: sflag('exchange', 'FTA'),
    currency: 'EUR',
    lastTradeDateOrContractMonth: sflag('expiry', ''),
    strike: flag('strike', 0),
    right: sflag('right', 'C'),
    ...(sflag('class', '') ? { tradingClass: sflag('class', '') } : {}),
    includeExpired: true,
  };
  const d = await details(contract);
  console.log(`details for ${contract.symbol} ${contract.lastTradeDateOrContractMonth} ${contract.strike} ${contract.right}: ${d.items.length} ${d.error ?? ''}`);
  for (const x of d.items.slice(0, 4)) console.log(`  conId ${x.contract.conId} ${x.contract.localSymbol} ${x.contract.lastTradeDateOrContractMonth}`);
  const first = d.items[0]?.contract;
  if (!first) return;
  const end = `${contract.lastTradeDateOrContractMonth}-15:00:00`;
  const r = await request<{ time: number; open: number; close: number }>(
    (id) => api.reqHistoricalData(id, { conId: first.conId, exchange: contract.exchange, includeExpired: true }, end, '1800 S', '5 secs', sflag('what', 'BID_ASK'), 0, 2, false),
    60_000,
  );
  console.log(`bars ending ${end} UTC: ${r.items.length} ${r.error ?? ''}`);
  for (const b of [...r.items.slice(0, 2), ...r.items.slice(-2)]) console.log(`  ${new Date(b.time * 1000).toISOString().slice(11, 19)} o ${b.open} c ${b.close}`);
}

api.on('nextValidId', async () => {
  try {
    api.reqMarketDataType(3);
    if (mode === 'optbars') await optbars();
    if (mode === 'expired') await expired();
    if (mode === 'markets' || mode === 'all') await markets();
    if (mode === 'history' || mode === 'all') await history();
  } catch (err) {
    console.error('probe failed:', err);
  } finally {
    api.disconnect();
    setTimeout(() => process.exit(0), 500);
  }
});
api.connect(clientId);
setTimeout(() => {
  console.error('probe: gave up after 10 minutes');
  process.exit(1);
}, 600_000).unref();
