import { createHash } from 'node:crypto';
import type { Log } from '../shared/core/log.js';
import { OrderExecutor, maskAccount, staleFirst, type ExecRecord, type ExecutorApiLike, type ExecutorConfig, type ExecutorPolicy, type MarketLimits, type Trade } from './orderExecutor.js';
import { PAPER_PORTS, isPaperAccount } from './paperExecutor.js';
import type { Timers } from './recorder.js';

/**
 * REAL-MONEY execution of the window engine's strong decisions (the owner's
 * decision of 2026-12-15: live trading from Monday 2027-01-04, smallest size,
 * strongest signals only). The order handling is orderExecutor.ts, the same
 * code the paper account has run since 2026-12-11. What this file adds is
 * everything that stands between that code and the owner's money:
 *
 *   1. The gateway. The live IB Gateway's API is read-only until the owner
 *      unticks "Read-Only API" in its window himself. Until then IBKR rejects
 *      every order whatever this program does.
 *   2. The arming file (<dir>/ARMED.json). Without it nothing is sent. The owner
 *      writes it with `pnpm ibkr:live --arm`, typing the arming phrase; it
 *      names the days it is valid for (it runs out by itself), the markets,
 *      and the limits below. Deleting it disarms at once.
 *   3. The account pin. The arming file holds a hash of the account that was
 *      logged in when it was written: a session of any other account is
 *      refused for good. The account number itself is never stored or logged.
 *   4. Limits, all from the arming file: premium per trade and per day (the
 *      cash it may spend), and a net loss per week and in total after which it
 *      stops by itself. Until a day is settled its options count as lost in
 *      full, except a bought call-and-put pair, which counts as lost only
 *      beyond what the pair is certain to pay (a call at K1 and a put at
 *      K2 > K1 pay at least K2 - K1 whatever the settlement).
 *   5. The stop file (<dir>/STOP): no new orders, open ones cancelled.
 *
 * It only follows the strong streams (near-certain buys and arbitrage pairs),
 * buys with immediate-or-cancel limits at the ask the engine saw, and takes an
 * arbitrage pair's stale leg first: if that quote is not really there, nothing
 * is bought. 1 lot per order unless the arming file says more (maxLots): then
 * as many as the engine saw on offer on every leg, fewer when only fewer fit
 * the limits, and a pair's hedge only for as many as its first leg bought.
 *
 * REHEARSAL: the same class and limits on the PAPER gateway and account, with
 * its own arming file and directory, so every rule here runs each expiry day
 * before any real order exists.
 */

export const LIVE_PHRASE = 'LIVE TRADING ARMED BY THE ACCOUNT HOLDER';
export const REHEARSAL_PHRASE = 'REHEARSAL ON THE PAPER ACCOUNT';
/** Ports a live session listens on: IB Gateway live 4001, TWS live 7496. */
export const LIVE_PORTS: ReadonlySet<number> = new Set([4001, 7496]);
/** IBKR live individual accounts: "U" + digits. */
export const isLiveAccount = (id: string): boolean => /^U\d+$/.test(id.trim());
/** What the arming file keeps of the account: a hash, so the number is never written down. */
export const accountPin = (id: string): string => createHash('sha256').update(`window-live-pin:${id.trim()}`).digest('hex');

export type LiveMode = 'live' | 'rehearsal';

