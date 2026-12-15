/**
 * Desktop notifications for the IBKR recorders (notify-send; read-only, no orders).
 *
 *   check    every 5 minutes on weekdays (deploy/user/window-ibkr-watch.timer).
 *            Each recorder writes a status line a minute ("ibkr connected | ..."
 *            or "ibkr DISCONNECTED | ..."). Between 08:00 and 17:45 Paris, if a
 *            recorder has been disconnected or silent for 10 minutes, it asks for
 *            the IB Gateway login (the weekly one, or after a crash); again at most
 *            hourly while it lasts, and once more when all is well again. The same
 *            for the paper-trading executor while its service runs (its own gateway,
 *            logged in in Paper Trading mode, port 4002).
 *   summary  weekdays after the 16:45 UK collector (window-daily-summary.timer):
 *            today's settlement values, what the shadow engine would have done and
 *            what the paper account got.
 *
 * Usage: tsx scripts/ibkr-watch.ts check|summary [--dry] [--at ISO-time]   (--dry prints instead of notifying)
 * State: data/watch/state.json. Contains IBKR prices in the summary: shown on this machine only.
 */
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parisFields } from '../src/euronext/calendar.js';
import { officialEdsp } from '../src/euronext/officialEdsp.js';
import { paperDays, paperFillPnlEur } from '../src/euronext/paperScore.js';
import { PAPER_MARKETS, type PaperRecord } from '../src/ibkr/paperExecutor.js';
import type { EngineRecord } from '../src/euronext/windowEngine.js';

const argv = process.argv.slice(2);
const mode = argv[0];
const dry = argv.includes('--dry');
/** --at ISO-time: pretend it is then (testing the market-hours rules with --dry). */
const atIdx = argv.indexOf('--at');
const nowMs = (): number => (atIdx >= 0 && argv[atIdx + 1] ? Date.parse(argv[atIdx + 1]!) : Date.now());
const RECORDERS = [
  { name: 'CAC 40', log: join('logs', 'ibkr-record.log'), stream: 'ibkr-cac40', symbol: 'CAC40' },
  { name: 'AEX', log: join('logs', 'ibkr-record-aex.log'), stream: 'ibkr-aex', symbol: 'EOE' },
];
const PAPER_LOG = join('logs', 'ibkr-paper.log');
const PAPER_SERVICE = 'window-ibkr-paper';
const STATE = join('data', 'watch', 'state.json');
const ALERT_AFTER_MS = 10 * 60_000;
const REPEAT_MS = 60 * 60_000;

interface State {
  firstBadAt?: number;
  lastAlertAt?: number;
  lastSummaryDate?: string;
}
const load = (): State => (existsSync(STATE) ? (JSON.parse(readFileSync(STATE, 'utf8')) as State) : {});
function save(s: State): void {
  mkdirSync(join('data', 'watch'), { recursive: true });
  writeFileSync(STATE, JSON.stringify(s));
}

function notify(title: string, body: string, urgency: 'normal' | 'critical' = 'normal'): void {
  if (dry) {
    console.log(`[notify ${urgency}] ${title}\n${body}`);
    return;
  }
  execFileSync('notify-send', ['--app-name=Trading', `--urgency=${urgency}`, title, body]);
  console.log(`${new Date().toISOString()} notified: ${title}`);
}

/** The last status line of a recorder (or paper executor) log and the log's age, reading only its tail. */
function lastStatus(path: string, re = /^ibkr (connected|DISCONNECTED)/): { line?: string; ageMs: number } {
  if (!existsSync(path)) return { ageMs: Infinity };
  const fd = openSync(path, 'r');
  try {
    const { size, mtimeMs } = fstatSync(fd);
    const n = Math.min(size, 16_384);
    const buf = Buffer.alloc(n);
    readSync(fd, buf, 0, n, size - n);
    const line = buf
      .toString('utf8')
      .split('\n')
      .reverse()
      .find((l) => re.test(l));
    return { ...(line ? { line } : {}), ageMs: nowMs() - mtimeMs };
  } finally {
    closeSync(fd);
  }
}

function serviceActive(unit: string): boolean {
  try {
    execFileSync('systemctl', ['is-active', '--quiet', unit]);
    return true;
  } catch {
    return false;
  }
}

/** Today's paper-trading line for one market, or undefined when it sent nothing. */
function paperLine(date: string, stream: string, edsp: number | undefined): string | undefined {
  const file = join('data', 'ibkr-paper', date, `${stream}.jsonl`);
  const m = PAPER_MARKETS[stream];
  if (!existsSync(file) || !m) return undefined;
  const recs = readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as PaperRecord);
  const d = paperDays(recs).find((x) => x.date === date && x.stream === stream);
  if (!d || (!d.orders && !d.rejects.length)) return undefined;
  const pnl = edsp === undefined ? NaN : d.fills.reduce((a, f) => a + paperFillPnlEur(f, edsp, m.multiplier, m.feePerLotEur), 0);
  return `paper ${d.orders} orders, ${d.fills.length} filled${d.rejects.length ? `, ${d.rejects.length} REJECTED (code ${d.rejects[0]!.code})` : ''}${d.fills.length ? `, EUR ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}` : ''}`;
}

