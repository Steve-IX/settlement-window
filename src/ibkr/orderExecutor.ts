import type { Log } from '../shared/core/log.js';
import { parisFields, parisTime } from '../euronext/calendar.js';
import type { EngineRecord } from '../euronext/windowEngine.js';
import type { Timers } from './recorder.js';

/**
 * Sends the window engine's buy decisions to IBKR as orders. The recorders
 * decide in shadow mode and stay free of order code; an executor is a separate
 * process that reads their decision files and trades one account through one
 * IB Gateway session. WHICH account it may trade is a policy fixed by the
 * caller (paperExecutor.ts: a paper account only; liveExecutor.ts: the pinned
 * live account, armed by the owner), never something this class decides.
 *
 * What every executor does the same way:
 *   - nothing is sent until IBKR has said which accounts the session manages
 *     and the policy has accepted them; a refusal is final for the process and
 *     the account number is never logged;
 *   - buy only, a limit at the ask the engine decided on (never higher, never
 *     a market order), within caps of its own on top of the engine's; 1 lot
 *     unless the caller's policy allows more, and then never more than the
 *     engine saw on offer nor than fits every cap;
 *   - an unfilled order is cancelled after a few seconds; a stop file blocks
 *     new orders and cancels open ones;
 *   - an arbitrage pair goes whole or not at all: both legs at once, or (the
 *     careful way) the stale leg first and its hedge only once that has filled.
 */

/** The part of @stoqey/ib's IBApi an executor uses (a fake implements it in tests). */
export interface ExecutorApiLike {
  connect(clientId?: number): unknown;
  disconnect(): unknown;
  readonly isConnected: boolean;
  placeOrder(id: number, contract: object, order: object): unknown;
  cancelOrder(orderId: number): unknown;
  reqOpenOrders(): unknown;
  reqManagedAccts(): unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: string, listener: (...args: any[]) => void): unknown;
}

/** An account id with every digit masked ("DU1234567" -> "DU#######"): its type, never its number. */
export const maskAccount = (id: string): string => id.replace(/\d/g, '#');

/** Which gateway sessions and accounts an executor may trade. */
export interface ExecutorPolicy {
  /** 'paper', 'live' or 'rehearsal': in records, logs and the status line. */
  name: string;
  /** What the port check calls the allowed ports ("a paper-trading port"). */
  portKind: string;
  ports: ReadonlySet<number>;
  /**
   * The account to trade among those the session manages, or why the session
   * is refused. The reason must not contain an account number (use maskAccount).
   */
  account(accounts: string[]): { ok: true; account: string } | { ok: false; why: string };
  /** What a refused session is called in skip records ("the session is not a paper account"). */
  refusedWhy: string;
  /** Prefix of every order's orderRef: orders left open by an earlier run are known by it. */
  orderRef: string;
}

export interface MarketLimits {
  exchange: string;
  /** EUR per point: CAC 40 10, AEX 100. Must match the contracts' own multiplier. */
  multiplier: number;
  feePerLotEur: number;
  maxAskPts: number;
  maxOrdersPerDay: number;
  maxPremiumEurPerDay: number;
}

export interface ExecutorConfig {
  port: number;
  clientId: number;
  /** Per shadow stream (ibkr-cac40, ibkr-aex, ...-strong). A stream not listed is never traded. */
  markets: Record<string, MarketLimits>;
  maxPremiumEurPerDayTotal: number;
  maxOpenOrders: number;
  /** A decision older than this (its wall-clock write time) is skipped: the quote it saw is gone. */
  maxDecisionAgeMs: number;
  /** Cancel an order not filled within this. */
  orderTtlMs: number;
  /** No order before this Paris time of day (minutes) on an expiry day ... */
  firstOrderParisMin: number;
  /** ... nor within this many seconds of the 16:00 Paris expiry. */
  lastOrderSecBeforeExpiry: number;
  /** How long to wait for the second leg of an arbitrage pair. */
  pairWaitMs: number;
  /** Write the orders it would send without connecting or sending anything. */
  dry: boolean;
  /**
   * Time in force. 'IOC' (immediate or cancel): the order trades at once
   * against what is on offer at its limit or is cancelled by the exchange, so
   * it never rests in the book where only a worse market would fill it.
   */
  tif?: 'DAY' | 'IOC';
  /**
   * Arbitrage pairs. 'together' sends both legs at once. 'staleFirst' sends
   * the leg furthest under its model value (the stale quote, the one that may
   * be gone) and its hedge only once that leg has filled: if the stale quote
   * is not there, nothing is bought at all.
   */
  pairLegs?: 'together' | 'staleFirst';
  /**
   * A lone arbitrage leg (the engine holds the other from an earlier buy) is
   * only sent if this executor's own order for the other leg filled today.
   */
  requireHeldPairLeg?: boolean;
}

