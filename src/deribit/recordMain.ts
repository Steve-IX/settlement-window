import dotenv from 'dotenv';
import { BookStates, DayCheckpointer } from './bookState.js';
import { ShadowTrader } from './shadow.js';
import { wallClock } from '../shared/core/clock.js';
import { createLog, type Log } from '../shared/core/log.js';
import { Recorder } from '../shared/engine/recorder.js';
import { BinanceFeed, CoinbaseFeed } from '../shared/feeds/exchanges.js';
import type { ReconnectingWs } from '../shared/feeds/reconnectingWs.js';
import { binanceSymbol, coinbaseProduct } from '../shared/market/window.js';
import type { EngineEvent } from '../shared/types.js';
import { loadDeribitConfig, type DeribitConfig } from './config.js';
import { DeribitFeed } from './feed.js';
import { InstrumentTracker } from './instruments.js';
import { KrakenFeed, krakenSymbol } from './kraken.js';
import { DeribitRest } from './rest.js';
import { SettlementWatcher, deliveryDate, type SettlementCheck } from './settlement.js';
import type { DeribitEvent } from './types.js';

/**
 * Deribit options data recorder (public data only: no account, no orders).
 *
 *   pnpm deribit:record                 BTC
 *   pnpm deribit:record --currency eth
 *
 * Writes <DERIBIT_DATA_DIR>/<YYYY-MM-DD>/deribit-<currency>.jsonl.gz.
 */
class DeribitRecorder {
  private readonly rest: DeribitRest;
  private readonly recorder: Recorder;
  private readonly tracker: InstrumentTracker;
  private readonly watcher = new SettlementWatcher();
  private readonly feed: DeribitFeed;
  private readonly leads: ReconnectingWs[] = [];
  private readonly timers: NodeJS.Timeout[] = [];
  private expiryTimer: NodeJS.Timeout | undefined;
  private reloadTimer: NodeJS.Timeout | undefined;
  private lastReloadAt = -Infinity;
  private readonly counts = new Map<string, number>();
  private readonly lastSeen = new Map<string, number>();
  private lastIndex: { ts: number; price: number } | undefined;
  private lastEst: Extract<DeribitEvent, { type: 'expiryEst' }> | undefined;
  readonly checks: SettlementCheck[] = [];
  /** Book state as written, for the start-of-day checkpoint. */
  private readonly books = new BookStates();
  private readonly checkpointer = new DayCheckpointer((now) => this.checkpoint(now));
  /** The live engine in shadow mode (no orders): DERIBIT_SHADOW=0 turns it off. */
  private readonly shadow: ShadowTrader | undefined;

  constructor(
    private readonly cfg: DeribitConfig,
    private readonly log: Log,
  ) {
    this.rest = new DeribitRest(cfg.restUrl);
    this.recorder = new Recorder(cfg.dataDir, `deribit-${cfg.currency.toLowerCase()}`);
    this.tracker = new InstrumentTracker(cfg.trackExpiries);
    if (process.env['DERIBIT_SHADOW'] !== '0') {
      this.shadow = new ShadowTrader({
        currency: cfg.currency,
        now: () => wallClock.now(),
        onResult: (r) => this.log.info('Shadow day', { date: r.date, delivery: r.delivery, source: r.deliverySource, skipped: r.skipped, traders: r.traders }),
      });
    }
    const emit = (ev: DeribitEvent) => this.emit(ev);
    this.feed = new DeribitFeed({
      url: cfg.wsUrl,
      currency: cfg.currency,
      index: cfg.index,
      bookInterval: cfg.bookInterval,
      heartbeatSec: cfg.heartbeatSec,
      fullMarksEveryMs: cfg.fullMarksEveryMs,
      emit,
      log: log.child(`deribit-${cfg.currency.toLowerCase()}`),
      bookInstruments: () => [...this.tracker.tracked],
      isTracked: (n) => this.tracker.isTracked(n),
      onInstrumentState: (name, state) => this.onInstrumentState(name, state),
    });
    const asset = cfg.currency.toLowerCase();
    // The Up/Down engine's exchange feeds only emit `lead` and `feedStatus`, which have the same shape here.
    const emitLead = (ev: EngineEvent): void => {
      if (ev.type === 'lead' || ev.type === 'feedStatus') emit(ev);
    };
    for (const src of cfg.leads) {
      if (src === 'coinbase') this.leads.push(new CoinbaseFeed(cfg.coinbaseWs, coinbaseProduct(asset), emitLead, log.child('coinbase')));
      if (src === 'binance') this.leads.push(new BinanceFeed(cfg.binanceWs, binanceSymbol(asset), emitLead, log.child('binance')));
      if (src === 'kraken') this.leads.push(new KrakenFeed(krakenSymbol(cfg.currency), emit, log.child('kraken')));
    }
  }