export interface LiveArming {
  version: 1;
  mode: LiveMode;
  phrase: string;
  /** When it was written (ISO). */
  armedAt: string;
  /** First and last Paris dates (inclusive) it may trade on. */
  validFrom: string;
  validTo: string;
  /** Shadow streams it may trade (ibkr-cac40-strong, ibkr-aex-strong). */
  streams: string[];
  /** Kinds of decision it may trade. */
  reasons: Array<'arbitrage' | 'model'>;
  /** One order, or the two legs of one pair together (EUR, with fees). */
  maxPremiumEurPerTrade: number;
  /** A day's premium, which is also the most a day can lose (EUR). */
  maxPremiumEurPerDay: number;
  /** Net loss in a Monday-to-Sunday week after which nothing more is sent that week (EUR). */
  maxLossEurPerWeek: number;
  /** Net loss since validFrom after which nothing more is sent until re-armed (EUR). */
  maxLossEurTotal: number;
  /** Most contracts per order (absent: 1). Every limit above counts all of them. */
  maxLots?: number;
  accountPin: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ARMED_DAYS = 31;
/** The most contracts per order an arming file may allow. */
export const MAX_LOTS = 10;
const dayNumber = (date: string): number => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/** Parse and check an arming file. Returns the arming, or what is wrong with it. */
export function parseArming(text: string, mode: LiveMode): { ok: true; arming: LiveArming } | { ok: false; why: string } {
  let a: Partial<LiveArming>;
  try {
    a = JSON.parse(text) as Partial<LiveArming>;
  } catch {
    return { ok: false, why: 'the arming file is not valid JSON' };
  }
  const bad = (why: string) => ({ ok: false as const, why: `arming file: ${why}` });
  if (a === null || typeof a !== 'object') return bad('not an object');
  if (a.version !== 1) return bad('unknown version');
  if (a.mode !== mode) return bad(`it is for ${String(a.mode)}, this is ${mode}`);
  if (a.phrase !== (mode === 'live' ? LIVE_PHRASE : REHEARSAL_PHRASE)) return bad('the arming phrase is missing or wrong');
  if (typeof a.armedAt !== 'string' || !Number.isFinite(Date.parse(a.armedAt))) return bad('armedAt is not a time');
  if (typeof a.validFrom !== 'string' || !DATE.test(a.validFrom) || typeof a.validTo !== 'string' || !DATE.test(a.validTo)) return bad('validFrom/validTo must be YYYY-MM-DD');
  const span = dayNumber(a.validTo) - dayNumber(a.validFrom);
  if (!(span >= 0)) return bad('validTo is before validFrom');
  if (span > MAX_ARMED_DAYS) return bad(`valid for more than ${MAX_ARMED_DAYS} days: arm again instead`);
  if (!Array.isArray(a.streams) || !a.streams.length || a.streams.some((s) => typeof s !== 'string')) return bad('streams must list at least one market');
  if (!Array.isArray(a.reasons) || !a.reasons.length || a.reasons.some((r) => r !== 'arbitrage' && r !== 'model')) return bad("reasons must be 'arbitrage' and/or 'model'");
  for (const k of ['maxPremiumEurPerTrade', 'maxPremiumEurPerDay', 'maxLossEurPerWeek', 'maxLossEurTotal'] as const) {
    const v = a[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || !(v > 0)) return bad(`${k} must be a positive number`);
  }
  if (a.maxLots !== undefined && (!Number.isInteger(a.maxLots) || a.maxLots < 1 || a.maxLots > MAX_LOTS)) return bad(`maxLots must be a whole number from 1 to ${MAX_LOTS}`);
  if (typeof a.accountPin !== 'string' || !/^[0-9a-f]{64}$/.test(a.accountPin)) return bad('accountPin is missing');
  return { ok: true, arming: a as LiveArming };
}

/** The pinned live account and nothing else. */
export function livePolicy(pin: () => string | undefined): ExecutorPolicy {
  return {
    name: 'live',
    portKind: 'a live-trading port',
    ports: LIVE_PORTS,
    account(accounts) {
      const shape = JSON.stringify(accounts.map(maskAccount));
      if (accounts.length !== 1) return { ok: false, why: `the session manages ${accounts.length} accounts ${shape}` };
      if (!isLiveAccount(accounts[0]!)) return { ok: false, why: `the session's account ${shape} is not a live individual account (U + digits)` };
      const p = pin();
      if (p === undefined) return { ok: false, why: 'not armed: there is no arming file to say which account may be traded' };
      if (accountPin(accounts[0]!) !== p) return { ok: false, why: `the session's account ${shape} is not the account the arming file was written for` };
      return { ok: true, account: accounts[0]! };
    },
    refusedWhy: 'the session is not the armed live account',
    orderRef: 'window-live',
  };
}

/** The same rules on the paper gateway: a paper account, pinned by the rehearsal arming file. */
export function rehearsalPolicy(pin: () => string | undefined): ExecutorPolicy {
  return {
    name: 'rehearsal',
    portKind: 'a paper-trading port',
    ports: PAPER_PORTS,
    account(accounts) {
      const shape = JSON.stringify(accounts.map(maskAccount));
      if (accounts.length !== 1 || !isPaperAccount(accounts[0]!)) return { ok: false, why: `the session's accounts ${shape} are not one paper account` };
      const p = pin();
      if (p === undefined) return { ok: false, why: 'not armed: there is no rehearsal arming file' };
      if (accountPin(accounts[0]!) !== p) return { ok: false, why: `the session's account ${shape} is not the account the arming file was written for` };
      return { ok: true, account: accounts[0]! };
    },
    refusedWhy: 'the session is not the armed paper account',
    orderRef: 'window-rehearsal',
  };
}

/** Caps of its own, under the arming file's: 4 orders a day per market and a day's premium. Fees rounded up. */
export const LIVE_MARKETS: Record<string, MarketLimits> = {
  'ibkr-cac40-strong': { exchange: 'MONEP', multiplier: 10, feePerLotEur: 2, maxAskPts: 30, maxOrdersPerDay: 4, maxPremiumEurPerDay: 300 },
  'ibkr-aex-strong': { exchange: 'FTA', multiplier: 100, feePerLotEur: 2, maxAskPts: 3, maxOrdersPerDay: 4, maxPremiumEurPerDay: 300 },
};

export const DEFAULT_LIVE_CONFIG: ExecutorConfig = {
  port: 4001,
  clientId: 41,
  markets: LIVE_MARKETS,
  maxPremiumEurPerDayTotal: 400,
  maxOpenOrders: 2,
  maxDecisionAgeMs: 1_500,
  orderTtlMs: 2_000,
  firstOrderParisMin: 14 * 60 + 59,
  lastOrderSecBeforeExpiry: 20,
  pairWaitMs: 50,
  dry: false,
  tif: 'IOC',
  pairLegs: 'staleFirst',
  requireHeldPairLeg: true,
};

export const DEFAULT_REHEARSAL_CONFIG: ExecutorConfig = { ...DEFAULT_LIVE_CONFIG, port: 4002, clientId: 33 };

// ------------------------------------------------------------------ ledger

interface LedgerOrder {
  date: string;
  stream: string;
  right: 'C' | 'P';
  strike: number;
}

export interface LedgerDay {
  date: string;
  stream: string;
  fills: Array<{ orderId: number; right: 'C' | 'P'; strike: number; price: number; shares: number }>;
  commissionEur: number;
  settled?: { edsp: number; pnlEur: number };
}

/**
 * What the executor's own orders bought and what that came to: fills and
 * commissions from its records, settled at the EDSP. Built from the records
 * alone, so a restart rebuilds it by reading them back.
 */
export class LiveLedger {
  private readonly orders = new Map<string, LedgerOrder>();
  private readonly days = new Map<string, LedgerDay>();