/** Everything an executor does, one record each (<dir>/<date>/<stream>.jsonl). */
export type ExecRecord =
  | {
      kind: 'order';
      wall: number;
      date: string;
      stream: string;
      orderId: number;
      conId: number;
      localSymbol: string;
      right: 'C' | 'P';
      strike: number;
      limit: number;
      /** For all the contracts ordered, with fees. */
      premiumEur: number;
      /** Contracts ordered (absent: 1). */
      lots?: number;
      reason: string;
      decisionT: number;
      decisionWall: number;
      dry: boolean;
    }
  | { kind: 'skip'; wall: number; date: string; stream: string; conId: number; localSymbol: string; ask: number; decisionT: number; why: string }
  | { kind: 'status'; wall: number; date: string; stream: string; orderId: number; status: string; filled: number; remaining: number; avgFillPrice: number }
  | { kind: 'fill'; wall: number; date: string; stream: string; orderId: number; execId: string; price: number; shares: number; time: string }
  | { kind: 'commission'; wall: number; date: string; stream: string; orderId: number; execId: string; commission: number; currency: string }
  | { kind: 'cancel'; wall: number; date: string; stream: string; orderId: number; why: string }
  | { kind: 'reject'; wall: number; date: string; stream: string; orderId: number; code: number; message: string }
  | { kind: 'session'; wall: number; date: string; stream: 'session'; event: string; detail?: string }
  /** Live only: a day's fills settled at the EDSP (liveExecutor.ts). */
  | { kind: 'settle'; wall: number; date: string; stream: string; edsp: number; fills: number; premiumEur: number; payoffEur: number; commissionEur: number; pnlEur: number };

export type Trade = Extract<EngineRecord, { kind: 'trade' }> & { wall?: number };

interface LiveOrder {
  orderId: number;
  stream: string;
  date: string;
  conId: number;
  localSymbol: string;
  premiumEur: number;
  /** Contracts ordered. */
  lots: number;
  sentAt: number;
  status: string;
  /** Contracts bought so far as orderStatus reports them, and as executions add up. */
  filled: number;
  execShares: number;
  done: boolean;
  ttl?: unknown;
  stopCancelled?: boolean;
  /** staleFirst: the pair's other leg, counted against the caps already, sent when this one fills. */
  hedge?: Hedge | undefined;
}

/** A pair's second leg while it waits: `premiumEur` is what it holds back for its `lots` contracts. */
interface Hedge {
  leg: Trade;
  premiumEur: number;
  lots: number;
}

interface DayBook {
  date: string;
  orders: Map<string, number>;
  premium: Map<string, number>;
  conIds: Set<string>;
  /** `${stream}:${conId}` of options this executor's orders bought today. */
  filled: Set<string>;
}

/** Order error codes that are notices, not failures (202 = cancelled, confirmed by orderStatus too). */
const ORDER_NOTICES = new Set([202, 399, 2109, 2137, 10147, 10148, 10149, 10197]);
const CANCEL_CONFIRM_MS = 30_000;
const CONNECTION_NOTICES = new Set([2104, 2106, 2107, 2108, 2119, 2158, 10167, 10197]);
const DEAD = ['Cancelled', 'ApiCancelled', 'Inactive'];

const realTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
};

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The two legs of an arbitrage pair in sending order: the leg furthest under
 * its model value first (the stale quote; by quote age when the engine gave no
 * values), then its hedge.
 */
export function staleFirst(a: Trade, b: Trade): [Trade, Trade] {
  const valued = [a, b].every((l) => l.value !== undefined && Number.isFinite(l.value));
  const gift = (l: Trade): number => (valued ? l.value! - l.ask : l.quoteAgeSec);
  return gift(a) >= gift(b) ? [a, b] : [b, a];
}

export class OrderExecutor {
  private connected = false;
  private nextOrderId: number | undefined;
  private account: string | undefined;
  private refused = false;
  private readOnly = false;
  private stopped = false;
  private backoffMs = 10_000;
  private reconnectTimer: unknown;
  private readonly orders = new Map<number, LiveOrder>();
  private readonly execToOrder = new Map<string, number>();
  private readonly pairs = new Map<string, { stream: string; legs: Trade[]; timer: unknown }>();
  private book: DayBook = { date: '', orders: new Map(), premium: new Map(), conIds: new Set(), filled: new Set() };
  private dryIds = 1;
  readonly stats = { decisions: 0, orders: 0, skips: 0, fills: 0, rejects: 0 };