function check(): void {
  const now = nowMs();
  const f = parisFields(now);
  const weekday = new Date(`${f.date}T12:00:00Z`).getUTCDay();
  const minute = f.hour * 60 + f.minute;
  const inHours = weekday >= 1 && weekday <= 5 && minute >= 8 * 60 && minute <= 17 * 60 + 45;
  const problems: string[] = [];
  for (const r of RECORDERS) {
    const s = lastStatus(r.log);
    if (s.ageMs > 3 * 60_000) problems.push(`${r.name}: recorder silent for ${Math.round(s.ageMs / 60_000)} min`);
    else if (!s.line?.startsWith('ibkr connected')) problems.push(`${r.name}: not connected to IB Gateway`);
  }
  if (serviceActive(PAPER_SERVICE)) {
    const s = lastStatus(PAPER_LOG, /^paper (connected|DISCONNECTED|REFUSED|DRY)/);
    if (s.ageMs > 3 * 60_000) problems.push(`Paper trading: executor silent for ${Math.round(s.ageMs / 60_000)} min`);
    else if (s.line?.startsWith('paper REFUSED')) problems.push('Paper trading REFUSED: the gateway on port 4002 is logged in to the LIVE account. Log it out, log in with Paper Trading.');
    else if (s.line?.startsWith('paper DISCONNECTED')) problems.push('Paper trading: the PAPER gateway (port 4002) is not logged in');
  }
  const st = load();
  if (!problems.length) {
    if (st.lastAlertAt !== undefined) notify('IBKR recorders: back to normal', RECORDERS.map((r) => `${r.name}: connected`).join('\n'));
    if (st.firstBadAt !== undefined || st.lastAlertAt !== undefined) save({ ...(st.lastSummaryDate ? { lastSummaryDate: st.lastSummaryDate } : {}) });
    console.log(`${new Date(now).toISOString()} ok`);
    return;
  }
  const firstBadAt = st.firstBadAt ?? now;
  const due = inHours && now - firstBadAt >= ALERT_AFTER_MS && (st.lastAlertAt === undefined || now - st.lastAlertAt >= REPEAT_MS);
  console.log(`${new Date(now).toISOString()} problems (${Math.round((now - firstBadAt) / 60_000)} min${inHours ? '' : ', outside market hours'}): ${problems.join('; ')}`);
  if (due) {
    notify(
      'IBKR: please check IB Gateway',
      `${problems.join('\n')}\nIf the gateway shows its login window, log in (password + IB Key). Nothing else is needed: the recorders reconnect by themselves.`,
      'critical',
    );
  }
  save({ ...st, firstBadAt, ...(due ? { lastAlertAt: now } : {}) });
}

function summary(): void {
  const date = parisFields(nowMs()).date;
  const st = load();
  if (st.lastSummaryDate === date && !dry) return;
  const lines: string[] = [];
  for (const r of RECORDERS) {
    const file = join('data', 'ibkr-shadow', date, `${r.stream}.jsonl`);
    if (!existsSync(file)) continue;
    const recs = readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as EngineRecord);
    const result = recs.find((x): x is Extract<EngineRecord, { kind: 'result' }> => x.kind === 'result');
    if (!result) continue;
    const official = officialEdsp(r.symbol, date);
    const edsp = official ?? result.edsp;
    const mult = result.multiplier;
    const pnl = result.trades.reduce((a, t) => {
      const pay = edsp === undefined ? NaN : t.right === 'C' ? Math.max(edsp - t.strike, 0) : Math.max(t.strike - edsp, 0);
      return a + (pay - t.ask) * mult - (r.stream === 'ibkr-aex' ? 2 : 1.23);
    }, 0);
    const arb = recs.filter((x) => x.kind === 'arbitrage').length;
    const sells = result.sellSpreads ?? [];
    const sellPnl = sells.reduce((a, x) => {
      const p = (right: string, k: number) => (edsp === undefined ? NaN : right === 'C' ? Math.max(edsp - k, 0) : Math.max(k - edsp, 0));
      const sp = recs.find((y): y is Extract<EngineRecord, { kind: 'sellSpread' }> => y.kind === 'sellSpread' && y.short.localSymbol === x.short);
      return sp ? a + (sp.credit - (p(sp.right, sp.short.strike) - p(sp.right, sp.long.strike))) * mult - 2 * (r.stream === 'ibkr-aex' ? 2 : 1.23) : a + x.pnlEur;
    }, 0);
    const paper = paperLine(date, r.stream, edsp);
    lines.push(
      `${r.name}: settlement ${edsp?.toFixed(2) ?? '-'}${official !== undefined ? ' (official)' : ' (rebuilt)'}; shadow ${result.trades.length ? `${result.trades.length} buys, EUR ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}` : 'no buys'}${arb ? `, ${arb} arbitrage seen` : ''}${sells.length ? `; hypothetical sell spreads ${sells.length}, EUR ${sellPnl >= 0 ? '+' : ''}${sellPnl.toFixed(2)}` : ''}${paper ? `; ${paper}` : ''}`,
    );
  }
  if (!lines.length) {
    console.log(`${date}: no settled expiry in the shadow today`);
    return;
  }
  const paperOn = existsSync(join('data', 'ibkr-paper', date));
  notify(`Trading day ${date}`, `${lines.join('\n')}\n(${paperOn ? 'Orders went to the PAPER account only; nothing real.' : 'Shadow only: no orders were sent.'})`);
  if (!dry) save({ ...st, lastSummaryDate: date });
}

if (mode === 'check') check();
else if (mode === 'summary') summary();
else {
  console.error('usage: tsx scripts/ibkr-watch.ts check|summary [--dry]');
  process.exit(2);
}
