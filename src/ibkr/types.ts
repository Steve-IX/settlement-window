/**
 * Recorded events for the CAC 40 options stream from Interactive Brokers
 * (TWS API through IB Gateway).
 *
 * IBKR sends level-1 market data as ticks: one callback per changed field
 * (bid, ask, last, sizes, ...), aggregated by IBKR into snapshots about every
 * 250 ms for these products. No exchange timestamps come with quotes, so
 * `recv` (local clock, ms) is the only time on a tick. Every event is written
 * as received (gzipped JSONL) so a session replays bit for bit.
 */

/** One contract we may subscribe to, from reqContractDetails. */
export interface IbContractSpec {
  conId: number;
  secType: 'IND' | 'OPT' | 'FUT';
  symbol: string;
  localSymbol: string;
  tradingClass: string;
  exchange: string;
  currency: string;
  /** Euros per index point for options and futures (10 for standard CAC 40 contracts). */
  multiplier: number;
  /** Last trading day, YYYYMMDD (options and futures). */
  expiry?: string;
  strike?: number;
  right?: 'C' | 'P';
  minTick: number;
  /** IBKR's last trade time for the contract, as given (e.g. "16:00:00"), with its time zone. */
  lastTradeTime?: string;
  timeZoneId?: string;
}

/** One row of reqSecDefOptParams: the expiries and strikes of one option class on one exchange. */
export interface IbOptionClass {
  exchange: string;
  underlyingConId: number;
  tradingClass: string;
  multiplier: string;
  expirations: string[];
  strikes: number[];
}

export type IbkrEvent =
  /** Connection to IB Gateway up or down. */
  | { type: 'feedStatus'; recv: number; feed: 'ibkr'; connected: boolean }
  /** An error or notice from IBKR (code 2104 = data farm OK, 354 = not subscribed, 10167 = delayed data, ...). */
  | { type: 'ibError'; recv: number; reqId: number; code: number; message: string }
  /** The option classes listed for the CAC 40 (all expiries and strikes), refreshed with each discovery. */
  | { type: 'optionParams'; recv: number; classes: IbOptionClass[] }
  /** Contract definitions: the index, the front future and the options of the tracked expiry. */
  | { type: 'contracts'; recv: number; specs: IbContractSpec[] }
  /** What is subscribed from now on: the option expiry (YYYYMMDD) and every subscribed contract id. */
  | { type: 'tracking'; recv: number; expiry: string | null; conIds: number[] }
  /** Market data type IBKR serves for a subscription: 1 live, 2 frozen, 3 delayed, 4 delayed-frozen. */
  | { type: 'mdType'; recv: number; conId: number; mdt: number }
  /** A price or size tick. `f` is the IBKR tick name (BID, ASK, LAST, BID_SIZE, DELAYED_BID, ...). */
  | { type: 'tick'; recv: number; conId: number; f: string; v: number }
  /** A string tick, e.g. LAST_TIMESTAMP (exchange time of the last trade, seconds). */
  | { type: 'tickStr'; recv: number; conId: number; f: string; v: string }
  /** IBKR's own option model output for a quote side (IV, delta, price, underlying). */
  | {
      type: 'optComp';
      recv: number;
      conId: number;
      f: string;
      iv?: number;
      delta?: number;
      optPrice?: number;
      undPrice?: number;
    }
  /** Latest value of every field per contract, written at the start of each day's file. */
  | { type: 'snapshot'; recv: number; conId: number; fields: Record<string, number> }
  /** IBKR server time (whole seconds) against our clock, to bound the local clock error. */
  | { type: 'clock'; recv: number; serverSec: number };

export type IbkrEventType = IbkrEvent['type'];

/** Event types a replay consumes; anything else (e.g. `audit`) is ignored. */
export const IBKR_INPUT_TYPES: ReadonlySet<string> = new Set<IbkrEventType>([
  'feedStatus',
  'ibError',
  'optionParams',
  'contracts',
  'tracking',
  'mdType',
  'tick',
  'tickStr',
  'optComp',
  'snapshot',
  'clock',
]);
