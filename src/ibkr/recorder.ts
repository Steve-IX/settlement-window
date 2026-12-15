import type { Log } from '../shared/core/log.js';
import { parisFields, parisTime } from '../euronext/calendar.js';
import { expiryMs, nextExpiry, selectOptions, toSpec, trackedFutures, type DetailsLike } from './chain.js';
import { tickName } from './ticks.js';
import type { IbContractSpec, IbOptionClass, IbkrEvent } from './types.js';

/**
 * Records the CAC 40 index, its front future (plus the next one on the
 * front's own expiry day) and the options of the next expiry from IB
 * Gateway. Market data only: it never places, modifies or cancels an order
 * (run the gateway with "Read-Only API" on as well).
 *
 * Lifecycle: connect -> discover the chain -> subscribe -> record ticks.
 * After each expiry (16:00 Paris) it moves to the next one. On a dropped
 * connection it reconnects with backoff and subscribes again; IBKR error
 * 1101 (connectivity restored, data lost) also triggers a fresh subscription.
 */

/** The part of @stoqey/ib's IBApi the recorder uses (a fake implements it in tests). */
export interface IbApiLike {
  connect(clientId?: number): unknown;
  disconnect(): unknown;
  readonly isConnected: boolean;
  reqMarketDataType(marketDataType: number): unknown;
  reqContractDetails(reqId: number, contract: object): unknown;
  reqSecDefOptParams(reqId: number, underlyingSymbol: string, futFopExchange: string, underlyingSecType: string, underlyingConId: number): unknown;
  reqMktData(reqId: number, contract: object, genericTickList: string, snapshot: boolean, regulatorySnapshot: boolean): unknown;
  cancelMktData(reqId: number): unknown;
  reqCurrentTime(): unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: string, listener: (...args: any[]) => void): unknown;
}

export interface IbkrRecorderConfig {
  clientId: number;
  /** 3 = live where subscribed, else IBKR's free delayed data (~15 min late); 1 = live only; 4 = delayed-frozen. */
  marketDataType: number;
  exchange: string;
  symbol: string;
  currency: string;
  /** Market-data lines for options (IBKR allows 100 in total by default; index and future use 2, 3 on a future's expiry day). */
  maxOptionLines: number;
  /** Move to the next expiry this long after 16:00 Paris. */
  rollDelayMs: number;
  /** Rediscover the chain at least this often (new listings, missed rolls). */
  refreshMs: number;
  requestTimeoutMs: number;
  /** Subscribe to the options too (false: index and future only, e.g. for a connection check). */
  options: boolean;
  /**
   * No periodic rediscovery this long before expiry: the subscriptions stay as
   * they are through the averaging window (CAC 40 15:40-16:00, AEX 15:30-16:00
   * Paris). The last recentring happens when the quiet period starts.
   */
  quietBeforeExpiryMs: number;
  /** Rediscover this many minutes after Paris midnight on each day (just after the 09:00 open), or null. */
  openRefreshParisMin: number | null;
  /** After a discovery made before any index value arrived, rediscover this much later around the index. */
  recentreAfterMs: number;
}

/**
 * The index level the option strikes are centred on: the last value, else (a fresh connection
 * while the market is closed, when IBKR sends only the close) the previous close. The 09:02
 * open refresh recentres on the day's first value either way.
 */
export function centreLevel(fields: Record<string, number> | undefined): number | undefined {
  for (const f of ['LAST', 'DELAYED_LAST', 'CLOSE', 'DELAYED_CLOSE']) {
    const v = fields?.[f];
    if (v !== undefined && v > 0) return v;
  }
  return undefined;
}

export const DEFAULT_IBKR_CONFIG: IbkrRecorderConfig = {
  clientId: 17,
  marketDataType: 3,
  exchange: 'MONEP',
  symbol: 'CAC40',
  currency: 'EUR',
  maxOptionLines: 90,
  rollDelayMs: 5 * 60_000,
  // Hourly: the daily class (P10) lists each day's contract on the day, and the
  // strikes stay centred on the index going into the 15:40-16:00 Paris window.
  refreshMs: 60 * 60_000,
  requestTimeoutMs: 30_000,
  options: true,
  // 15:25 Paris: the last recentring comes before the 15:30 US open and both windows.
  quietBeforeExpiryMs: 35 * 60_000,
  // 09:02 Paris: before the open the index's last value is yesterday's close, so the strikes need recentring.
  openRefreshParisMin: 9 * 60 + 2,
  recentreAfterMs: 15_000,
};