  constructor(
    protected readonly policy: ExecutorPolicy,
    private readonly api: ExecutorApiLike | undefined,
    private readonly write: (rec: ExecRecord) => void,
    protected readonly now: () => number,
    protected readonly log: Log,
    protected readonly cfg: ExecutorConfig,
    /** True while the stop file exists: no new orders, open ones cancelled. */
    private readonly stopRequested: () => boolean = () => false,
    private readonly timers: Timers = realTimers,
  ) {
    if (!policy.ports.has(cfg.port)) throw new Error(`port ${cfg.port} is not ${policy.portKind} (${[...policy.ports].join(', ')}): refusing`);
    if (!cfg.dry && !api) throw new Error('an IB API connection is needed unless dry');
    if (!api || cfg.dry) return;
    api.on('nextValidId', (id: number) => this.onNextValidId(Number(id)));
    api.on('managedAccounts', (list: string) => this.onAccounts(String(list ?? '')));
    api.on('disconnected', () => this.onDisconnected());
    api.on('connectionClosed', () => this.onDisconnected());
    api.on('error', (...args: unknown[]) => this.onError(args));
    api.on('orderStatus', (orderId: number, status: string, filled: number, remaining: number, avgFillPrice: number) =>
      this.onOrderStatus(Number(orderId), String(status), Number(filled ?? 0), Number(remaining ?? 0), Number(avgFillPrice ?? 0)),
    );
    api.on('openOrder', (orderId: number, _contract: unknown, order: { orderRef?: string } | undefined, state: { status?: string } | undefined) =>
      this.onOpenOrder(Number(orderId), order?.orderRef, state?.status),
    );
    api.on('execDetails', (_reqId: number, _contract: unknown, ex: { orderId?: number; execId?: string; price?: number; shares?: number; time?: string }) => this.onExec(ex));
    api.on('commissionReport', (cr: { execId?: string; commission?: number; currency?: string }) => this.onCommission(cr));
  }

  // ------------------------------------------------------------ lifecycle

  start(): void {
    this.stopped = false;
    if (this.cfg.dry || !this.api) {
      this.session('dry run: orders are written down, nothing is sent');
      return;
    }
    this.connect();
  }

  /** Cancel what is still open (best effort) and disconnect. */
  stop(): void {
    this.stopped = true;
    if (this.reconnectTimer !== undefined) this.timers.clearTimeout(this.reconnectTimer);
    for (const p of this.pairs.values()) this.timers.clearTimeout(p.timer);
    this.pairs.clear();
    for (const o of this.orders.values()) if (!o.done) this.cancel(o, 'executor stopping');
    if (this.api?.isConnected) this.api.disconnect();
  }

  /** Call every second or so: while the stop file exists, open orders are cancelled. */
  tick(): void {
    if (!this.stopRequested()) return;
    for (const o of this.orders.values()) {
      if (o.done || o.stopCancelled) continue;
      o.stopCancelled = true;
      this.cancel(o, 'stop file present');
    }
  }

  /** Account accepted, order ids known and the socket up: orders may go. */
  get ready(): boolean {
    return this.cfg.dry || (this.connected && !this.refused && this.account !== undefined && this.nextOrderId !== undefined);
  }

  get isRefused(): boolean {
    return this.refused;
  }

  /**
   * Today's earlier records (after a restart): the day's orders, premium and
   * options count against the caps again, so a restart never resets them.
   */
  restore(records: ExecRecord[]): void {
    const today = this.today();
    this.rollDay(today);
    const seen = new Map<number, { stream: string; eur: number; lots: number; statusFilled: number; execShares: number; dead: boolean }>();
    const conIdOf = new Map<number, string>();
    for (const r of records) {
      if (r.date !== today) continue;
      if (r.kind === 'order') {
        this.book.orders.set(r.stream, (this.book.orders.get(r.stream) ?? 0) + 1);
        this.book.conIds.add(`${r.stream}:${r.conId}`);
        seen.set(r.orderId, { stream: r.stream, eur: r.premiumEur, lots: r.lots ?? 1, statusFilled: 0, execShares: 0, dead: false });
        conIdOf.set(r.orderId, `${r.stream}:${r.conId}`);
        continue;
      }
      const o = 'orderId' in r ? seen.get(r.orderId) : undefined;
      if (r.kind === 'status' && o) {
        o.statusFilled = Math.max(o.statusFilled, r.filled);
        if (DEAD.includes(r.status)) o.dead = true;
      } else if (r.kind === 'reject' && o) {
        o.dead = true;
      } else if (r.kind === 'fill') {
        if (o && r.shares > 0) o.execShares += r.shares;
        const key = conIdOf.get(r.orderId);
        if (key) this.book.filled.add(key);
      }
    }
    for (const o of seen.values()) {
      // An order that ended keeps only the premium of the contracts it bought; one that may still fill keeps all of it.
      const held = o.dead ? (o.eur * Math.min(o.lots, Math.max(o.statusFilled, o.execShares))) / o.lots : o.eur;
      if (held > 0) this.book.premium.set(o.stream, (this.book.premium.get(o.stream) ?? 0) + held);
    }
  }