  constructor(private readonly multiplier: (stream: string) => number) {}

  onRecord(r: ExecRecord): void {
    if (r.kind === 'order') this.orders.set(`${r.date}:${r.orderId}`, { date: r.date, stream: r.stream, right: r.right, strike: r.strike });
    else if (r.kind === 'fill') {
      const o = this.orders.get(`${r.date}:${r.orderId}`);
      if (!o || !(r.shares > 0)) return;
      this.day(o.date, o.stream).fills.push({ orderId: r.orderId, right: o.right, strike: o.strike, price: r.price, shares: r.shares });
    } else if (r.kind === 'commission') {
      const o = this.orders.get(`${r.date}:${r.orderId}`);
      if (o && Number.isFinite(r.commission) && Math.abs(r.commission) < 1e6) this.day(o.date, o.stream).commissionEur += r.commission;
    } else if (r.kind === 'settle') {
      this.day(r.date, r.stream).settled = { edsp: r.edsp, pnlEur: r.pnlEur };
    }
  }

  private day(date: string, stream: string): LedgerDay {
    const key = `${date} ${stream}`;
    let d = this.days.get(key);
    if (!d) {
      d = { date, stream, fills: [], commissionEur: 0 };
      this.days.set(key, d);
    }
    return d;
  }

  /** Premium paid for a day's fills (EUR, without commission). */
  premiumEur(d: LedgerDay): number {
    return d.fills.reduce((a, f) => a + f.price * f.shares * this.multiplier(d.stream), 0);
  }