/** Market presets: what to record and where. Lines: IBKR allows 100 at once for the whole account. */
export const IBKR_MARKETS = {
  cac40: { symbol: 'CAC40', exchange: 'MONEP', currency: 'EUR', clientId: 17, stream: 'ibkr-cac40', maxOptionLines: 48 },
  aex: { symbol: 'EOE', exchange: 'FTA', currency: 'EUR', clientId: 21, stream: 'ibkr-aex', maxOptionLines: 44 },
} as const;
export type IbkrMarket = keyof typeof IBKR_MARKETS;

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const realTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
};

interface Pending<T> {
  items: T[];
  resolve: (items: T[]) => void;
  reject: (err: Error) => void;
  timer: unknown;
}

/** IBKR "error" codes that are notices about the connection or data farms, not failures. */
const NOTICE_CODES = new Set([2104, 2106, 2107, 2108, 2119, 2158, 10167]);
/** Codes that end a contract or chain request with no (more) results. */
const REQUEST_END_CODES = new Set([200, 162, 321, 322]);

export class IbkrRecorder {
  private nextReqId = 1000;
  private readonly pendingDetails = new Map<number, Pending<IbContractSpec>>();
  private readonly pendingParams = new Map<number, Pending<IbOptionClass>>();
  /** Live subscriptions: reqId -> conId and back. */
  private readonly subs = new Map<number, number>();
  private readonly subByCon = new Map<number, number>();
  private specs: IbContractSpec[] = [];
  private classes: IbOptionClass[] = [];
  private expiry: string | null = null;
  /** Latest value of every field, per contract (for the day checkpoint). */
  private readonly latest = new Map<number, Record<string, number>>();
  private indexConId: number | undefined;
  private connected = false;
  private stopped = false;
  private discovering = false;
  private notedUnsubscribed = false;
  private backoffMs = 5_000;
  private reconnectTimer: unknown;
  private rollTimer: unknown;
  private refreshTimer: unknown;
  private day = '';
  readonly counts = new Map<string, number>();

  constructor(
    private readonly api: IbApiLike,
    private readonly write: (ev: IbkrEvent) => void,
    private readonly now: () => number,
    private readonly log: Log,
    private readonly cfg: IbkrRecorderConfig = DEFAULT_IBKR_CONFIG,
    private readonly timers: Timers = realTimers,
  ) {
    api.on('nextValidId', () => this.onReady());
    api.on('connected', () => this.log.info('Socket connected to IB Gateway'));
    api.on('disconnected', () => this.onDisconnected('disconnected'));
    api.on('connectionClosed', () => this.onDisconnected('connectionClosed'));
    api.on('error', (...args: unknown[]) => this.onError(args));
    api.on('contractDetails', (reqId: number, d: DetailsLike) => this.onDetails(reqId, d));
    api.on('contractDetailsEnd', (reqId: number) => this.finish(this.pendingDetails, reqId));
    api.on(
      'securityDefinitionOptionParameter',
      (reqId: number, exchange: string, underlyingConId: number, tradingClass: string, multiplier: string, expirations: unknown, strikes: unknown) =>
        this.pendingParams.get(reqId)?.items.push({
          exchange,
          underlyingConId,
          tradingClass,
          multiplier: String(multiplier),
          expirations: [...((expirations as Iterable<string>) ?? [])].map(String).sort(),
          strikes: [...((strikes as Iterable<number>) ?? [])].map(Number).sort((a, b) => a - b),
        }),
    );
    api.on('securityDefinitionOptionParameterEnd', (reqId: number) => this.finish(this.pendingParams, reqId));
    api.on('tickPrice', (reqId: number, field: number, value: number) => this.onTick(reqId, field, value));
    api.on('tickSize', (reqId: number, field: number | undefined, value: number | undefined) => this.onTick(reqId, field, value));
    api.on('tickGeneric', (reqId: number, field: number, value: number) => this.onTick(reqId, field, value));
    api.on('tickString', (reqId: number, field: number, value: string) => this.onTickString(reqId, field, value));
    api.on('tickOptionComputation', (reqId: number, field: number, _attrib: unknown, iv?: number, delta?: number, optPrice?: number, _pvDiv?: number, _g?: number, _v?: number, _t?: number, undPrice?: number) =>
      this.onOptComp(reqId, field, iv, delta, optPrice, undPrice),
    );
    api.on('marketDataType', (reqId: number, mdt: number) => {
      const conId = this.subs.get(reqId);
      if (conId !== undefined) this.emit({ type: 'mdType', recv: this.now(), conId, mdt });
    });
    api.on('currentTime', (sec: number) => this.emit({ type: 'clock', recv: this.now(), serverSec: Number(sec) }));
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    for (const t of [this.reconnectTimer, this.rollTimer, this.refreshTimer]) if (t !== undefined) this.timers.clearTimeout(t);
    for (const reqId of [...this.subs.keys()]) this.api.cancelMktData(reqId);
    this.subs.clear();
    this.subByCon.clear();
    if (this.api.isConnected) this.api.disconnect();
  }