  // ------------------------------------------------------------ decisions

  /** One record from a shadow stream (with the wall-clock time the recorder wrote it). */
  onDecision(stream: string, rec: EngineRecord & { wall?: number }): void {
    if (rec.kind !== 'trade') return;
    this.stats.decisions++;
    if (rec.reason !== 'arbitrage') {
      this.consider(stream, [rec]);
      return;
    }
    // The engine writes both legs of a pair at the same step: collect them, then decide once.
    const key = `${stream}:${rec.t}`;
    const p = this.pairs.get(key);
    if (p) p.legs.push(rec);
    else {
      const timer = this.timers.setTimeout(() => {
        const group = this.pairs.get(key);
        this.pairs.delete(key);
        if (group) this.consider(group.stream, group.legs);
      }, this.cfg.pairWaitMs);
      this.pairs.set(key, { stream, legs: [rec], timer });
    }
  }

  /** A check of the subclass's own (live: armed, loss limits) on legs that passed every other. `costEur` is for `lots` contracts of each leg. */
  protected extraBlocker(_stream: string, _legs: Trade[], _costEur: number, _lots: number): string | undefined {
    return undefined;
  }

  /** The most contracts one order may buy: the subclass's policy (live: the arming file). */
  protected maxLots(_stream: string, _legs: Trade[]): number {
    return 1;
  }

  /** As many contracts as the policy allows and the engine saw on offer on every leg; never under 1. */
  private lotsWanted(stream: string, legs: Trade[]): number {
    const n = Math.min(Math.floor(this.maxLots(stream, legs)), ...legs.map((l) => Math.floor(l.askSize)));
    return Number.isFinite(n) && n >= 1 ? n : 1;
  }

  private consider(stream: string, legs: Trade[]): void {
    // Fewer contracts if only fewer fit the caps; the reason given for a skip is the one that stops a single contract.
    let lots = this.lotsWanted(stream, legs);
    let why = this.blocker(stream, legs, lots);
    while (why && lots > 1) why = this.blocker(stream, legs, --lots);
    if (why) {
      this.skip(stream, legs, why);
      return;
    }
    if (legs.length === 2 && this.cfg.pairLegs === 'staleFirst') {
      const [first, hedge] = staleFirst(legs[0]!, legs[1]!);
      const o = this.send(stream, first, lots);
      // The hedge counts against the caps from now on, so nothing else takes its room meanwhile.
      const premiumEur = this.premiumEur(this.cfg.markets[stream]!, hedge.ask, lots);
      this.reserve(stream, hedge, premiumEur);
      if (o) o.hedge = { leg: hedge, premiumEur, lots };
      else this.sendHedge(stream, { leg: hedge, premiumEur, lots }); // dry run: both are written down
      return;
    }
    for (const l of legs) this.send(stream, l, lots);
  }

  private skip(stream: string, legs: Trade[], why: string): void {
    for (const l of legs) {
      this.stats.skips++;
      this.write({ kind: 'skip', wall: this.now(), date: l.date, stream, conId: l.conId, localSymbol: l.localSymbol, ask: l.ask, decisionT: l.t, why });
    }
    this.log.info(`${cap(this.policy.name)}: decision skipped`, { stream, options: legs.map((l) => l.localSymbol).join(' + '), why });
  }

