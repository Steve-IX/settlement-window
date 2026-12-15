import type { BookLevel, DeribitEvent, MarkRow, RankRow } from './types.js';

/**
 * Deribit's public subscription payloads (API v2) turned into recorded
 * events. The live feed and the Tardis.dev importer both use these, so a
 * replay sees the same events whichever way a day was captured.
 *
 * Older payloads (2019-2022, as Tardis.dev recorded them) lack some fields:
 * book snapshots carry no `type`, mark rows and expiry estimates no
 * `timestamp`, trades sometimes no `mark_price`. Missing exchange timestamps
 * fall back to the receive time.
 */

export interface RawBook {
  instrument_name: string;
  type?: 'snapshot' | 'change';
  change_id: number;
  prev_change_id?: number;
  timestamp: number;
  bids: BookLevel[];
  asks: BookLevel[];
}

export interface RawTrade {
  instrument_name: string;
  timestamp: number;
  trade_id: string | number;
  trade_seq: number;
  price: number;
  amount: number;
  direction: 'buy' | 'sell';
  index_price?: number;
  mark_price?: number;
  iv?: number;
  liquidation?: string;
  block_trade_id?: string;
  combo_id?: string;
}

export interface RawTicker {
  instrument_name: string;
  timestamp: number;
  best_bid_price?: number | null;
  best_bid_amount?: number;
  best_ask_price?: number | null;
  best_ask_amount?: number;
  mark_price: number;
  index_price: number;
  last_price?: number | null;
  funding_8h?: number;
}

export interface RawIndex {
  index_name: string;
  price: number;
  timestamp: number;
}

export interface RawEstimate {
  timestamp?: number;
  price: number;
  seconds: number;
  is_estimated: boolean;
  left_ticks?: number;
  total_ticks?: number;
}

export interface RawMark {
  instrument_name: string;
  mark_price: number;
  iv: number;
  timestamp?: number;
}

export interface RawRanking {
  identifier: string;
  price: number | null;
  weight: number;
  enabled: boolean;
  timestamp: number;
}

/** A book message replaces the book when it says so, or (older payloads) when it has no predecessor. */
export function isBookSnapshot(d: RawBook): boolean {
  return d.type === 'snapshot' || d.prev_change_id === undefined;
}

export function bookEvent(d: RawBook, recv: number): DeribitEvent {
  const snapshot = isBookSnapshot(d);
  return {
    type: 'book',
    recv,
    instrument: d.instrument_name,
    ts: d.timestamp,
    changeId: d.change_id,
    ...(d.prev_change_id !== undefined && !snapshot ? { prevChangeId: d.prev_change_id } : {}),
    snapshot,
    bids: d.bids,
    asks: d.asks,
  };
}

export function indexEvent(d: RawIndex, recv: number): DeribitEvent {
  return { type: 'index', recv, index: d.index_name, ts: d.timestamp, price: d.price };
}

export function rankingEvent(rows: RawRanking[], recv: number, index: string): DeribitEvent {
  const out: RankRow[] = rows.map((r) => [r.identifier, r.price, r.weight, r.enabled ? 1 : 0, r.timestamp]);
  const ts = rows.reduce((a, r) => (r.enabled && r.timestamp > a ? r.timestamp : a), 0) || recv;
  return { type: 'ranking', recv, index, ts, rows: out };
}

export function expiryEstEvent(d: RawEstimate, recv: number, index: string): DeribitEvent {
  return {
    type: 'expiryEst',
    recv,
    index,
    ts: d.timestamp ?? Math.floor(recv),
    price: d.price,
    seconds: d.seconds,
    estimated: d.is_estimated,
    ...(d.left_ticks !== undefined ? { leftTicks: d.left_ticks } : {}),
    ...(d.total_ticks !== undefined ? { totalTicks: d.total_ticks } : {}),
  };
}

export function dvolEvent(d: { timestamp: number; volatility: number }, recv: number, index: string): DeribitEvent {
  return { type: 'dvol', recv, index, ts: d.timestamp, value: d.volatility };
}

/** Mark prices of the given rows (already filtered by the caller); undefined when there are none. */
export function marksEvent(rows: RawMark[], recv: number, index: string, full: boolean): DeribitEvent | undefined {
  if (rows.length === 0) return undefined;
  const marks: MarkRow[] = rows.map((r) => [r.instrument_name, r.mark_price, r.iv]);
  return { type: 'marks', recv, index, ts: rows[0]!.timestamp ?? Math.floor(recv), full, marks };
}

export function tradeEvent(t: RawTrade, recv: number): DeribitEvent {
  return {
    type: 'trade',
    recv,
    instrument: t.instrument_name,
    ts: t.timestamp,
    tradeId: String(t.trade_id),
    seq: t.trade_seq,
    price: t.price,
    amount: t.amount,
    direction: t.direction,
    ...(t.index_price !== undefined ? { indexPrice: t.index_price } : {}),
    ...(t.mark_price !== undefined ? { markPrice: t.mark_price } : {}),
    ...(t.iv !== undefined ? { iv: t.iv } : {}),
    ...(t.liquidation !== undefined ? { liquidation: t.liquidation } : {}),
    ...(t.block_trade_id !== undefined ? { blockTradeId: t.block_trade_id } : {}),
    ...(t.combo_id !== undefined ? { comboId: t.combo_id } : {}),
  };
}

export function perpEvent(d: RawTicker, recv: number): DeribitEvent {
  return {
    type: 'perp',
    recv,
    instrument: d.instrument_name,
    ts: d.timestamp,
    bid: d.best_bid_price ?? null,
    bidSize: d.best_bid_amount ?? 0,
    ask: d.best_ask_price ?? null,
    askSize: d.best_ask_amount ?? 0,
    mark: d.mark_price,
    index: d.index_price,
    last: d.last_price ?? null,
    ...(d.funding_8h !== undefined ? { funding8h: d.funding_8h } : {}),
  };
}

export function instrumentStateEvent(d: { instrument_name: string; state: string; timestamp: number }, recv: number): DeribitEvent {
  return { type: 'instrumentState', recv, instrument: d.instrument_name, ts: d.timestamp, state: d.state };
}