  async start(): Promise<void> {
    this.recorder.start();
    await this.syncClock();
    await this.loadChain('startup');
    this.applyTracking('startup');
    this.feed.start();
    for (const f of this.leads) f.start();
    this.scheduleNextExpiry();
    this.timers.push(setInterval(() => void this.syncClock(), 15 * 60_000));
    this.timers.push(setInterval(() => process.stdout.write(`${this.statusLine()}\n`), this.cfg.statusIntervalMs));
  }

  async stop(): Promise<void> {
    for (const t of this.timers) clearInterval(t);
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.feed.stop();
    for (const f of this.leads) f.stop();
    await this.recorder.close();
    this.log.info('Recording saved', { path: this.recorder.path, lines: this.recorder.lines });
  }

  // ---------------------------------------------------------------- events

  private emit(ev: DeribitEvent): void {
    this.checkpointer.tick(wallClock.now());
    this.recorder.write(ev);
    this.books.onEvent(ev, `deribit-${this.cfg.currency.toLowerCase()}`);
    this.shadow?.onEvent(ev);
    const key = ev.type === 'lead' ? `lead:${ev.source}` : ev.type;
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    this.lastSeen.set(key, ev.recv);
    if (ev.type === 'index') {
      this.lastIndex = { ts: ev.ts, price: ev.price };
      this.watcher.onIndex(ev.ts, ev.price);
    } else if (ev.type === 'expiryEst') {
      this.lastEst = ev;
      this.watcher.onEstimate(ev.ts, ev.price, ev.estimated, ev.leftTicks, ev.totalTicks);
    } else if (ev.type === 'feedStatus' && !ev.connected && ev.feed === `deribit-${this.cfg.currency.toLowerCase()}`) {
      this.watcher.onBreak(ev.recv);
    }
  }

  /**
   * Start each UTC day's file with what a replay of that day needs: the chain,
   * what is tracked, and every intact book as a snapshot (Deribit sends
   * snapshots only on subscribing, and the recorder runs for days).
   */
  private checkpoint(now: number): void {
    const specs = [...this.tracker.specs.values()];
    this.recorder.write({ type: 'instruments', recv: now, currency: this.cfg.currency, specs });
    this.recorder.write({ type: 'tracking', recv: now, expiries: [...this.tracker.trackedExpiries], instruments: [...this.tracker.tracked].sort() });
    const snaps = this.books.snapshots(now);
    for (const s of snaps) this.recorder.write(s);
    this.recorder.audit('checkpoint', { books: snaps.length, options: specs.length }, now);
    this.log.info('Day checkpoint written', { books: snaps.length, options: specs.length });
  }

  // ---------------------------------------------------------------- chain