  get isConnected(): boolean {
    return this.connected;
  }

  get trackedExpiry(): string | null {
    return this.expiry;
  }

  get subscriptions(): number {
    return this.subs.size;
  }

  /** Ask for IBKR's server time (recorded as a `clock` event). */
  requestClock(): void {
    if (this.connected) this.api.reqCurrentTime();
  }

  // ------------------------------------------------------------ connection

  private connect(): void {
    if (this.stopped) return;
    this.log.info('Connecting to IB Gateway', { clientId: this.cfg.clientId });
    try {
      this.api.connect(this.cfg.clientId);
    } catch (err) {
      this.log.warn('Connect failed', { error: String(err) });
      this.scheduleReconnect();
    }
  }

  private onReady(): void {
    if (this.connected) return;
    this.connected = true;
    this.backoffMs = 5_000;
    this.emit({ type: 'feedStatus', recv: this.now(), feed: 'ibkr', connected: true });
    this.api.reqMarketDataType(this.cfg.marketDataType);
    void this.refresh('connected');
  }

  private onDisconnected(why: string): void {
    if (this.connected) {
      this.connected = false;
      this.emit({ type: 'feedStatus', recv: this.now(), feed: 'ibkr', connected: false });
      if (!this.stopped) this.log.warn('Lost IB Gateway connection', { why });
    }
    // Subscriptions and requests die with the connection.
    this.subs.clear();
    this.subByCon.clear();
    for (const p of [...this.pendingDetails.values(), ...this.pendingParams.values()]) {
      this.timers.clearTimeout(p.timer);
      p.reject(new Error('disconnected'));
    }
    this.pendingDetails.clear();
    this.pendingParams.clear();
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer !== undefined) return;
    const wait = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, 60_000);
    this.reconnectTimer = this.timers.setTimeout(() => {
      this.reconnectTimer = undefined;
      if (!this.connected) this.connect();
    }, wait);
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
    } else {
      message = String(args[0]);
    }
    this.emit({ type: 'ibError', recv: this.now(), reqId, code, message });
    if (NOTICE_CODES.has(code)) return;
    if (this.pendingDetails.has(reqId) || this.pendingParams.has(reqId)) {
      if (REQUEST_END_CODES.has(code)) {
        this.finish(this.pendingDetails, reqId);
        this.finish(this.pendingParams, reqId);
      }
      return;
    }
    if (code === 1101) {
      // Connectivity between IB and the gateway restored, but market data was lost: subscribe again.
      this.log.warn('IBKR connectivity restored with data loss: resubscribing');
      this.resubscribe();
      return;
    }
    if (code === 502 || code === 504 || code === 1100) {
      this.log.warn('IBKR connectivity problem', { code, message });
      // 502/504: no socket to the gateway at all (not running, wrong port): keep trying.
      if (code !== 1100 && !this.connected) this.scheduleReconnect();
    }
    else if (code === 10090) {
      // One per line when the live subscription is missing (delayed data still flows): say it once.
      if (!this.notedUnsubscribed) this.log.warn('Market data not subscribed for some lines (code 10090): delayed data only', { conId: this.subs.get(reqId), message });
      this.notedUnsubscribed = true;
    }
    else if (this.subs.has(reqId)) this.log.warn('Market data error', { conId: this.subs.get(reqId), code, message });
  }

  // ------------------------------------------------------------ discovery

  private request<T>(map: Map<number, Pending<T>>, send: (reqId: number) => void): Promise<T[]> {
    const reqId = this.nextReqId++;
    return new Promise<T[]>((resolve, reject) => {
      const timer = this.timers.setTimeout(() => {
        map.delete(reqId);
        reject(new Error(`request ${reqId} timed out`));
      }, this.cfg.requestTimeoutMs);
      map.set(reqId, { items: [], resolve, reject, timer });
      send(reqId);
    });
  }

  private finish<T>(map: Map<number, Pending<T>>, reqId: number): void {
    const p = map.get(reqId);
    if (!p) return;
    map.delete(reqId);
    this.timers.clearTimeout(p.timer);
    p.resolve(p.items);
  }

  private onDetails(reqId: number, d: DetailsLike): void {
    const spec = toSpec(d);
    if (spec) this.pendingDetails.get(reqId)?.items.push(spec);
  }

  private details(contract: object): Promise<IbContractSpec[]> {
    return this.request(this.pendingDetails, (reqId) => this.api.reqContractDetails(reqId, contract));
  }

  /** Discover the chain and (re)subscribe to the index, front future(s) and next expiry's options. */
  async refresh(reason: string): Promise<void> {
    if (!this.connected || this.discovering) return;
    this.discovering = true;
    try {
      const { exchange, symbol, currency } = this.cfg;
      const index = (await this.details({ symbol, secType: 'IND', exchange, currency }))[0];
      if (!index) throw new Error(`no ${symbol} index on ${exchange}`);
      this.indexConId = index.conId;
      const futures = await this.details({ symbol, secType: 'FUT', exchange, currency });
      const futs = trackedFutures(futures, this.now());
      let options: IbContractSpec[] = [];
      let expiry: string | null = null;
      let centred = true;
      if (this.cfg.options) {
        this.classes = await this.request(this.pendingParams, (reqId) => this.api.reqSecDefOptParams(reqId, symbol, '', 'IND', index.conId));
        this.emit({ type: 'optionParams', recv: this.now(), classes: this.classes });
        expiry = nextExpiry(this.classes, this.now(), exchange);
        if (expiry) {
          const all = await this.details({ symbol, secType: 'OPT', exchange, currency, lastTradeDateOrContractMonth: expiry });
          const center = centreLevel(this.latest.get(index.conId));
          options = selectOptions(all, expiry, this.cfg.maxOptionLines, center);
          // Only matters when the line limit cut the chain down: then the strikes kept depend on the centre.
          centred = center !== undefined || options.length >= all.filter((s) => s.expiry === expiry).length;
        }
      }
      this.specs = [index, ...futs, ...options];
      this.expiry = expiry;
      this.emit({ type: 'contracts', recv: this.now(), specs: this.specs });
      this.subscribeTo(this.specs);
      this.log.info('Tracking', { reason, expiry, options: options.length, future: futs.map((f) => f.localSymbol).join(',') || null });
      this.scheduleRoll();
      // Just connected, no index value yet: the strikes were picked around the middle of the list.
      // Recentre once the index subscription has answered (even inside the quiet period: these
      // subscriptions are wrong, not settled).
      if (!centred && options.length > 0) this.schedule('refresh', this.cfg.recentreAfterMs, () => void this.refresh('recentre'));
    } catch (err) {
      this.log.warn('Chain discovery failed; retrying in 60 s', { reason, error: String(err) });
      if (this.connected) this.schedule('refresh', 60_000, () => void this.refresh('retry'));
    } finally {
      this.discovering = false;
    }
  }

  private scheduleRoll(): void {
    const now = this.now();
    const atExpiry = this.expiry ? expiryMs(this.expiry) + this.cfg.rollDelayMs - now : Infinity;
    let wait = Math.min(atExpiry, this.cfg.refreshMs);
    let reason = wait === atExpiry ? 'expiry' : 'periodic';
    if (this.expiry && reason === 'periodic') {
      const quietFrom = expiryMs(this.expiry) - this.cfg.quietBeforeExpiryMs;
      if (now + wait > quietFrom) {
        // One last recentring as the quiet period starts, then nothing until the roll.
        if (now < quietFrom - 1_000) wait = quietFrom - now;
        else {
          wait = atExpiry;
          reason = 'expiry';
        }
      }
    }
    const open = this.nextOpenRefresh(now);
    if (open !== undefined && open - now < wait) {
      wait = open - now;
      reason = 'open';
    }
    wait = Math.max(1_000, wait);
    this.schedule('roll', wait, () => void this.refresh(reason));
  }

  /** The next "just after the open" instant, today's if still ahead, else tomorrow's. */
  private nextOpenRefresh(now: number): number | undefined {
    const m = this.cfg.openRefreshParisMin;
    if (m === null) return undefined;
    const today = parisFields(now).date;
    const t = parisTime(today, Math.floor(m / 60), m % 60);
    if (t > now) return t;
    const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    return parisTime(tomorrow, Math.floor(m / 60), m % 60);
  }

  private schedule(kind: 'roll' | 'refresh', ms: number, fn: () => void): void {
    const key = kind === 'roll' ? 'rollTimer' : 'refreshTimer';
    const old = this[key];
    if (old !== undefined) this.timers.clearTimeout(old);
    this[key] = this.timers.setTimeout(() => {
      this[key] = undefined;
      fn();
    }, ms);
  }

  // ------------------------------------------------------------ subscriptions

  private subscribeTo(specs: IbContractSpec[]): void {
    const want = new Set(specs.map((s) => s.conId));
    for (const [reqId, conId] of [...this.subs]) {
      if (want.has(conId)) continue;
      this.api.cancelMktData(reqId);
      this.subs.delete(reqId);
      this.subByCon.delete(conId);
    }
    for (const s of specs) {
      if (this.subByCon.has(s.conId)) continue;
      const reqId = this.nextReqId++;
      this.subs.set(reqId, s.conId);
      this.subByCon.set(s.conId, reqId);
      this.api.reqMktData(reqId, { conId: s.conId, exchange: s.exchange || this.cfg.exchange }, '', false, false);
    }
    this.emit({ type: 'tracking', recv: this.now(), expiry: this.expiry, conIds: [...this.subByCon.keys()] });
  }

  private resubscribe(): void {
    for (const reqId of [...this.subs.keys()]) this.api.cancelMktData(reqId);
    this.subs.clear();
    this.subByCon.clear();
    this.subscribeTo(this.specs);
  }

  // ------------------------------------------------------------ market data

  private onTick(reqId: number, field: number | undefined, value: number | undefined): void {
    const conId = this.subs.get(reqId);
    if (conId === undefined || value === undefined || value === null) return;
    const v = Number(value);
    if (!Number.isFinite(v)) return;
    const f = tickName(field);
    // Emit first: a day checkpoint triggered by this tick must show the state before it.
    this.emit({ type: 'tick', recv: this.now(), conId, f, v });
    let fields = this.latest.get(conId);
    if (!fields) {
      fields = {};
      this.latest.set(conId, fields);
    }
    fields[f] = v;
  }

  private onTickString(reqId: number, field: number, value: string): void {
    const conId = this.subs.get(reqId);
    if (conId === undefined) return;
    this.emit({ type: 'tickStr', recv: this.now(), conId, f: tickName(field), v: String(value) });
  }

  private onOptComp(reqId: number, field: number, iv?: number, delta?: number, optPrice?: number, undPrice?: number): void {
    const conId = this.subs.get(reqId);
    if (conId === undefined) return;
    const ev: Extract<IbkrEvent, { type: 'optComp' }> = { type: 'optComp', recv: this.now(), conId, f: tickName(field) };
    // IBKR marks "not computed" with -1, -2 or Double.MAX_VALUE.
    const ok = (x: number | undefined): x is number => x !== undefined && Number.isFinite(x) && x > -1 && Math.abs(x) < 1e100;
    if (ok(iv)) ev.iv = iv;
    if (delta !== undefined && Number.isFinite(delta) && delta >= -1 && delta <= 1) ev.delta = delta;
    if (ok(optPrice)) ev.optPrice = optPrice;
    if (ok(undPrice)) ev.undPrice = undPrice;
    this.emit(ev);
  }

  // ------------------------------------------------------------ writing

  private emit(ev: IbkrEvent): void {
    const day = new Date(ev.recv).toISOString().slice(0, 10);
    if (day !== this.day) {
      const first = this.day === '';
      this.day = day;
      if (!first) this.checkpoint(ev.recv);
    }
    this.write(ev);
    this.counts.set(ev.type, (this.counts.get(ev.type) ?? 0) + 1);
  }

  /** Start-of-day state, so each day's file stands alone. */
  private checkpoint(at: number): void {
    if (this.classes.length > 0) this.write({ type: 'optionParams', recv: at, classes: this.classes });
    if (this.specs.length > 0) this.write({ type: 'contracts', recv: at, specs: this.specs });
    this.write({ type: 'tracking', recv: at, expiry: this.expiry, conIds: [...this.subByCon.keys()] });
    for (const [conId, fields] of this.latest) {
      if (this.subByCon.has(conId)) this.write({ type: 'snapshot', recv: at, conId, fields: { ...fields } });
    }
  }

  statusLine(): string {
    const c = (k: string): number => this.counts.get(k) ?? 0;
    const idx = this.indexConId !== undefined ? this.latest.get(this.indexConId) : undefined;
    const level = idx?.['LAST'] ?? idx?.['DELAYED_LAST'];
    return [
      `ibkr ${this.connected ? 'connected' : 'DISCONNECTED'}`,
      `expiry ${this.expiry ?? '-'}`,
      `subs ${this.subs.size}`,
      `${this.cfg.symbol} ${level ?? '-'}`,
      `ticks ${c('tick')}`,
      `optComp ${c('optComp')}`,
      `errors ${c('ibError')}`,
    ].join(' | ');
  }
}
