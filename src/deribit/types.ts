/**
 * Recorded events for the Deribit options stream.
 *
 * Every event is what this process received, when (`recv`, local clock
 * corrected to Deribit server time), and the exchange's own timestamp (`ts`)
 * where it has one. The same objects are written to disk (gzipped JSONL) and
 * can be replayed through a future engine bit for bit.
 */

/** One option listing, as given by public/get_instruments. */
export interface OptionSpec {
  name: string;
  strike: number;
  optionType: 'call' | 'put';
  /** Expiry, ms since the epoch (08:00 UTC for Deribit's standard expiries). */
  expiry: number;
  /** `reversed` = inverse (premium and payout in BTC/ETH); `linear` = USDC-settled. */
  instrumentType: string;
  settlementCurrency: string;
  tickSize: number;
  /** Larger ticks above given prices, as [above_price, tick_size] pairs. */
  tickSizeSteps: [number, number][];
  minTradeAmount: number;
  contractSize: number;
  priceIndex: string;
}

/** A constituent exchange of a Deribit index: [exchange, price, weight %, enabled 1/0, exchange ts]. */
export type RankRow = [string, number | null, number, 0 | 1, number];

/** Order book level change: [action, price, amount]. Amount is in BTC/ETH contracts for options. */
export type BookLevel = ['new' | 'change' | 'delete', number, number];

/** Chain mark price: [instrument, mark price (in BTC/ETH for inverse options), mark IV as a fraction]. */
export type MarkRow = [string, number, number];

export type DeribitEvent =
  /** Deribit price index (the settlement source), about once a second. */
  | { type: 'index'; recv: number; index: string; ts: number; price: number }
  /** Index constituents with their weights, about once a second. */
  | { type: 'ranking'; recv: number; index: string; ts: number; rows: RankRow[] }
  /**
   * Deribit's running estimate of the next delivery price. Outside the
   * settlement window `estimated` is false and `price` is the index; inside
   * it, `leftTicks`/`totalTicks` count the averaging samples.
   */
  | {
      type: 'expiryEst';
      recv: number;
      index: string;
      ts: number;
      price: number;
      seconds: number;
      estimated: boolean;
      leftTicks?: number;
      totalTicks?: number;
    }
  /** DVOL, Deribit's 30-day implied volatility index (percent). */
  | { type: 'dvol'; recv: number; index: string; ts: number; value: number }
  /**
   * Full-depth order book notification. `snapshot` replaces the book;
   * otherwise apply the level changes. `prevChangeId` must equal the previous
   * `changeId` for this instrument, or the book is invalid until the next snapshot.
   */
  | {
      type: 'book';
      recv: number;
      instrument: string;
      ts: number;
      changeId: number;
      prevChangeId?: number;
      snapshot: boolean;
      bids: BookLevel[];
      asks: BookLevel[];
    }
  /** A missed book update was detected; the instrument was resubscribed and a fresh snapshot follows. */
  | { type: 'bookGap'; recv: number; instrument: string; expectedPrev: number; gotPrev: number | null }
  /** Mark prices: every update for tracked expiries; `full` = the whole chain (periodic). */
  | { type: 'marks'; recv: number; index: string; ts: number; full: boolean; marks: MarkRow[] }
  /** One option trade. `iv` is in percent, as Deribit sends it. */
  | {
      type: 'trade';
      recv: number;
      instrument: string;
      ts: number;
      tradeId: string;
      seq: number;
      price: number;
      amount: number;
      direction: 'buy' | 'sell';
      /** Absent in some older (Tardis.dev) recordings. */
      indexPrice?: number;
      markPrice?: number;
      iv?: number;
      liquidation?: string;
      blockTradeId?: string;
      comboId?: string;
    }
  /** Perpetual top of book and reference prices (hedging instrument). */
  | {
      type: 'perp';
      recv: number;
      instrument: string;
      ts: number;
      bid: number | null;
      bidSize: number;
      ask: number | null;
      askSize: number;
      mark: number;
      index: number;
      last: number | null;
      funding8h?: number;
    }
  /** Option listings (all active options at startup and after each daily reload; single new listings as they appear). */
  | { type: 'instruments'; recv: number; currency: string; specs: OptionSpec[] }
  /** Instrument lifecycle: open, locked, settlement, delivered, inactive, halted, archivized. */
  | { type: 'instrumentState'; recv: number; instrument: string; ts: number; state: string }
  /** Which option books are being recorded from now on. */
  | { type: 'tracking'; recv: number; expiries: number[]; instruments: string[] }
  /** Official delivery (settlement) price of an index for a date, from public/get_delivery_prices. */
  | { type: 'delivery'; recv: number; index: string; date: string; price: number }
  /** Index trading lock for our index (platform_state), on change only. */
  | { type: 'platform'; recv: number; index: string; locked: boolean }
  /** Spot price on a constituent/lead exchange, with the exchange's timestamp. */
  | { type: 'lead'; recv: number; source: string; ts: number; price: number }
  | { type: 'feedStatus'; recv: number; feed: string; connected: boolean }
  /** Local clock offset against Deribit server time (local - server, ms). */
  | { type: 'clock'; recv: number; offsetMs: number; rttMs: number };

export type DeribitEventType = DeribitEvent['type'];

/** Event types a replay consumes; anything else in a recording (e.g. `audit`) is ignored. */
export const DERIBIT_INPUT_TYPES: ReadonlySet<string> = new Set<DeribitEventType>([
  'index',
  'ranking',
  'expiryEst',
  'dvol',
  'book',
  'bookGap',
  'marks',
  'trade',
  'perp',
  'instruments',
  'instrumentState',
  'tracking',
  'delivery',
  'platform',
  'lead',
  'feedStatus',
  'clock',
]);

export type Currency = 'BTC' | 'ETH';
