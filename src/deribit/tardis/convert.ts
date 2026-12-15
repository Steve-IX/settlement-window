import {
  bookEvent,
  expiryEstEvent,
  indexEvent,
  isBookSnapshot,
  marksEvent,
  tradeEvent,
  type RawBook,
  type RawEstimate,
  type RawIndex,
  type RawMark,
  type RawTrade,
} from '../messages.js';
import { applyLevels as apply, snapshotOf } from '../bookState.js';
import type { Currency, DeribitEvent, OptionSpec } from '../types.js';
import type { TardisLine } from './lines.js';

/**
 * Turns one day of Tardis.dev raw Deribit lines (merged in receive order)
 * into the recorder's events, so a Tardis.dev day replays exactly like a
 * day we recorded ourselves.
 *
 * Order books need their whole history: Tardis.dev's only snapshots are at
 * 00:00 UTC (and after a reconnect). So every book message of the day is
 * applied here, but events are written only from `writeFrom` on; at that
 * moment each intact book is written as one snapshot of its current state.
 *
 * Book integrity is checked like the live feed does: each change must follow
 * the previous change id. A gap writes `bookGap` and the book is unusable
 * until a snapshot. A dropped Tardis.dev connection (empty line) makes the
 * books of that request suspect: the next message proves continuity (its
 * prev_change_id is our last change id: nothing was missed, and the book is
 * written again as a snapshot) or not (a gap). A dropped market-data stream
 * (index, estimates, marks) is written as `feedStatus` disconnected, which
 * breaks the index history in the replay, as a live disconnect would.
 */

export type StreamKind = 'market' | 'book' | 'trades';

export interface StreamPlan {
  kind: StreamKind;
  /** Option names of a book or trades stream. */
  instruments: string[];
}

export interface ConverterOptions {
  currency: Currency;
  /** Price index, e.g. btc_usd. */
  index: string;
  /** Feed name the replay listens to for disconnects, e.g. deribit-btc. */
  feed: string;
  expiry: number;
  /** The expiring options (also the tracked set). */
  specs: OptionSpec[];
  streams: StreamPlan[];
  writeFrom: number;
  emit: (ev: DeribitEvent) => void;
}

export interface ConverterStats {
  lines: number;
  badLines: number;
  ignoredLines: number;
  events: Record<string, number>;
  gaps: number;
  /** Disconnect markers up to expiry, by stream kind. */
  disconnects: Record<StreamKind, number>;
  /** Disconnect markers after expiry (Tardis.dev's recorder routinely reconnects around Deribit's 08:00 settlement). */
  lateDisconnects: number;
  /** Books whose continuity a later message proved after a disconnect. */
  resumedBooks: number;
  /** Books written as snapshots at `writeFrom`. */
  booksAtWrite: number;
  /** Usable books when the settlement window opened (expiry - 30 min). */
  booksAtWindow: number | undefined;
  indexPrints: number;
  /** Longest stretch without an index print between writeFrom and expiry (ms). */
  maxIndexGapMs: number;
  /** recv - exchange timestamp of index prints (ms): Tardis.dev's latency plus clock offset. */
  indexLagMs: number[];
}

interface BookState {
  bids: Map<number, number>;
  asks: Map<number, number>;
  changeId: number;
  ts: number;
  /** Has a snapshot and no gap since. */
  valid: boolean;
  /** A disconnect happened since the last message: continuity unproven. */
  suspect: boolean;
}

interface Rpc {
  params?: { channel?: string; data?: unknown };
}

export class TardisDayConverter {
  readonly stats: ConverterStats = {
    lines: 0,
    badLines: 0,
    ignoredLines: 0,
    events: {},
    gaps: 0,
    disconnects: { market: 0, book: 0, trades: 0 },
    lateDisconnects: 0,
    resumedBooks: 0,
    booksAtWrite: 0,
    booksAtWindow: undefined,
    indexPrints: 0,
    maxIndexGapMs: 0,
    indexLagMs: [],
  };
  private readonly tracked: Set<string>;
  private readonly books = new Map<string, BookState>();
  /** Book stream index of each instrument. */
  private readonly bookStream = new Map<string, number>();
  private writing = false;
  private marketDown = false;
  /** Exchange time of the last index print at or before expiry. */
  private lastIndexTs: number | undefined;
  private readonly windowOpen: number;

  constructor(private readonly o: ConverterOptions) {
    this.tracked = new Set(o.specs.map((s) => s.name));
    o.streams.forEach((s, i) => {
      if (s.kind === 'book') for (const name of s.instruments) this.bookStream.set(name, i);
    });
    this.windowOpen = o.expiry - 30 * 60_000;
  }

