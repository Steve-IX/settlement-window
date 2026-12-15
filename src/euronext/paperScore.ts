import type { PaperRecord } from '../ibkr/paperExecutor.js';

/**
 * What the paper account did on one day and market, from the executor's
 * records (data/ibkr-paper/<date>/<stream>.jsonl): orders, fills at what
 * price and how fast, IBKR's commissions, and P&L at the settlement value.
 */
export interface PaperFill {
  orderId: number;
  localSymbol: string;
  right: 'C' | 'P';
  strike: number;
  reason: string;
  limit: number;
  price: number;
  /** IBKR's commission when it reported one in EUR; otherwise undefined (estimate used). */
  commissionEur: number | undefined;
  /** Commission reported in another currency (the account's base), shown as is. */
  commissionOther?: { amount: number; currency: string };
  /** Decision written by the engine -> order sent, and order sent -> fill seen (ms). */
  decisionToOrderMs: number;
  orderToFillMs: number | undefined;
}

export interface PaperDay {
  date: string;
  stream: string;
  orders: number;
  dryOrders: number;
  fills: PaperFill[];
  cancelled: number;
  rejects: Array<{ code: number; message: string }>;
  skips: Map<string, number>;
}

export function paperDays(records: PaperRecord[]): PaperDay[] {
  const days = new Map<string, PaperDay>();
  const orders = new Map<string, Extract<PaperRecord, { kind: 'order' }>>();
  const fills = new Map<string, PaperFill>();
  const day = (date: string, stream: string): PaperDay => {
    const key = `${date} ${stream}`;
    let d = days.get(key);
    if (!d) {
      d = { date, stream, orders: 0, dryOrders: 0, fills: [], cancelled: 0, rejects: [], skips: new Map() };
      days.set(key, d);
    }
    return d;
  };
  const key = (r: { date: string; stream: string; orderId: number }) => `${r.date} ${r.stream} ${r.orderId}`;
  for (const r of records) {
    if (r.kind === 'session') continue;
    if (r.kind === 'cancel' && r.stream === 'session') continue;
    const d = day(r.date, r.stream);
    switch (r.kind) {
      case 'order':
        if (r.dry) d.dryOrders++;
        else d.orders++;
        orders.set(key(r), r);
        break;
      case 'skip':
        d.skips.set(r.why, (d.skips.get(r.why) ?? 0) + 1);
        break;
      case 'reject':
        d.rejects.push({ code: r.code, message: r.message });
        break;
      case 'status':
        if ((r.status === 'Cancelled' || r.status === 'ApiCancelled') && r.filled === 0) d.cancelled++;
        break;
      case 'fill': {
        const o = orders.get(key(r));
        if (!o || fills.has(key(r))) break;
        const f: PaperFill = {
          orderId: r.orderId,
          localSymbol: o.localSymbol,
          right: o.right,
          strike: o.strike,
          reason: o.reason,
          limit: o.limit,
          price: r.price,
          commissionEur: undefined,
          decisionToOrderMs: o.wall - o.decisionWall,
          orderToFillMs: r.wall - o.wall,
        };
        fills.set(key(r), f);
        d.fills.push(f);
        break;
      }
      case 'commission': {
        const f = fills.get(key(r));
        if (!f) break;
        if (r.currency === 'EUR') f.commissionEur = (f.commissionEur ?? 0) + r.commission;
        else f.commissionOther = { amount: (f.commissionOther?.amount ?? 0) + r.commission, currency: r.currency };
        break;
      }
      default:
        break;
    }
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date) || a.stream.localeCompare(b.stream));
}

/** A bought option held to the settlement value: payoff minus price, times the multiplier, minus the commission. */
export function paperFillPnlEur(f: PaperFill, edsp: number, multiplier: number, feeEstimateEur: number): number {
  const payoff = f.right === 'C' ? Math.max(edsp - f.strike, 0) : Math.max(f.strike - edsp, 0);
  return (payoff - f.price) * multiplier - (f.commissionEur ?? feeEstimateEur);
}