  /** Why these legs must not be ordered, or undefined when every check passes. */
  private blocker(stream: string, legs: Trade[], lots: number): string | undefined {
    const m = this.cfg.markets[stream];
    if (!m) return `market ${stream} is not set up for ${this.policy.name} trading`;
    if (this.refused) return `refused: ${this.policy.refusedWhy}`;
    if (this.stopRequested()) return 'stop file present';
    if (!this.ready) return `${this.policy.name} gateway not connected`;
    if (this.readOnly) return "the gateway's API is read-only";
    const now = this.now();
    const today = this.today();
    this.rollDay(today);
    for (const l of legs) {
      if (l.wall === undefined || now - l.wall > this.cfg.maxDecisionAgeMs) return `decision too old (${l.wall === undefined ? 'no time' : `${((now - l.wall) / 1000).toFixed(1)} s`})`;
      if (l.date !== today) return `decision for ${l.date}, today is ${today}`;
    }
    const f = parisFields(now);
    if (f.hour * 60 + f.minute < this.cfg.firstOrderParisMin) return 'before the order window';
    if (now > parisTime(today, 16, 0) - this.cfg.lastOrderSecBeforeExpiry * 1000) return 'too close to the 16:00 Paris expiry';
    if (legs.some((l) => !(l.ask > 0) || l.ask > m.maxAskPts)) return `ask outside 0..${m.maxAskPts} points`;
    if (legs.some((l) => this.book.conIds.has(`${stream}:${l.conId}`))) return 'already ordered today';
    if (this.cfg.requireHeldPairLeg && legs.length === 1 && legs[0]!.reason === 'arbitrage') {
      const other = legs[0]!.pairWith;
      if (other === undefined || !this.book.filled.has(`${stream}:${other}`)) return "the pair's other leg is not held";
    }
    if ((this.book.orders.get(stream) ?? 0) + legs.length > m.maxOrdersPerDay) return `daily order limit (${m.maxOrdersPerDay})`;
    if (this.openOrders() + legs.length > this.cfg.maxOpenOrders) return `open order limit (${this.cfg.maxOpenOrders})`;
    const cost = legs.reduce((a, l) => a + this.premiumEur(m, l.ask, lots), 0);
    if ((this.book.premium.get(stream) ?? 0) + cost > m.maxPremiumEurPerDay + 1e-9) return `daily premium limit EUR ${m.maxPremiumEurPerDay}`;
    const total = [...this.book.premium.values()].reduce((a, b) => a + b, 0);
    if (total + cost > this.cfg.maxPremiumEurPerDayTotal + 1e-9) return `total daily premium limit EUR ${this.cfg.maxPremiumEurPerDayTotal}`;
    return this.extraBlocker(stream, legs, cost, lots);
  }

  /** Count an order against the day's caps (before it is sent, or while it waits as a hedge). */
  private reserve(stream: string, l: Trade, premiumEur: number): void {
    this.book.orders.set(stream, (this.book.orders.get(stream) ?? 0) + 1);
    this.book.premium.set(stream, (this.book.premium.get(stream) ?? 0) + premiumEur);
    this.book.conIds.add(`${stream}:${l.conId}`);
  }

  /** Give back what a hedge that is never sent had reserved. */
  private release(stream: string, l: Trade, premiumEur: number): void {
    if (l.date !== this.book.date) return;
    this.book.orders.set(stream, Math.max(0, (this.book.orders.get(stream) ?? 0) - 1));
    this.book.premium.set(stream, (this.book.premium.get(stream) ?? 0) - premiumEur);
    this.book.conIds.delete(`${stream}:${l.conId}`);
  }

  /** Send one order for `lots` contracts. `reserved`: already counted against the caps (a hedge). Returns it unless dry. */
  private send(stream: string, l: Trade, lots: number, reserved = false): LiveOrder | undefined {
    const m = this.cfg.markets[stream]!;
    const orderId = this.cfg.dry ? this.dryIds++ : this.nextOrderId!++;
    const premiumEur = this.premiumEur(m, l.ask, lots);
    const o: LiveOrder = { orderId, stream, date: l.date, conId: l.conId, localSymbol: l.localSymbol, premiumEur, lots, sentAt: this.now(), status: 'Sent', filled: 0, execShares: 0, done: this.cfg.dry };
    if (!reserved) this.reserve(stream, l, premiumEur);
    this.stats.orders++;
    this.write({
      kind: 'order',
      wall: this.now(),
      date: l.date,
      stream,
      orderId,
      conId: l.conId,
      localSymbol: l.localSymbol,
      right: l.right,
      strike: l.strike,
      limit: l.ask,
      premiumEur,
      ...(lots !== 1 ? { lots } : {}),
      reason: l.reason,
      decisionT: l.t,
      decisionWall: l.wall!,
      dry: this.cfg.dry,
    });
    if (this.cfg.dry) {
      this.log.info(`${cap(this.policy.name)} (dry): would buy`, { option: l.localSymbol, limit: l.ask, lots });
      return undefined;
    }
    this.orders.set(orderId, o);
    // BUY at a limit equal to the ask the engine saw: never more, never a market order.
    this.api!.placeOrder(
      orderId,
      { conId: l.conId, exchange: m.exchange },
      { action: 'BUY', orderType: 'LMT', totalQuantity: lots, lmtPrice: l.ask, tif: this.cfg.tif ?? 'DAY', transmit: true, account: this.account, orderRef: `${this.policy.orderRef} ${stream}` },
    );
    this.log.info(`${cap(this.policy.name)} order sent`, { orderId, option: l.localSymbol, limit: l.ask, lots, reason: l.reason });
    o.ttl = this.timers.setTimeout(() => {
      o.ttl = undefined;
      if (!o.done) this.cancel(o, `not filled within ${this.cfg.orderTtlMs / 1000} s`);
    }, this.cfg.orderTtlMs);
    return o;
  }

