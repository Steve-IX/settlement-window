/**
 * Forward test (paper trading, no orders): after each 08:00 UTC expiry, replay
 * the day the recorders just captured and keep a running scoreboard.
 *
 *   pnpm deribit:forward                  the latest expiry (today's once 08:00 has passed)
 *   pnpm deribit:forward --date 2026-12-06
 *   pnpm deribit:forward --report         the scoreboard only
 *
 * Out of sample: a day counts only if it expired after FORWARD_START, so the
 * code and settings were fixed before the market produced it. Each saved
 * result records the git commit and config it was replayed with. Run daily
 * by deploy/window-deribit-forward.timer (08:15 UTC).
 */
import { execFileSync } from 'child_process';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { createGunzip } from 'zlib';
import { join } from 'path';
import { DEFAULT_REPLAY_CONFIG, DeribitReplay, REPLAY_INPUT_TYPES, type ExpiryResult } from '../src/deribit/replay/expiryReplay.js';
import { buildReport, formatReport } from '../src/deribit/replay/report.js';
import type { Currency, DeribitEvent } from '../src/deribit/types.js';
import { newStreamStats, streamEvents } from '../src/shared/backtest/eventStream.js';

/** First expiry of the forward test: the code was frozen before it. */
export const FORWARD_START = '2026-12-06';

const DATA = process.env['DERIBIT_DATA_DIR'] ?? 'data/deribit';
const OUT = 'data/deribit-forward';
const CURRENCIES: Currency[] = ['BTC', 'ETH'];

interface Saved {
  date: string;
  currency: Currency;
  replayedAt: string;
  commit: string;
  config: typeof DEFAULT_REPLAY_CONFIG;
  events: number;
  result: ExpiryResult | null;
  note?: string;
}

function commit(): string {
  try {
    const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8' }).trim() !== '';
    return dirty ? `${head}+local-changes` : head;
  } catch {
    return 'unknown';
  }
}

/** Does a day file start with the recorder's checkpoint (every book as a snapshot)? Reads only its first few MB. */
async function startsWithCheckpoint(file: string): Promise<boolean> {
  return new Promise((resolve) => {
    const input = createReadStream(file);
    const gunzip = createGunzip();
    let seen = '';
    const done = (v: boolean) => {
      input.destroy();
      gunzip.destroy();
      resolve(v);
    };
    gunzip.on('data', (chunk: Buffer) => {
      seen += chunk.toString('utf8');
      if (seen.includes('"kind":"checkpoint"')) done(true);
      else if (seen.length > 8 << 20) done(false);
    });
    gunzip.on('end', () => done(false));
    gunzip.on('error', () => done(false));
    input.on('error', () => done(false));
    input.pipe(gunzip);
  });
}

async function replayDay(currency: Currency, date: string): Promise<Saved> {
  const expiry = Date.parse(`${date}T08:00:00Z`);
  const name = `deribit-${currency.toLowerCase()}.jsonl.gz`;
  const file = join(DATA, date, name);
  const base = { date, currency, replayedAt: new Date().toISOString(), commit: commit(), config: DEFAULT_REPLAY_CONFIG };
  if (!existsSync(file)) return { ...base, events: 0, result: null, note: `no recording ${file}` };
  // Books need their snapshots: the day's checkpoint, or (recordings from before checkpoints) the day before.
  const previous = join(DATA, new Date(expiry - 86_400_000).toISOString().slice(0, 10), name);
  const files = !(await startsWithCheckpoint(file)) && existsSync(previous) ? [previous, file] : [file];
  const replay = new DeribitReplay(currency);
  const stats = newStreamStats();
  // Up to 10 min after expiry (the delivery price).
  const opts = { inputTypes: REPLAY_INPUT_TYPES, stats, toMs: expiry + 10 * 60_000 };
  for await (const batch of streamEvents<DeribitEvent>(files, opts)) for (const ev of batch) replay.onEvent(ev);
  const result = replay.finish().find((r) => r.expiry === expiry) ?? null;
  return { ...base, events: stats.events, result, ...(result ? {} : { note: 'the recording does not cover the decision window' }) };
}

function save(s: Saved): void {
  const dir = join(OUT, s.date);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${s.currency.toLowerCase()}.json`);
  writeFileSync(`${path}.tmp`, JSON.stringify(s));
  renameSync(`${path}.tmp`, path);
}

function loadAll(currency: Currency): Saved[] {
  if (!existsSync(OUT)) return [];
  return readdirSync(OUT)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= FORWARD_START)
    .sort()
    .map((d) => join(OUT, d, `${currency.toLowerCase()}.json`))
    .filter((p) => existsSync(p))
    .map((p) => JSON.parse(readFileSync(p, 'utf8')) as Saved);
}

function scoreboard(): void {
  for (const c of CURRENCIES) {
    const saved = loadAll(c);
    const results = saved.map((s) => s.result).filter((r): r is ExpiryResult => r !== null);
    const report = buildReport(c, results);
    const text = [
      `Forward test (paper, no orders), ${c}: expiries from ${FORWARD_START}; ${results.length} replayed, ${saved.length - results.length} without data.`,
      `Commits used: ${[...new Set(saved.map((s) => s.commit))].join(', ') || '-'}`,
      '',
      formatReport(report),
    ].join('\n');
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `scoreboard-${c.toLowerCase()}.txt`), `${text}\n`);
    const slow = report.trading.filter((t) => t.role === 'taker').at(-1);
    console.log(
      `${c}: ${results.length} forward expiries; verdict ${report.verdict}` +
        (slow ? `; taker ${slow.latencyMs} ms: ${slow.fills} fills, P&L $${slow.pnlUsd.toFixed(0)}` : '') +
        ` (full report: ${join(OUT, `scoreboard-${c.toLowerCase()}.txt`)})`,
    );
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('usage: pnpm deribit:forward [--date YYYY-MM-DD] [--report]');
    return;
  }
  if (!argv.includes('--report')) {
    const i = argv.indexOf('--date');
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const date = i >= 0 ? argv[i + 1]! : now >= Date.parse(`${today}T08:05:00Z`) ? today : new Date(now - 86_400_000).toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('--date needs YYYY-MM-DD');
    for (const c of CURRENCIES) {
      const s = await replayDay(c, date);
      save(s);
      const r = s.result;
      const taker = r?.trades.filter((t) => t.role === 'taker' && t.latencyMs === Math.max(...DEFAULT_REPLAY_CONFIG.latenciesMs)) ?? [];
      const pnl = taker.reduce((a, t) => a + (t.pnlUsd ?? 0), 0);
      console.log(
        `${new Date().toISOString()} ${date} ${c}: ` +
          (r
            ? `delivery ${r.delivery ?? '?'} (${r.deliverySource}), ${r.evaluations} decisions, skipped ${Object.values(r.skipped).reduce((a, b) => a + b, 0)}, taker ${Math.max(...DEFAULT_REPLAY_CONFIG.latenciesMs)} ms: ${taker.length} fills, P&L $${pnl.toFixed(0)}`
            : `no result (${s.note})`) +
          (date < FORWARD_START ? ' [before the forward test: not counted]' : ''),
      );
    }
  }
  scoreboard();
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
