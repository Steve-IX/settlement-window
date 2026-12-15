import type { Log } from '../shared/core/log.js';
import { wallClock } from '../shared/core/clock.js';
import { ReconnectingWs } from '../shared/feeds/reconnectingWs.js';
import {
  bookEvent,
  dvolEvent,
  expiryEstEvent,
  indexEvent,
  instrumentStateEvent,
  isBookSnapshot,
  marksEvent,
  perpEvent,
  rankingEvent,
  tradeEvent,
  type RawBook,
  type RawEstimate,
  type RawIndex,
  type RawMark,
  type RawRanking,
  type RawTicker,
  type RawTrade,
} from './messages.js';
import type { Currency, DeribitEvent } from './types.js';

/**
 * Deribit public market data over one WebSocket (JSON-RPC 2.0).
 *
 * Follows Deribit's published practice: heartbeats answered with
 * public/test, subscriptions batched and paced under the ~3.3 requests/s
 * limit of public/subscribe (every subscribe/unsubscribe, from any caller,
 * goes through one pacer: a burst of changes at the 08:00 rollover once got
 * the connection closed with `over_limit`; book changes are also coalesced
 * into one diff), full-depth books on the public 100 ms channel
 * (the `raw` channel needs a login), and change_id/prev_change_id checked on
 * every book update. A missed update emits `bookGap` and resubscribes that
 * book, which makes Deribit send a fresh snapshot.
 */
export interface DeribitFeedOptions {
  url: string;
  currency: Currency;
  /** Price index, e.g. btc_usd. */
  index: string;
  bookInterval: '100ms' | 'agg2';
  heartbeatSec: number;
  /** Record the whole chain's mark prices this often (ms); tracked expiries are recorded on every update. */
  fullMarksEveryMs: number;
  emit: (ev: DeribitEvent) => void;
  log: Log;
  /** Option books to stream, asked on every (re)connect. */
  bookInstruments: () => string[];
  isTracked: (instrument: string) => boolean;
  onInstrumentState?: (instrument: string, state: string, ts: number) => void;
  /** Channels per public/subscribe request and the minimum gap between subscription requests. */
  subscribeBatch?: number;
  subscribePaceMs?: number;
  /** Book changes arriving within this window are sent as one diff (ms). */
  coalesceMs?: number;
  requestTimeoutMs?: number;
}

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

interface RpcMessage {
  id?: number;
  method?: string;
  result?: unknown;
  error?: { code: number; message: string };
  params?: { channel?: string; data?: unknown; type?: string };
}

export class DeribitFeed extends ReconnectingWs {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  /** Last change_id per book (undefined until its snapshot arrives). */
  private readonly lastChange = new Map<string, number>();
  /** Books we want streamed. */
  private readonly books = new Set<string>();
  /** Books subscribed (or being subscribed) on the current session. */
  private readonly subscribed = new Set<string>();
  private reconciling: Promise<void> | undefined;
  private booksDirty = false;
  /** Earliest time the next subscribe/unsubscribe request may go out. */
  private nextSubscriptionAt = 0;
  private readonly resyncing = new Set<string>();
  private lastFullMarks = -Infinity;
  private platformLocked: boolean | undefined;
  private session = 0;
  readonly stats = { gaps: 0, resyncs: 0, bookMessages: 0, subscribeFailures: 0 };

  constructor(private readonly o: DeribitFeedOptions) {
    super({
      name: `deribit-${o.currency.toLowerCase()}`,
      url: o.url,
      log: o.log,
      // The index alone publishes about once a second.
      idleTimeoutMs: 30_000,
      onStatus: (connected) => o.emit({ type: 'feedStatus', recv: wallClock.now(), feed: `deribit-${o.currency.toLowerCase()}`, connected }),
    });
  }

  /** Channels that do not depend on the option chain. */
  baseChannels(): string[] {
    const cur = this.o.currency;
    const idx = this.o.index;
    return [
      `deribit_price_index.${idx}`,
      `deribit_price_ranking.${idx}`,
      `estimated_expiration_price.${idx}`,
      `deribit_volatility_index.${idx}`,
      `markprice.options.${idx}`,
      `trades.option.${cur}.100ms`,
      `ticker.${cur}-PERPETUAL.100ms`,
      `instrument.state.option.${cur}`,
      'platform_state',
    ];
  }

  bookChannel(instrument: string): string {
    return `book.${instrument}.${this.o.bookInterval}`;
  }