  /**
   * The first leg bought `bought` contracts: its hedge goes now for as many
   * (never more), and what it held back for the rest is free again.
   */
  private hedgeFor(o: LiveOrder, bought: number): void {
    let h = o.hedge;
    if (!h) return;
    o.hedge = undefined;
    const lots = Math.min(h.lots, Math.floor(bought));
    if (lots < h.lots) {
      const freed = (h.premiumEur * (h.lots - lots)) / h.lots;
      if (h.leg.date === this.book.date) this.book.premium.set(o.stream, (this.book.premium.get(o.stream) ?? 0) - freed);
      h = { leg: h.leg, premiumEur: h.premiumEur - freed, lots };
    }
    this.sendHedge(o.stream, h);
  }

  /** A hedge whose first leg filled goes now, unless the executor may no longer send anything. */
  private sendHedge(stream: string, h: Hedge): void {
    const why = this.refused ? `refused: ${this.policy.refusedWhy}` : this.stopRequested() ? 'stop file present' : !this.ready ? `${this.policy.name} gateway not connected` : this.readOnly ? "the gateway's API is read-only" : undefined;
    if (why) {
      this.release(stream, h.leg, h.premiumEur);
      this.skip(stream, [h.leg], `hedge not sent: ${why}`);
      return;
    }
    this.send(stream, h.leg, h.lots, true);
  }

  private premiumEur(m: MarketLimits, ask: number, lots = 1): number {
    return lots * (ask * m.multiplier + m.feePerLotEur);
  }

  /** Contracts an order has bought, by whichever of its status and its executions says more. */
  private bought(o: LiveOrder): number {
    return Math.min(o.lots, Math.max(o.filled, o.execShares));
  }

  private openOrders(): number {
    let n = 0;
    for (const o of this.orders.values()) if (!o.done) n++;
    return n;
  }

  private cancel(o: LiveOrder, why: string): void {
    this.write({ kind: 'cancel', wall: this.now(), date: o.date, stream: o.stream, orderId: o.orderId, why });
    if (this.api?.isConnected && !this.cfg.dry) this.api.cancelOrder(o.orderId);
    // No confirmation within 30 s (e.g. the connection dropped): stop counting it as open, but keep
    // its premium held back, since it may have filled.
    this.timers.setTimeout(() => {
      if (o.done) return;
      o.done = true;
      const bought = this.bought(o);
      this.write({ kind: 'status', wall: this.now(), date: o.date, stream: o.stream, orderId: o.orderId, status: 'Unconfirmed', filled: bought, remaining: o.lots - bought, avgFillPrice: 0 });
      // Part of it is known to have been bought: that part is still hedged (at the price planned, or not at all).
      if (bought > 0) this.hedgeFor(o, bought);
      else this.dropHedge(o, 'first leg unconfirmed');
    }, CANCEL_CONFIRM_MS);
  }

  private finish(o: LiveOrder): void {
    if (o.done) return;
    o.done = true;
    if (o.ttl !== undefined) this.timers.clearTimeout(o.ttl);
    o.ttl = undefined;
    // What it did not buy: the premium held back for that is free again (the order still counts).
    const bought = this.bought(o);
    if (bought < o.lots && o.date === this.book.date) this.book.premium.set(o.stream, (this.book.premium.get(o.stream) ?? 0) - (o.premiumEur * (o.lots - bought)) / o.lots);
    if (bought > 0) {
      if (o.date === this.book.date) this.book.filled.add(`${o.stream}:${o.conId}`);
      this.hedgeFor(o, bought);
    } else this.dropHedge(o, 'first leg not filled');
  }