  /** The settle record for a day with fills that is not settled yet, or undefined. */
  settle(date: string, stream: string, edsp: number, wall: number): Extract<ExecRecord, { kind: 'settle' }> | undefined {
    const d = this.days.get(`${date} ${stream}`);
    if (!d || d.settled || !d.fills.length || !Number.isFinite(edsp)) return undefined;
    const mult = this.multiplier(stream);
    const premiumEur = this.premiumEur(d);
    const payoffEur = d.fills.reduce((a, f) => a + (f.right === 'C' ? Math.max(edsp - f.strike, 0) : Math.max(f.strike - edsp, 0)) * f.shares * mult, 0);
    return { kind: 'settle', wall, date, stream, edsp, fills: d.fills.length, premiumEur, payoffEur, commissionEur: d.commissionEur, pnlEur: payoffEur - premiumEur - d.commissionEur };
  }

  /** Days with fills that have no settlement yet (their premium counts as lost until they do). */
  unsettled(): LedgerDay[] {
    return [...this.days.values()].filter((d) => d.fills.length > 0 && !d.settled);
  }

  /** Net result (EUR) of the settled days from a Paris date on, up to another (inclusive). */
  realizedEur(from: string, to = '9999-12-31'): number {
    let s = 0;
    for (const d of this.days.values()) if (d.settled && d.date >= from && d.date <= to) s += d.settled.pnlEur;
    return s;
  }

  /**
   * What a day's bought call-and-put pairs are certain to pay (EUR): each call
   * at K1 matched with a put at K2 > K1 pays at least K2 - K1. Never more than
   * the pair cost, so a locked gain does not open room for other losses.
   */
  pairFloorEur(date: string, stream: string): number {
    const d = this.days.get(`${date} ${stream}`);
    if (!d) return 0;
    const mult = this.multiplier(stream);
    const calls = d.fills.filter((f) => f.right === 'C').sort((a, b) => a.strike - b.strike);
    const puts = d.fills.filter((f) => f.right === 'P').sort((a, b) => b.strike - a.strike);
    let floor = 0;
    for (const c of calls) {
      const p = puts[0];
      if (!p || !(p.strike > c.strike)) break;
      puts.shift();
      const shares = Math.min(c.shares, p.shares);
      floor += Math.min((p.strike - c.strike) * mult, (c.price + p.price) * mult) * shares;
    }
    return floor;
  }

  /** Premium and commission (EUR) of unsettled days before `today` (today's are in the executor's own book). */
  unsettledBeforeEur(today: string): number {
    return this.unsettled()
      .filter((d) => d.date < today)
      .reduce((a, d) => a + this.premiumEur(d) + d.commissionEur, 0);
  }

  allDays(): LedgerDay[] {
    return [...this.days.values()].sort((a, b) => a.date.localeCompare(b.date) || a.stream.localeCompare(b.stream));
  }
}

/** The Monday (Paris date) of the week a date is in. */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- executor

export class LiveExecutor extends OrderExecutor {
  readonly ledger: LiveLedger;
  private readonly sink: (rec: ExecRecord) => void;

  constructor(
    readonly mode: LiveMode,
    api: ExecutorApiLike | undefined,
    write: (rec: ExecRecord) => void,
    now: () => number,
    log: Log,
    cfg: ExecutorConfig,
    /** The arming file as it is right now (read again at every decision), or why there is none. */
    private readonly arming: () => { ok: true; arming: LiveArming } | { ok: false; why: string },
    stopRequested: () => boolean = () => false,
    timers?: Timers,
  ) {
    const ledger = new LiveLedger((stream) => cfg.markets[stream]?.multiplier ?? NaN);
    const sink = (rec: ExecRecord): void => {
      ledger.onRecord(rec);
      write(rec);
    };
    const pin = (): string | undefined => {
      const a = arming();
      return a.ok ? a.arming.accountPin : undefined;
    };
    super(mode === 'live' ? livePolicy(pin) : rehearsalPolicy(pin), api, sink, now, log, cfg, stopRequested, timers);
    this.ledger = ledger;
    this.sink = sink;
  }

  /** Every record this executor ever wrote (all days), oldest first: rebuilds the ledger and today's caps. */
  restoreAll(records: ExecRecord[]): void {
    for (const r of records) this.ledger.onRecord(r);
    this.restore(records);
  }

  /** The engine's day result for a stream: settle that day's fills at its EDSP. */
  onResult(stream: string, date: string, edsp: number | undefined): void {
    if (edsp === undefined) return;
    const rec = this.ledger.settle(date, stream, edsp, this.now());
    if (!rec) return;
    this.sink(rec);
    this.log.info(`${this.mode === 'live' ? 'LIVE' : 'Rehearsal'} day settled`, { date, stream, edsp, fills: rec.fills, pnlEur: Number(rec.pnlEur.toFixed(2)) });
  }