  /**
   * Change which option books are streamed (rollover, new listings). Calls
   * close together are merged into one paced diff; the promise settles when
   * the diff that includes this change has been sent. Failures are handled
   * here (logged, and the connection restarted so every book is resubscribed
   * from a clean state), so it never rejects.
   */
  updateBooks(add: string[], remove: string[]): Promise<void> {
    for (const n of remove) {
      if (this.books.delete(n)) {
        this.lastChange.delete(n);
        this.resyncing.delete(n);
      }
    }
    for (const n of add) this.books.add(n);
    this.booksDirty = true;
    if (!this.connected) return Promise.resolve(); // the next connect subscribes the whole set
    return this.reconcileBooks();
  }

  private reconcileBooks(): Promise<void> {
    if (this.reconciling) return this.reconciling;
    const session = this.session;
    const run = async (): Promise<void> => {
      await new Promise((r) => setTimeout(r, this.o.coalesceMs ?? 250));
      while (this.booksDirty && session === this.session) {
        this.booksDirty = false;
        const remove = [...this.subscribed].filter((n) => !this.books.has(n));
        const add = [...this.books].filter((n) => !this.subscribed.has(n));
        for (const n of remove) this.subscribed.delete(n);
        for (const n of add) this.subscribed.add(n);
        if (remove.length > 0) await this.batched('public/unsubscribe', remove.map((n) => this.bookChannel(n)), session);
        if (add.length > 0) await this.batched('public/subscribe', add.map((n) => this.bookChannel(n)), session);
      }
    };
    this.reconciling = run()
      .catch((err: unknown) => {
        if (session !== this.session) return; // the connection dropped; the new session subscribes everything
        this.o.log.warn('Book subscription update failed; reconnecting', { error: String(err) });
        this.restart('book subscription update failed');
      })
      .finally(() => {
        this.reconciling = undefined;
      });
    return this.reconciling;
  }

  get bookCount(): number {
    return this.books.size;
  }

  // ---------------------------------------------------------------- session

  protected onOpen(): void {
    this.session++;
    const session = this.session;
    this.lastChange.clear();
    this.resyncing.clear();
    this.platformLocked = undefined;
    this.books.clear();
    for (const n of this.o.bookInstruments()) this.books.add(n);
    this.subscribed.clear();
    for (const n of this.books) this.subscribed.add(n);
    this.booksDirty = false;
    void this.startSession(session).catch((err: unknown) => {
      if (session !== this.session) return;
      this.o.log.error('Deribit session setup failed; reconnecting', { error: String(err) });
      this.restart('session setup failed');
    });
  }

