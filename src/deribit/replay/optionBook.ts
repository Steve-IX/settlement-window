import type { BookLevel } from '../types.js';

/**
 * One option's order book rebuilt from recorded snapshots and changes.
 *
 * Every level carries a sequence number that changes whenever Deribit updates
 * that price. A simulated taker records what it took against the sequence it
 * saw (`Taken`): the same resting quote cannot be bought twice, and the
 * liquidity counts again only once the level is requoted. That keeps a
 * replay from "buying" one stale quote every second for minutes.
 */
export interface Level {
  price: number;
  amount: number;
  seq: number;
}

export interface Fill {
  price: number;
  amount: number;
}

/** Liquidity a simulated trader already took: instrument|side|price -> amount at a level sequence. */
export type Taken = Map<string, { seq: number; amount: number }>;

let nextSeq = 1;

export class OptionBook {
  private readonly bids = new Map<number, Level>();
  private readonly asks = new Map<number, Level>();
  /**
   * none: no snapshot yet (or dropped after a gap or disconnect);
   * live: readable; suspended: the feed went quiet, so updates may have been
   * missed: unreadable until the next change proves none were (its
   * prevChangeId is our last change id) or a snapshot arrives.
   */
  private state: 'none' | 'live' | 'suspended' = 'none';
  private changeId: number | undefined;
  /** Exchange time of the last update. */
  ts = 0;

  constructor(readonly instrument: string) {}

  /** Readable: a snapshot arrived and nothing since put the book in doubt. */
  get valid(): boolean {
    return this.state === 'live';
  }

  apply(snapshot: boolean, bids: readonly BookLevel[], asks: readonly BookLevel[], ts: number, changeId?: number, prevChangeId?: number): void {
    if (snapshot) {
      this.bids.clear();
      this.asks.clear();
      this.state = 'live';
    } else if (this.state === 'none') {
      return; // changes before a snapshot cannot be placed
    } else if (this.state === 'suspended') {
      if (prevChangeId === undefined || prevChangeId !== this.changeId) {
        this.invalidate(); // something was missed: wait for a snapshot
        return;
      }
      this.state = 'live';
    }
    for (const l of bids) update(this.bids, l);
    for (const l of asks) update(this.asks, l);
    this.ts = ts;
    if (changeId !== undefined) this.changeId = changeId;
  }

  /** A gap or disconnect: the book is unknown until the next snapshot. */
  invalidate(): void {
    this.state = 'none';
    this.changeId = undefined;
    this.bids.clear();
    this.asks.clear();
  }

  /** The feed went quiet: unreadable until continuity is proven (see `state`). */
  suspend(): void {
    if (this.state === 'live') this.state = 'suspended';
  }

  /** Levels a buyer ('buy' -> asks) or seller ('sell' -> bids) would trade against, best first, net of what `taken` already used. */
  levels(side: 'buy' | 'sell', taken?: Taken): Level[] {
    if (!this.valid) return [];
    const book = side === 'buy' ? this.asks : this.bids;
    const out: Level[] = [];
    for (const l of book.values()) {
      const used = taken?.get(takenKey(this.instrument, side, l.price));
      const amount = used && used.seq === l.seq ? l.amount - used.amount : l.amount;
      if (amount > 1e-12) out.push({ price: l.price, amount, seq: l.seq });
    }
    return out.sort((a, b) => (side === 'buy' ? a.price - b.price : b.price - a.price));
  }

  best(side: 'buy' | 'sell', taken?: Taken): Level | undefined {
    if (!this.valid) return undefined;
    const book = side === 'buy' ? this.asks : this.bids;
    let best: Level | undefined;
    for (const l of book.values()) {
      if (best && (side === 'buy' ? l.price >= best.price : l.price <= best.price)) continue;
      const used = taken?.get(takenKey(this.instrument, side, l.price));
      const amount = used && used.seq === l.seq ? l.amount - used.amount : l.amount;
      if (amount > 1e-12) best = { price: l.price, amount, seq: l.seq };
    }
    return best;
  }

  /**
   * Take up to `amount` at prices no worse than `limit`, walking the book, and
   * record the liquidity used in `taken`. Returns the fills (empty if none).
   */
  take(side: 'buy' | 'sell', amount: number, limit: number, taken: Taken): Fill[] {
    const fills: Fill[] = [];
    let left = amount;
    for (const l of this.levels(side, taken)) {
      if (left <= 1e-12) break;
      if (side === 'buy' ? l.price > limit + 1e-12 : l.price < limit - 1e-12) break;
      const q = Math.min(left, l.amount);
      fills.push({ price: l.price, amount: q });
      left -= q;
      const key = takenKey(this.instrument, side, l.price);
      const used = taken.get(key);
      taken.set(key, { seq: l.seq, amount: (used && used.seq === l.seq ? used.amount : 0) + q });
    }
    return fills;
  }
}

function update(book: Map<number, Level>, [action, price, amount]: BookLevel): void {
  if (action === 'delete' || !(amount > 0)) book.delete(price);
  else book.set(price, { price, amount, seq: nextSeq++ });
}

export function takenKey(instrument: string, side: 'buy' | 'sell', price: number): string {
  return `${instrument}|${side}|${price}`;
}