  /** Why the arming file does not allow trading right now, or undefined when it does. */
  armedProblem(): string | undefined {
    const a = this.arming();
    if (!a.ok) return `not armed: ${a.why}`;
    const today = this.today();
    if (today < a.arming.validFrom) return `not armed before ${a.arming.validFrom}`;
    if (today > a.arming.validTo) return `the arming ran out on ${a.arming.validTo}`;
    return undefined;
  }

  /** Room left (EUR) under the weekly and total loss limits, counting unsettled premium as lost. */
  lossRoom(): { week: number; total: number } | undefined {
    const a = this.arming();
    if (!a.ok) return undefined;
    const today = this.today();
    const floors = Object.keys(this.cfg.markets).reduce((x, stream) => x + this.ledger.pairFloorEur(today, stream), 0);
    const atRisk = this.ledger.unsettledBeforeEur(today) + Math.max(0, this.premiumToday() - floors);
    return {
      week: a.arming.maxLossEurPerWeek + this.ledger.realizedEur(mondayOf(today) > a.arming.validFrom ? mondayOf(today) : a.arming.validFrom) - atRisk,
      total: a.arming.maxLossEurTotal + this.ledger.realizedEur(a.arming.validFrom) - atRisk,
    };
  }

  protected override maxLots(): number {
    const a = this.arming();
    return a.ok ? (a.arming.maxLots ?? 1) : 1;
  }

  protected override extraBlocker(stream: string, legs: Trade[], costEur: number, lots: number): string | undefined {
    const problem = this.armedProblem();
    if (problem) return problem;
    const a = this.arming();
    if (!a.ok) return `not armed: ${a.why}`;
    const arm = a.arming;
    if (!arm.streams.includes(stream)) return `${stream} is not in the arming file`;
    if (legs.some((l) => !arm.reasons.includes(l.reason))) return `'${legs[0]!.reason}' decisions are not in the arming file`;
    if (costEur > arm.maxPremiumEurPerTrade + 1e-9) return `over the per-trade limit (EUR ${costEur.toFixed(0)} > ${arm.maxPremiumEurPerTrade})`;
    if (this.premiumToday() + costEur > arm.maxPremiumEurPerDay + 1e-9) return `over the daily limit (EUR ${arm.maxPremiumEurPerDay})`;
    const room = this.lossRoom()!;
    const risk = this.riskEur(stream, legs, costEur, lots);
    if (risk > room.week + 1e-9) return `weekly loss limit: EUR ${Math.max(0, room.week).toFixed(0)} of room left, this risks ${risk.toFixed(0)}`;
    if (risk > room.total + 1e-9) return `total loss limit: EUR ${Math.max(0, room.total).toFixed(0)} of room left, this risks ${risk.toFixed(0)}`;
    return undefined;
  }

  /**
   * The most a decision can lose (EUR), for `lots` contracts of each leg. One
   * option: its premium. A pair sent stale leg first: that leg's premium if its
   * hedge then fails to fill, or the pair's cost beyond its certain payoff if
   * both fill, whichever is more.
   */
  private riskEur(stream: string, legs: Trade[], costEur: number, lots: number): number {
    if (legs.length !== 2 || this.cfg.pairLegs !== 'staleFirst') return costEur;
    const m = this.cfg.markets[stream]!;
    const [first] = staleFirst(legs[0]!, legs[1]!);
    const call = legs.find((l) => l.right === 'C');
    const put = legs.find((l) => l.right === 'P');
    const floorEur = call && put && put.strike > call.strike ? (put.strike - call.strike) * m.multiplier : 0;
    return Math.max(lots * (first.ask * m.multiplier + m.feePerLotEur), costEur - floorEur * lots, 0);
  }

  protected override statusExtra(): string {
    const problem = this.armedProblem();
    if (problem) return problem.toUpperCase().startsWith('NOT ARMED') ? 'NOT ARMED' : problem;
    const a = this.arming();
    const room = this.lossRoom();
    return a.ok && room ? `ARMED to ${a.arming.validTo}, loss room week EUR ${room.week.toFixed(0)} / total EUR ${room.total.toFixed(0)}` : 'NOT ARMED';
  }
}