  protected override onClose(): void {
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error('connection closed'));
    }
    this.pending.clear();
  }

  private async startSession(session: number): Promise<void> {
    await this.request('public/set_heartbeat', { interval: this.o.heartbeatSec });
    await this.batched('public/subscribe', this.baseChannels(), session);
    await this.batched(
      'public/subscribe',
      [...this.subscribed].map((n) => this.bookChannel(n)),
      session,
    );
    this.o.log.info('Deribit subscriptions active', { base: this.baseChannels().length, books: this.subscribed.size });
    // Changes made while the session was starting.
    if (this.booksDirty && session === this.session) await this.reconcileBooks();
  }

  /** Waits for this request's slot: subscription requests from every caller go out at least subscribePaceMs apart. */
  private async subscriptionSlot(): Promise<void> {
    const pace = this.o.subscribePaceMs ?? 350;
    const now = Date.now();
    const at = Math.max(now, this.nextSubscriptionAt);
    this.nextSubscriptionAt = at + pace;
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  }

  /** Send channel lists in paced batches; logs channels the server did not confirm. */
  private async batched(method: 'public/subscribe' | 'public/unsubscribe', channels: string[], session: number): Promise<void> {
    const size = this.o.subscribeBatch ?? 100;
    for (let i = 0; i < channels.length; i += size) {
      await this.subscriptionSlot();
      if (session !== this.session) return;
      const batch = channels.slice(i, i + size);
      const result = (await this.request(method, { channels: batch })) as string[] | undefined;
      if (method === 'public/subscribe') {
        const ok = new Set(result ?? []);
        const failed = batch.filter((c) => !ok.has(c));
        if (failed.length > 0) {
          this.stats.subscribeFailures += failed.length;
          this.o.log.warn('Deribit did not confirm some subscriptions', { count: failed.length, sample: failed.slice(0, 3) });
        }
      }
    }
  }

  private request(method: string, params: Record<string, unknown>): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, this.o.requestTimeoutMs ?? 10_000);
      this.pending.set(id, { resolve, reject, timer });
      if (!this.connected) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new Error('not connected'));
        return;
      }
      this.send({ jsonrpc: '2.0', id, method, params });
    });
  }

  // ---------------------------------------------------------------- messages

  protected onText(text: string, recv: number): void {
    const m = JSON.parse(text) as RpcMessage;
    if (m.id !== undefined) {
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      clearTimeout(p.timer);
      if (m.error) p.reject(new Error(`${m.error.message} (${m.error.code})`));
      else p.resolve(m.result);
      return;
    }
    if (m.method === 'heartbeat') {
      if (m.params?.type === 'test_request') this.send({ jsonrpc: '2.0', id: this.nextId++, method: 'public/test', params: {} });
      return;
    }
    if (m.method !== 'subscription' || !m.params?.channel) return;
    this.route(m.params.channel, m.params.data, recv);
  }

  private route(channel: string, data: unknown, recv: number): void {
    const emit = this.o.emit;
    const idx = this.o.index;
    if (channel.startsWith('book.')) {
      this.onBook(data as RawBook, recv);
    } else if (channel.startsWith('deribit_price_index.')) {
      emit(indexEvent(data as RawIndex, recv));
    } else if (channel.startsWith('deribit_price_ranking.')) {
      emit(rankingEvent(data as RawRanking[], recv, idx));
    } else if (channel.startsWith('estimated_expiration_price.')) {
      emit(expiryEstEvent(data as RawEstimate, recv, idx));
    } else if (channel.startsWith('deribit_volatility_index.')) {
      emit(dvolEvent(data as { timestamp: number; volatility: number }, recv, idx));
    } else if (channel.startsWith('markprice.options.')) {
      this.onMarks(data as RawMark[], recv);
    } else if (channel.startsWith('trades.')) {
      for (const t of data as RawTrade[]) emit(tradeEvent(t, recv));
    } else if (channel.startsWith('ticker.')) {
      emit(perpEvent(data as RawTicker, recv));
    } else if (channel.startsWith('instrument.state.')) {
      const d = data as { instrument_name: string; state: string; timestamp: number };
      emit(instrumentStateEvent(d, recv));
      this.o.onInstrumentState?.(d.instrument_name, d.state, d.timestamp);
    } else if (channel === 'platform_state') {
      const d = data as { price_index?: string; locked?: boolean };
      if (d.price_index === idx && typeof d.locked === 'boolean' && d.locked !== this.platformLocked) {
        this.platformLocked = d.locked;
        emit({ type: 'platform', recv, index: idx, locked: d.locked });
      }
    }
  }

  private onMarks(rows: RawMark[], recv: number): void {
    if (rows.length === 0) return;
    const full = recv - this.lastFullMarks >= this.o.fullMarksEveryMs;
    const chosen = full ? rows : rows.filter((r) => this.o.isTracked(r.instrument_name));
    const ev = marksEvent(chosen, recv, this.o.index, full);
    if (!ev) return;
    if (full) this.lastFullMarks = recv;
    this.o.emit(ev);
  }

  private onBook(d: RawBook, recv: number): void {
    const name = d.instrument_name;
    if (!this.books.has(name)) return; // a late message for a book we just dropped
    this.stats.bookMessages++;
    const snapshot = isBookSnapshot(d);
    const last = this.lastChange.get(name);
    if (!snapshot && (last === undefined || d.prev_change_id !== last)) {
      if (this.resyncing.has(name)) return; // already waiting for a fresh snapshot
      this.stats.gaps++;
      this.o.emit({ type: 'bookGap', recv, instrument: name, expectedPrev: last ?? -1, gotPrev: d.prev_change_id ?? null });
      this.lastChange.delete(name);
      this.resync(name);
      return;
    }
    if (snapshot) this.resyncing.delete(name);
    this.lastChange.set(name, d.change_id);
    this.o.emit(bookEvent(d, recv));
  }

  /** Unsubscribe and resubscribe one book so Deribit sends a fresh snapshot. */
  private resync(name: string): void {
    this.resyncing.add(name);
    this.stats.resyncs++;
    const session = this.session;
    const ch = this.bookChannel(name);
    void (async () => {
      await this.subscriptionSlot();
      if (session !== this.session || !this.books.has(name)) return;
      await this.request('public/unsubscribe', { channels: [ch] });
      await this.subscriptionSlot();
      if (session !== this.session || !this.books.has(name)) return;
      await this.request('public/subscribe', { channels: [ch] });
    })().catch((err: unknown) => {
      if (session !== this.session) return;
      this.o.log.warn('Book resync failed; reconnecting', { instrument: name, error: String(err) });
      this.restart('book resync failed');
    });
  }
}