  /** Feed the next line (merged receive order). */
  push(line: TardisLine): void {
    if (!this.writing && line.recv >= this.o.writeFrom) this.begin(this.o.writeFrom);
    if (this.stats.booksAtWindow === undefined && line.recv >= this.windowOpen) this.stats.booksAtWindow = this.usableBooks().length;
    this.stats.lines++;
    const plan = this.o.streams[line.stream];
    if (!plan) throw new Error(`line from unknown stream ${line.stream}`);
    if (line.message === undefined) {
      this.onDisconnect(line.recv, line.nextRecv, plan);
      return;
    }
    let m: Rpc;
    try {
      m = JSON.parse(line.message) as Rpc;
    } catch {
      this.stats.badLines++;
      return;
    }
    const channel = m.params?.channel;
    const data = m.params?.data;
    if (!channel || data === undefined) {
      this.stats.ignoredLines++;
      return;
    }
    if (plan.kind === 'market' && this.marketDown) {
      this.marketDown = false;
      this.write({ type: 'feedStatus', recv: line.recv, feed: this.o.feed, connected: true });
    }
    if (channel.startsWith('book.')) this.onBook(data as RawBook, line.recv);
    else if (channel.startsWith('deribit_price_index.')) this.onIndex(data as RawIndex, line.recv);
    else if (channel.startsWith('estimated_expiration_price.')) this.write(expiryEstEvent(data as RawEstimate, line.recv, this.o.index));
    else if (channel.startsWith('markprice.options.')) {
      const ev = marksEvent((data as RawMark[]).filter((r) => this.tracked.has(r.instrument_name)), line.recv, this.o.index, false);
      if (ev) this.write(ev);
    } else if (channel.startsWith('trades.')) {
      for (const t of data as RawTrade[]) if (this.tracked.has(t.instrument_name)) this.write(tradeEvent(t, line.recv));
    } else this.stats.ignoredLines++;
  }

  /** No more lines. Writes the header events if the data never reached `writeFrom`. */
  finish(): ConverterStats {
    if (!this.writing) this.begin(this.o.writeFrom);
    // The stretch from the last print before expiry to expiry.
    this.stats.maxIndexGapMs = Math.max(this.stats.maxIndexGapMs, this.o.expiry - (this.lastIndexTs ?? this.o.writeFrom));
    return this.stats;
  }

  // ---------------------------------------------------------------- internals

  private write(ev: DeribitEvent): void {
    if (!this.writing) return;
    this.stats.events[ev.type] = (this.stats.events[ev.type] ?? 0) + 1;
    this.o.emit(ev);
  }

  private usableBooks(): [string, BookState][] {
    return [...this.books].filter(([, b]) => b.valid && !b.suspect);
  }

  private begin(at: number): void {
    this.writing = true;
    this.write({ type: 'instruments', recv: at, currency: this.o.currency, specs: this.o.specs });
    this.write({ type: 'tracking', recv: at, expiries: [this.o.expiry], instruments: this.o.specs.map((s) => s.name) });
    const usable = this.usableBooks();
    for (const [name, b] of usable) this.write(snapshotOf(name, b, at));
    this.stats.booksAtWrite = usable.length;
  }

  private onIndex(d: RawIndex, recv: number): void {
    if (d.index_name !== this.o.index) return;
    if (this.writing) {
      this.stats.indexPrints++;
      if (d.timestamp <= this.o.expiry) {
        this.stats.maxIndexGapMs = Math.max(this.stats.maxIndexGapMs, d.timestamp - (this.lastIndexTs ?? this.o.writeFrom));
        this.lastIndexTs = d.timestamp;
      }
      this.stats.indexLagMs.push(recv - d.timestamp);
    }
    this.write(indexEvent(d, recv));
  }

  private onBook(d: RawBook, recv: number): void {
    const name = d.instrument_name;
    if (!this.tracked.has(name)) {
      this.stats.ignoredLines++;
      return;
    }
    let b = this.books.get(name);
    if (!b) {
      b = { bids: new Map(), asks: new Map(), changeId: -1, ts: 0, valid: false, suspect: false };
      this.books.set(name, b);
    }
    if (isBookSnapshot(d)) {
      b.bids.clear();
      b.asks.clear();
      apply(b.bids, d.bids);
      apply(b.asks, d.asks);
      b.changeId = d.change_id;
      b.ts = d.timestamp;
      b.valid = true;
      b.suspect = false;
      this.write(bookEvent(d, recv));
      return;
    }
    if (!b.valid) return; // waiting for a snapshot
    if (d.prev_change_id !== b.changeId) {
      this.stats.gaps++;
      const wasUsable = !b.suspect;
      b.valid = false;
      b.suspect = false;
      // A suspect book was already reported when its stream dropped.
      if (wasUsable) this.write({ type: 'bookGap', recv, instrument: name, expectedPrev: b.changeId, gotPrev: d.prev_change_id ?? null });
      return;
    }
    apply(b.bids, d.bids);
    apply(b.asks, d.asks);
    b.changeId = d.change_id;
    b.ts = d.timestamp;
    if (b.suspect) {
      b.suspect = false;
      this.stats.resumedBooks++;
      this.write(snapshotOf(name, b, recv));
      return;
    }
    this.write(bookEvent(d, recv));
  }

  private onDisconnect(recv: number, reconnect: number | undefined, plan: StreamPlan): void {
    // Counted by when the connection came back: Tardis.dev's recorder reconnects around Deribit's 08:00 settlement.
    if ((reconnect ?? recv) <= this.o.expiry) this.stats.disconnects[plan.kind]++;
    else this.stats.lateDisconnects++;
    if (plan.kind === 'trades') return; // missed trades cannot be recovered; nothing to invalidate
    if (plan.kind === 'market') {
      if (!this.marketDown) {
        this.marketDown = true;
        // The replay drops every book on a disconnect; books on their own
        // streams are unaffected, so the intact ones are written again.
        this.write({ type: 'feedStatus', recv, feed: this.o.feed, connected: false });
        for (const [name, b] of this.usableBooks()) this.write(snapshotOf(name, b, recv));
      }
      return;
    }
    for (const name of plan.instruments) {
      const b = this.books.get(name);
      if (!b || !b.valid || b.suspect) continue;
      b.suspect = true;
      this.write({ type: 'bookGap', recv, instrument: name, expectedPrev: b.changeId, gotPrev: null });
    }
  }
}
