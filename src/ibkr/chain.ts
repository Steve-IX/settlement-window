import { cac40Expiry, parisFields } from '../euronext/calendar.js';
import type { IbContractSpec, IbOptionClass } from './types.js';

/**
 * Choosing what to record from the CAC 40 option chain IBKR lists. Pure
 * functions, so the live recorder and the tests share one definition.
 */

/** 'YYYYMMDD' -> 'YYYY-MM-DD'. */
export function isoDate(yyyymmdd: string): string {
  if (!/^\d{8}$/.test(yyyymmdd)) throw new Error(`expected YYYYMMDD, got ${yyyymmdd}`);
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
}

/** Expiry instant of a CAC 40 option or future expiring on a date: 16:00 Paris. */
export function expiryMs(yyyymmdd: string): number {
  return cac40Expiry(isoDate(yyyymmdd));
}

/**
 * The next option expiry still to come at `nowMs`, across every class listed
 * on `exchange` (dailies, weeklies, monthlies share expiry dates; the earliest
 * is the one being averaged next). Null if nothing is listed.
 */
export function nextExpiry(classes: IbOptionClass[], nowMs: number, exchange = 'MONEP'): string | null {
  let best: string | null = null;
  for (const c of classes) {
    if (c.exchange !== exchange) continue;
    for (const e of c.expirations) {
      if (!/^\d{8}$/.test(e) || expiryMs(e) <= nowMs) continue;
      if (best === null || e < best) best = e;
    }
  }
  return best;
}

/** Contract details (the IBKR API's ContractDetails, reduced to what we use) -> a recorded spec. */
export interface DetailsLike {
  contract: {
    conId?: number;
    secType?: string;
    symbol?: string;
    localSymbol?: string;
    tradingClass?: string;
    exchange?: string;
    currency?: string;
    multiplier?: number | string;
    lastTradeDateOrContractMonth?: string;
    strike?: number;
    right?: string;
  };
  minTick?: number;
  lastTradeTime?: string;
  timeZoneId?: string;
}

export function toSpec(d: DetailsLike): IbContractSpec | null {
  const c = d.contract;
  if (c.conId === undefined || (c.secType !== 'IND' && c.secType !== 'OPT' && c.secType !== 'FUT')) return null;
  const spec: IbContractSpec = {
    conId: c.conId,
    secType: c.secType,
    symbol: c.symbol ?? '',
    localSymbol: c.localSymbol ?? '',
    tradingClass: c.tradingClass ?? '',
    exchange: c.exchange ?? '',
    currency: c.currency ?? '',
    multiplier: Number(c.multiplier ?? 1) || 1,
    minTick: d.minTick ?? 0,
  };
  const exp = c.lastTradeDateOrContractMonth?.slice(0, 8);
  if (exp && /^\d{8}$/.test(exp)) spec.expiry = exp;
  if (c.secType === 'OPT') {
    if (c.strike !== undefined) spec.strike = c.strike;
    const r = String(c.right ?? '').toUpperCase();
    if (r === 'C' || r === 'CALL') spec.right = 'C';
    if (r === 'P' || r === 'PUT') spec.right = 'P';
  }
  if (d.lastTradeTime) spec.lastTradeTime = d.lastTradeTime;
  if (d.timeZoneId) spec.timeZoneId = d.timeZoneId;
  return spec;
}

/**
 * The options of one expiry to subscribe to, within a market-data line budget.
 * All of them if they fit; otherwise the strikes nearest `center` (calls and
 * puts of a strike always together). Sorted by strike, calls first.
 */
export function selectOptions(specs: IbContractSpec[], expiry: string, maxLines: number, center?: number): IbContractSpec[] {
  const opts = specs.filter((s) => s.secType === 'OPT' && s.expiry === expiry && s.strike !== undefined && s.right !== undefined);
  const byStrike = new Map<number, IbContractSpec[]>();
  for (const s of opts) {
    const k = s.strike as number;
    const list = byStrike.get(k) ?? [];
    list.push(s);
    byStrike.set(k, list);
  }
  let strikes = [...byStrike.keys()].sort((a, b) => a - b);
  if (opts.length > maxLines) {
    const mid = center ?? strikes[Math.floor(strikes.length / 2)] ?? 0;
    const ranked = [...strikes].sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
    const keep: number[] = [];
    let lines = 0;
    for (const k of ranked) {
      const n = byStrike.get(k)?.length ?? 0;
      if (lines + n > maxLines) break;
      keep.push(k);
      lines += n;
    }
    strikes = keep.sort((a, b) => a - b);
  }
  const out: IbContractSpec[] = [];
  for (const k of strikes) {
    const list = (byStrike.get(k) ?? []).sort((a, b) => (a.right === b.right ? a.conId - b.conId : a.right === 'C' ? -1 : 1));
    out.push(...list);
  }
  return out;
}

/** The front-month future still trading at `nowMs` (nearest expiry not yet passed). */
export function frontFuture(specs: IbContractSpec[], nowMs: number): IbContractSpec | null {
  let best: IbContractSpec | null = null;
  for (const s of specs) {
    if (s.secType !== 'FUT' || !s.expiry || expiryMs(s.expiry) <= nowMs) continue;
    if (best === null || (best.expiry as string) > s.expiry) best = s;
  }
  return best;
}

/**
 * The futures to record at `nowMs`: the front one, and on the day it expires
 * (Paris date) the next one as well. On its own expiry day the front future
 * converges to the settlement average, so the window engine prices off the
 * next one (WindowEngine.pickFuture) and the chain study's futures history
 * does the same; with the front alone the engine would fall back to the
 * index for the whole monthly expiry day. One extra line, one day a month.
 */
export function trackedFutures(specs: IbContractSpec[], nowMs: number): IbContractSpec[] {
  const front = frontFuture(specs, nowMs);
  if (!front) return [];
  if (front.expiry !== parisFields(nowMs).date.replace(/-/g, '')) return [front];
  const next = frontFuture(
    specs.filter((s) => s.expiry !== front.expiry),
    nowMs,
  );
  return next ? [front, next] : [front];
}