  private async loadChain(reason: string): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        const specs = await this.rest.optionSpecs(this.cfg.currency);
        this.tracker.setChain(specs);
        this.lastReloadAt = wallClock.now();
        this.emit({ type: 'instruments', recv: wallClock.now(), currency: this.cfg.currency, specs });
        this.log.info('Option chain loaded', { reason, options: specs.length, expiries: new Set(specs.map((s) => s.expiry)).size });
        return;
      } catch (err) {
        const wait = Math.min(60_000, 2000 * 2 ** Math.min(attempt, 5));
        this.log.warn('Could not load the option chain; retrying', { attempt, retryInMs: wait, error: String(err) });
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }

  private applyTracking(reason: string): void {
    const ch = this.tracker.recompute(wallClock.now());
    if (ch.added.length === 0 && ch.removed.length === 0 && reason !== 'startup') return;
    this.emit({ type: 'tracking', recv: wallClock.now(), expiries: ch.expiries, instruments: [...this.tracker.tracked].sort() });
    this.log.info('Tracked expiries', {
      reason,
      expiries: ch.expiries.map((e) => new Date(e).toISOString().slice(0, 16)),
      books: this.tracker.tracked.size,
      added: ch.added.length,
      removed: ch.removed.length,
    });
    if (reason !== 'startup') {
      void this.feed.updateBooks(ch.added, ch.removed); // paced and coalesced; handles its own failures
    }
  }

  private onInstrumentState(name: string, state: string): void {
    if (this.tracker.isTerminal(state)) {
      if (this.tracker.onTerminalState(name, state, wallClock.now())) this.applyTracking(`${name} ${state}`);
      return;
    }
    if (state === 'open' && !this.tracker.specs.has(name)) this.scheduleReload();
  }

  /** New listings arrive in bursts (a whole expiry at once): reload the chain once, shortly after. */
  private scheduleReload(): void {
    if (this.reloadTimer) return;
    const minGap = 5 * 60_000;
    const delay = Math.max(15_000, this.lastReloadAt + minGap - wallClock.now());
    this.reloadTimer = setTimeout(() => {
      this.reloadTimer = undefined;
      void this.loadChain('new listings').then(() => this.applyTracking('new listings'));
    }, delay);
  }

  // ---------------------------------------------------------------- expiry

  private scheduleNextExpiry(): void {
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    const next = this.tracker.nextExpiry(wallClock.now());
    if (next === undefined) {
      this.log.warn('No future expiry tracked; checking again in 10 minutes');
      this.expiryTimer = setTimeout(() => void this.loadChain('no expiry').then(() => {
        this.applyTracking('reload');
        this.scheduleNextExpiry();
      }), 10 * 60_000);
      return;
    }
    const wait = Math.max(0, next - wallClock.now() + 5000);
    this.log.info('Next expiry', { expiry: new Date(next).toISOString(), inMinutes: Math.round(wait / 60_000) });
    this.expiryTimer = setTimeout(() => void this.onExpiry(next), wait);
  }

  private async onExpiry(expiry: number): Promise<void> {
    this.applyTracking('expiry');
    void this.awaitDelivery(expiry);
    // Next listings and the new nearest expiry.
    await new Promise((r) => setTimeout(r, 120_000));
    await this.loadChain('daily reload after expiry');
    this.applyTracking('daily reload');
    this.scheduleNextExpiry();
  }

  /** Poll the official delivery price for this expiry, then score our reconstruction against it. */
  private async awaitDelivery(expiry: number): Promise<void> {
    const date = deliveryDate(expiry);
    const deadline = expiry + 30 * 60_000;
    await new Promise((r) => setTimeout(r, 20_000));
    while (wallClock.now() < deadline) {
      try {
        const rows = await this.rest.deliveryPrices(this.cfg.index, 3);
        const row = rows.find((r) => r.date === date);
        if (row) {
          this.emit({ type: 'delivery', recv: wallClock.now(), index: this.cfg.index, date, price: row.price });
          this.reportSettlement(this.watcher.check(expiry, row.price, date));
          return;
        }
      } catch (err) {
        this.log.debug('Delivery price not available yet', { error: String(err) });
      }
      await new Promise((r) => setTimeout(r, 15_000));
    }
    this.log.warn('No official delivery price published within 30 minutes', { date });
  }

  private reportSettlement(c: SettlementCheck): void {
    this.checks.push(c);
    this.recorder.audit('settlementCheck', { check: c }, wallClock.now());
    const rows = c.candidates.map((k) => `${k.method}: ${k.value.toFixed(2)} (${k.errUsd >= 0 ? '+' : ''}${k.errUsd.toFixed(2)} USD, ${k.errBps.toFixed(2)} bps, n=${k.samples})`);
    const level = c.ruleConfirmed ? 'info' : 'warn';
    const verdict = c.ruleConfirmed
      ? 'rule confirmed'
      : c.coverage < 1
        ? `not scored: the recorder missed ${Math.round((1 - c.coverage) * c.windowSec / c.tickSec)} of the samples`
        : 'RULE MISMATCH: check whether Deribit changed its settlement method';
    this.log[level](`Settlement check ${c.date}: official ${c.official}, ${verdict}`, {
      coverage: `${(c.coverage * 100).toFixed(1)}% of samples`,
      indexPrints: c.indexPrints,
      tickSec: c.tickSec,
      totalTicks: c.totalTicks,
      samplesMatchingDeribit: `${c.ticks.matched}/${c.ticks.compared}`,
      ...(c.ticks.impliedAverage !== undefined ? { impliedByEstimates: Number(c.ticks.impliedAverage.toFixed(4)) } : {}),
      best: c.best ? c.best.method : 'n/a',
      candidates: rows,
    });
  }

  // ---------------------------------------------------------------- misc

  private async syncClock(): Promise<void> {
    const r = await this.rest.clockOffset();
    if (!r) {
      this.log.warn('Clock sync with Deribit failed; keeping the previous offset');
      return;
    }
    if (r.rttMs > 1000) {
      this.log.warn('Clock sync too imprecise; keeping the previous offset', { rttMs: r.rttMs });
      return;
    }
    wallClock.offsetMs = r.offsetMs;
    this.emit({ type: 'clock', recv: wallClock.now(), offsetMs: r.offsetMs, rttMs: r.rttMs });
    this.log[Math.abs(r.offsetMs) > 250 ? 'warn' : 'info']('Clock synchronised to Deribit', {
      localMinusDeribitMs: Math.round(r.offsetMs),
      precisionMs: Math.round(r.rttMs / 2),
    });
  }

  statusLine(): string {
    const now = wallClock.now();
    const age = (k: string) => {
      const t = this.lastSeen.get(k);
      return t === undefined ? '-' : `${Math.round((now - t) / 1000)}s`;
    };
    const idx = this.lastIndex ? this.lastIndex.price.toFixed(2) : '?';
    const est = this.lastEst?.estimated
      ? ` est ${this.lastEst.price.toFixed(2)} (${this.lastEst.leftTicks ?? '?'}/${this.lastEst.totalTicks ?? '?'} ticks left)`
      : '';
    const s = this.feed.stats;
    const leads = this.cfg.leads.map((l) => `${l} ${age(`lead:${l}`)}`).join(', ');
    return (
      `${this.cfg.index} ${idx}${est} | books ${this.feed.bookCount} (${this.counts.get('book') ?? 0} msgs, ${s.gaps} gaps) ` +
      `| trades ${this.counts.get('trade') ?? 0} | marks ${this.counts.get('marks') ?? 0} | leads: ${leads} | written ${this.recorder.lines}` +
      (this.shadow ? ` | shadow ${this.shadow.stats.orders} orders, ${this.shadow.stats.fills} fills${this.shadow.stats.errors ? `, ${this.shadow.stats.errors} ERRORS` : ''}` : '')
    );
  }
}