  /** The stale leg was not bought: its hedge is never sent. */
  private dropHedge(o: LiveOrder, why: string): void {
    const h = o.hedge;
    if (!h) return;
    o.hedge = undefined;
    this.release(o.stream, h.leg, h.premiumEur);
    this.skip(o.stream, [h.leg], `hedge not sent: ${why}`);
  }

  // ------------------------------------------------------------ IBKR events

  private connect(): void {
    if (this.stopped || this.refused) return;
    this.log.info(`Connecting to the ${this.policy.name.toUpperCase()} gateway`, { port: this.cfg.port, clientId: this.cfg.clientId });
    try {
      this.api!.connect(this.cfg.clientId);
    } catch (err) {
      this.log.warn('Connect failed', { error: String(err) });
      this.scheduleReconnect();
    }
  }

  private onNextValidId(id: number): void {
    this.nextOrderId = Math.max(id, this.nextOrderId ?? 0);
    if (!this.connected) {
      this.connected = true;
      this.backoffMs = 10_000;
      this.session('connected');
      if (this.account === undefined) this.api!.reqManagedAccts();
      // Orders of ours left open by an earlier run come back as openOrder: cancelled there.
      this.api!.reqOpenOrders();
    }
  }

  private onAccounts(list: string): void {
    const accounts = list
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
    const verdict = this.policy.account(accounts);
    if (verdict.ok) {
      if (this.account === undefined) this.session(`${this.policy.name} account verified`);
      this.account = verdict.account;
      return;
    }
    // Not the account this executor is for (or several, or none): never send anything on this session.
    this.refused = true;
    this.account = undefined;
    this.session('REFUSED', verdict.why);
    this.log.error(`${cap(this.policy.name)} executor REFUSES to trade: ${verdict.why}. Nothing was or will be sent.`);
    this.api!.disconnect();
  }

