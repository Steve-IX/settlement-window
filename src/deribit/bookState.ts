import type { BookLevel, DeribitEvent } from './types.js';

/**
 * Order books as recorded events describe them, kept so they can be written
 * back as snapshots. Deribit sends a book's snapshot only when it is
 * subscribed; the recorder runs for days, so without these a day's file would
 * hold changes to books whose start is in an older file. The recorder writes
 * every intact book as a snapshot at the start of each UTC day (a
 * checkpoint), and the Tardis.dev importer at the start of what it writes.
 */

export interface BookLevels {
  bids: Map<number, number>;
  asks: Map<number, number>;
  changeId: number;
  /** Exchange time of the last update. */
  ts: number;
}

type BookEvent = Extract<DeribitEvent, { type: 'book' }>;

/** Apply level changes: new/change set the amount, delete (or a zero amount) removes the level. */
export function applyLevels(side: Map<number, number>, levels: readonly BookLevel[]): void {
  for (const [action, price, amount] of levels) {
    if (action === 'delete' || !(amount > 0)) side.delete(price);
    else side.set(price, amount);
  }
}

/** The book's current state as one snapshot event (bids best first, asks best first). */
export function snapshotOf(instrument: string, b: BookLevels, recv: number): BookEvent {
  const bids: BookLevel[] = [...b.bids].sort((x, y) => y[0] - x[0]).map(([p, a]) => ['new', p, a]);
  const asks: BookLevel[] = [...b.asks].sort((x, y) => x[0] - y[0]).map(([p, a]) => ['new', p, a]);
  return { type: 'book', recv, instrument, ts: b.ts, changeId: b.changeId, snapshot: true, bids, asks };
}

/**
 * Every book of a recording, rebuilt from its events: a snapshot makes a book
 * intact, a change applies only to an intact book whose last change id it
 * follows (else the book is dropped until the next snapshot, as the replay
 * would), and a gap or a feed disconnect drops it.
 */
export class BookStates {
  private readonly books = new Map<string, BookLevels>();

  /** Feed one recorded event; anything but books, gaps, disconnects and tracking is ignored. */
  onEvent(ev: DeribitEvent, feed: string): void {
    if (ev.type === 'book') this.apply(ev);
    else if (ev.type === 'bookGap') this.books.delete(ev.instrument);
    else if (ev.type === 'feedStatus' && ev.feed === feed && !ev.connected) this.books.clear();
    else if (ev.type === 'tracking') {
      const keep = new Set(ev.instruments);
      for (const name of [...this.books.keys()]) if (!keep.has(name)) this.books.delete(name);
    }
  }

  apply(ev: BookEvent): void {
    if (ev.snapshot) {
      const b: BookLevels = { bids: new Map(), asks: new Map(), changeId: ev.changeId, ts: ev.ts };
      applyLevels(b.bids, ev.bids);
      applyLevels(b.asks, ev.asks);
      this.books.set(ev.instrument, b);
      return;
    }
    const b = this.books.get(ev.instrument);
    if (!b) return;
    if (ev.prevChangeId !== undefined && ev.prevChangeId !== b.changeId) {
      this.books.delete(ev.instrument);
      return;
    }
    applyLevels(b.bids, ev.bids);
    applyLevels(b.asks, ev.asks);
    b.changeId = ev.changeId;
    b.ts = ev.ts;
  }

  get size(): number {
    return this.books.size;
  }

  /** Snapshots of every intact book, by instrument name. */
  snapshots(recv: number): BookEvent[] {
    return [...this.books.keys()].sort().map((name) => snapshotOf(name, this.books.get(name)!, recv));
  }
}

/**
 * Calls `onNewDay` once per UTC day change, from the first `tick` after
 * midnight (not on the first tick ever: a recorder that has just started gets
 * its snapshots from the subscriptions).
 */
export class DayCheckpointer {
  private day = '';

  constructor(private readonly onNewDay: (now: number) => void) {}

  tick(now: number): void {
    const day = new Date(now).toISOString().slice(0, 10);
    if (day === this.day) return;
    const first = this.day === '';
    this.day = day;
    if (!first) this.onNewDay(now);
  }
}