/** `--currency eth`, `--run-seconds 120` override DERIBIT_CURRENCY / DERIBIT_RUN_SECONDS. */
function applyCliFlags(args: string[]): void {
  const map: Record<string, string> = { '--currency': 'DERIBIT_CURRENCY', '--run-seconds': 'DERIBIT_RUN_SECONDS', '--data-dir': 'DERIBIT_DATA_DIR' };
  for (let i = 0; i < args.length; i++) {
    const [flag, inline] = args[i]!.split('=', 2) as [string, string | undefined];
    const key = map[flag];
    if (!key) throw new Error(`Unknown argument ${args[i]} (supported: ${Object.keys(map).join(', ')})`);
    const value = inline ?? args[++i];
    if (!value) throw new Error(`${flag} needs a value`);
    process.env[key] = value;
  }
}

async function main(): Promise<void> {
  dotenv.config({ path: process.env['DERIBIT_ENV_FILE'] ?? '.env', quiet: true });
  applyCliFlags(process.argv.slice(2));
  const cfg = loadDeribitConfig();
  const log = createLog(cfg.logLevel, `deribit-${cfg.currency.toLowerCase()}`);
  log.info('Deribit recorder starting (public market data only: no account, no orders)', {
    currency: cfg.currency,
    trackExpiries: cfg.trackExpiries,
    leads: cfg.leads,
    dataDir: cfg.dataDir,
  });
  const rec = new DeribitRecorder(cfg, log);
  let stopping = false;
  const shutdown = async (why: string) => {
    if (stopping) return;
    stopping = true;
    log.info(`Shutting down (${why})`);
    await rec.stop();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (err) => log.error('Unhandled rejection', { error: String(err) }));
  await rec.start();
  if (cfg.runSeconds > 0) setTimeout(() => void shutdown(`DERIBIT_RUN_SECONDS=${cfg.runSeconds}`), cfg.runSeconds * 1000);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
  process.exit(1);
});