  private onDisconnected(): void {
    // Each connection proves afresh which account it is before anything is sent.
    this.account = undefined;
    this.nextOrderId = undefined;
    this.readOnly = false;
    if (this.connected) {
      this.connected = false;
      this.session('disconnected');
      if (!this.stopped) this.log.warn(`Lost the ${this.policy.name} gateway connection`);
    }
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.refused || this.reconnectTimer !== undefined) return;
    const wait = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, 60_000);
    this.reconnectTimer = this.timers.setTimeout(() => {
      this.reconnectTimer = undefined;
      if (!this.connected) this.connect();
    }, wait);
  }

  private onOrderStatus(orderId: number, status: string, filled: number, remaining: number, avgFillPrice: number): void {
    const o = this.orders.get(orderId);
    if (!o) return;
    if (o.status === status && o.filled === filled) return;
    o.status = status;
    o.filled = filled;
    this.write({ kind: 'status', wall: this.now(), date: o.date, stream: o.stream, orderId, status, filled, remaining, avgFillPrice });
    if (status === 'Filled') this.log.info(`${cap(this.policy.name)} fill`, { orderId, option: o.localSymbol, price: avgFillPrice });
    if (status === 'Filled' || DEAD.includes(status)) this.finish(o);
  }

  private onOpenOrder(orderId: number, orderRef: string | undefined, status: string | undefined): void {
    const o = this.orders.get(orderId);
    const ours = orderRef?.startsWith(this.policy.orderRef) ?? false;
    const working = status !== undefined && status !== 'Filled' && !DEAD.includes(status);
    if (!o && ours && working) {
      // Left over from an earlier run of this executor: no TTL watches it any more.
      this.write({ kind: 'cancel', wall: this.now(), date: this.today(), stream: 'session' as string, orderId, why: 'left open by an earlier run' });
      this.api!.cancelOrder(orderId);
    } else if (o && !o.done && working && this.now() - o.sentAt > this.cfg.orderTtlMs) {
      this.cancel(o, 'past its time limit (seen after a reconnect)');
    }
  }

  private onExec(ex: { orderId?: number; execId?: string; price?: number; shares?: number; time?: string }): void {
    const o = ex.orderId !== undefined ? this.orders.get(Number(ex.orderId)) : undefined;
    if (!o || !ex.execId) return;
    this.execToOrder.set(ex.execId, o.orderId);
    this.stats.fills++;
    this.write({ kind: 'fill', wall: this.now(), date: o.date, stream: o.stream, orderId: o.orderId, execId: ex.execId, price: Number(ex.price), shares: Number(ex.shares), time: String(ex.time ?? '') });
    if (!(Number(ex.shares) > 0)) return;
    o.execShares += Number(ex.shares);
    if (o.date === this.book.date) this.book.filled.add(`${o.stream}:${o.conId}`);
    // The execution can arrive before the "Filled" status: once every contract is bought the hedge
    // goes at the first of the two. A part fill waits for the order to end, so the hedge is sent once, for what was bought.
    if (o.execShares >= o.lots) this.hedgeFor(o, o.lots);
  }

  private onCommission(cr: { execId?: string; commission?: number; currency?: string }): void {
    const orderId = cr.execId ? this.execToOrder.get(cr.execId) : undefined;
    const o = orderId !== undefined ? this.orders.get(orderId) : undefined;
    if (!o) return;
    this.write({ kind: 'commission', wall: this.now(), date: o.date, stream: o.stream, orderId: o.orderId, execId: cr.execId!, commission: Number(cr.commission), currency: String(cr.currency ?? '') });
  }

  private onError(args: unknown[]): void {
    let reqId = -1;
    let code = 0;
    let message = '';
    if (args[0] instanceof Error) {
      message = args[0].message;
      code = Number(args[1] ?? 0);
      reqId = Number(args[2] ?? -1);
    } else if (typeof args[0] === 'number') {
      reqId = args[0];
      code = Number(args[1] ?? 0);
      message = String(args[2] ?? '');
    } else message = String(args[0]);
    const o = this.orders.get(reqId);
    if (o) {
      if (ORDER_NOTICES.has(code)) {
        this.log.info(`${cap(this.policy.name)} order notice`, { orderId: reqId, code, message: message.slice(0, 200) });
        return;
      }
      this.stats.rejects++;
      this.write({ kind: 'reject', wall: this.now(), date: o.date, stream: o.stream, orderId: reqId, code, message: message.slice(0, 300) });
      this.log.warn(`${cap(this.policy.name)} order rejected`, { orderId: reqId, option: o.localSymbol, code, message: message.slice(0, 200) });
      // A read-only gateway rejects every order: stop sending until the next connection.
      if (/read-only/i.test(message)) {
        this.readOnly = true;
        this.session('gateway API is read-only: no orders until it is reconnected with Read-Only API unticked');
      }
      this.finish(o);
      return;
    }
    if (CONNECTION_NOTICES.has(code)) return;
    if (code === 502 || code === 504) {
      // No socket to the gateway (not running, not logged in, wrong port).
      if (!this.connected) this.scheduleReconnect();
      return;
    }
    this.log.warn(`${cap(this.policy.name)} gateway message`, { reqId, code, message: message.slice(0, 200) });
  }

  // ------------------------------------------------------------ helpers

  protected today(): string {
    return parisFields(this.now()).date;
  }

  private rollDay(date: string): void {
    if (this.book.date === date) return;
    this.book = { date, orders: new Map(), premium: new Map(), conIds: new Set(), filled: new Set() };
  }

  /** Premium (EUR, with fees) of today's orders that filled or may still fill, all markets. */
  protected premiumToday(): number {
    this.rollDay(this.today());
    return [...this.book.premium.values()].reduce((a, b) => a + b, 0);
  }

  protected session(event: string, detail?: string): void {
    this.write({ kind: 'session', wall: this.now(), date: this.today(), stream: 'session', event, ...(detail ? { detail } : {}) });
  }

  /** Extra words for the status line (live: armed or not, the loss room left). */
  protected statusExtra(): string | undefined {
    return undefined;
  }

  statusLine(): string {
    this.rollDay(this.today());
    const state = this.cfg.dry ? 'DRY' : this.refused ? 'REFUSED' : this.ready ? (this.readOnly ? 'READ-ONLY' : 'connected') : 'DISCONNECTED';
    const per = Object.keys(this.cfg.markets)
      .map((s) => `${s.replace('ibkr-', '')} ${this.book.orders.get(s) ?? 0} orders EUR ${(this.book.premium.get(s) ?? 0).toFixed(0)}`)
      .join(', ');
    const extra = this.statusExtra();
    return [
      `${this.policy.name} ${state}`,
      `account ${this.account ? `${this.policy.name} (verified)` : '-'}`,
      ...(extra ? [extra] : []),
      `today ${per}`,
      `open ${this.openOrders()}`,
      `since start: ${this.stats.decisions} decisions, ${this.stats.orders} orders, ${this.stats.fills} fills, ${this.stats.rejects} rejects, ${this.stats.skips} skips`,
    ].join(' | ');
  }
}
