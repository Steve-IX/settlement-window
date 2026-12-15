import { IndexHistory } from '../deribit/indexHistory.js';
import { optionValue, settlementDistribution, settlementTicks, type SettlementDistribution, type SettlementResult, type Tail } from '../deribit/model/settlementPricing.js';
import type { SettlementRule } from '../deribit/research/calibration.js';
import type { IbContractSpec, IbkrEvent } from '../ibkr/types.js';
import { parisFields, parisTime, usOpenParisMin } from './calendar.js';
import { CAC40_DAY_PROFILE } from './dayProfiles.js';
import { deseasonalizedVarianceRate, profileAt, sessionBlendFactor, type VolProfile } from './volProfile.js';
import { unitCdf } from '../shared/model/stats.js';

/**
 * Expiry-day engine for Euronext index options settled on an average (CAC 40:
 * 81 values 15:40-16:00 Paris; AEX: 31 values 15:30-16:00). Fed IBKR events in
 * order (from a recording, or live from the recorder), it:
 *
 *  - prices every option expiring today from the settlement distribution
 *    (the part of the average already fixed, plus a random walk for the rest);
 *  - decides, for a BUY-ONLY cash account, which asks are cheap enough to buy:
 *    fair - ask - fee above a margin, one lot per option per day, within a
 *    daily premium budget. Fills are simulated at the displayed ask;
 *  - flags model-free buy-only arbitrage: a call at K1 and a put at K2 > K1
 *    pay at least K2 - K1 whatever happens, so asks summing below that (after
 *    fees) are riskless;
 *  - after 16:00 Paris rebuilds the EDSP from the index it saw and settles
 *    the day's trades.
 *
 * It never sends anything anywhere: decisions are records for a log. The same
 * class runs the replay (scripts/euronext-window-quotes.ts) and the live
 * shadow inside the recorder, so the two must agree.
 */

export interface WindowEngineConfig {
  rule: SettlementRule;
  /** Evaluate every this many ms. */
  stepMs: number;
  /** Start evaluating this many minutes before the averaging window opens. */
  startBeforeWindowMin: number;
  /** Realized volatility of the index over this lookback, from returns over volStepSec. */
  volLookbackMin: number;
  volStepSec: number;
  /** Multiplies the realized volatility (the window is livelier than the half hour before it). */
  volScale: number;
  /**
   * Time-of-day volatility profile (src/euronext/volProfile.ts). When set, the
   * realized rate is measured with the pattern taken out and the pattern is
   * put back over the time still to come; volScale then multiplies that.
   */
  volProfile?: VolProfile;
  /**
   * The profile is shaped by the 15:30 Paris US open. On days the US opens at
   * 14:30 Paris (clock-change weeks) it does not apply: plain realized
   * volatility times this scale is used instead.
   */
  volScaleNoProfile: number;
  /**
   * Session blend (sessionBlendFactor): with a full-day profile, the recent
   * rate is shrunk toward the session's since 09:05 Paris, keeping this weight
   * on the recent part. Only with volProfile. Ten years of CAC 40 minutes,
   * 1172 test days: the settlement model's log score improved in every
   * bucket from 25 to 1 minute before expiry (+0.007 to +0.014 per forecast).
   */
  sessionProfile?: VolProfile | undefined;
  sessionWeightRecent: number;
  /**
   * Price off the index future rather than the index. IBKR prints the AEX
   * index about every 6 s and the future leads it: on 2026-12-11 the index's
   * 15 s changes correlated 0.61 with the future's 10 s earlier and 0.31 with
   * its simultaneous ones, and both shadow buys that day were quotes the
   * future had already repriced. Spot = future mid - basis, the basis being
   * the median of (future mid - index) at the index prints of the last
   * basisWindowMin minutes. Not with a future that expires today (it then
   * converges to the settlement average, not to the index); the index is
   * used whenever the future has no sane two-sided quote.
   */
  futureSpot: boolean;
  basisWindowMin: number;
  /**
   * Buy only what is cheap under the market's own forward as well: the median
   * of K + call mid - put mid over the nearest well-quoted pairs (both
   * spreads together at most maxPairSpreadPts, at least minPairs pairs) moves
   * our distribution's mean there, and the lower of the two fair values must
   * still clear the edge. A directional disagreement with the market is not
   * the averaging edge we look for. AEX 2026-12-09 and -10: its forward sat
   * 0.14 points over the index both days, enough to make every near-money
   * put look cheap to us at 15:05 Paris (3 buys each day, both lost as the
   * index rose). Only where quotes are tight: the CAC 40's 7-point quotes give
   * no usable forward, and its stale quotes are the very thing to catch.
   */
  parityFilter?: { maxPairSpreadPts: number; minPairs: number } | undefined;
  /**
   * Hypothetical sells, for the margin decision only (a cash account cannot
   * sell, and nothing here ever places an order): credit verticals, i.e. sell
   * an option at its bid and buy the next quoted strike further out at its ask,
   * when the credit beats the spread's fair value (the higher of ours and the
   * one at the market's forward) by the same edge rule as buys. The loss is
   * capped at the strike gap minus the credit. Before the AEX window on
   * 2026-12-11 the money options were bid about 0.47 points over fair value.
   */
  shadowSells?: { maxPerDay: number; maxRiskEurPerDay: number } | undefined;
  /**
   * Near-certain buys only (the strong profile, meant for real money). On top
   * of the edge rule, the buy must still pay back its ask and fee with at least
   * `min` probability when our standard deviation is multiplied by `sdStress`
   * and the settlement mean is the least favourable of three: ours on the
   * future-implied spot, ours on the index itself, and the one at the
   * market's forward. What passes is a quote far out of line with the part of
   * the average already fixed (a market maker who stopped updating a strike:
   * CAC 40 dailies, 2026-12-09 and -10). What it drops is the small
   * disagreement with a tight market, which lost on the AEX (3 buys of 3 by
   * 2026-12-14). Arbitrage pairs need no model and are not affected.
   */
  winProb?: { min: number; sdStress: number } | undefined;
  tail: Tail;
  /** IBKR delivers each index publication a little after its nominal time: read samples this much later. */
  arrivalMs: number;
  /** All-in cost per lot (EUR): IBKR tiered + Euronext trade and clearing. */
  feePerLotEur: number;
  /** Buy when fair - ask - fee exceeds both of these (points, and a fraction of the ask). */
  edgeMinPts: number;
  edgeMinFrac: number;
  /** Don't buy asks above this (points): keeps one lot inside a small account. */
  maxAskPts: number;
  minAskSize: number;
  /** Model buys per day; arbitrage pairs have their own limit and are bought whole or not at all. */
  maxTradesPerDay: number;
  maxArbPairsPerDay: number;
  /** An arbitrage pair is bought only when it locks in at least this much (points, after fees). Default 0. */
  arbMinEdgePts?: number;
  maxPremiumEurPerDay: number;
}

/**
 * CAC 40 volatility profile, fitted on IBKR's 5-second history 2026-06-11 to
 * 2026-12-10 (126 days with the US open at 15:30 Paris): each 5-minute bucket's
 * pooled variance against 15:05-15:25. Out of sample (fit on the first 78
 * days, tested on the last 53) it kept the model calibrated through the whole
 * window (sd of z 0.86-1.03), where a constant x1.5 was too wide in the last
 * 10 minutes (0.72) and too narrow 25 minutes out (1.24).
 */
export const CAC40_VOL_PROFILE: VolProfile = {
  startsMin: [925, 930, 935, 940, 945, 950, 955, 960],
  levels: [1.047, 1.722, 1.616, 1.653, 1.504, 1.445, 1.329, 1.59],
};

export const CAC40_ENGINE_DEFAULTS: Omit<WindowEngineConfig, 'rule'> = {
  stepMs: 5_000,
  startBeforeWindowMin: 30,
  volLookbackMin: 25,
  volStepSec: 15,
  // With the profile: the scale chosen on the training days.
  volScale: 1.4,
  volProfile: CAC40_VOL_PROFILE,
  volScaleNoProfile: 1.0,
  sessionProfile: CAC40_DAY_PROFILE,
  sessionWeightRecent: 0.35,
  futureSpot: true,
  basisWindowMin: 30,
  shadowSells: { maxPerDay: 3, maxRiskEurPerDay: 1000 },
  tail: 't4',
  arrivalMs: 2_000,
  feePerLotEur: 1.23,
  edgeMinPts: 1,
  edgeMinFrac: 0.1,
  maxAskPts: 30,
  minAskSize: 1,
  maxTradesPerDay: 3,
  maxArbPairsPerDay: 2,
  maxPremiumEurPerDay: 300,
};

/**
 * AEX: EUR 100 per point, so the same euro thresholds are a tenth of the CAC 40's in points.
 * Fee: conservative. IBKR lists Dutch EUR index options at about EUR 0.90 a contract plus exchange fees
 * (EOE about EUR 0.31 + 0.05), i.e. about EUR 1.3; 2 leaves room until a real fill shows the total.
 */
/**
 * AEX volatility profile, same method and days as the CAC 40's. The US open
 * lands exactly at the start of the AEX window (15:30 Paris) and triples the
 * volatility; the window stays 2-2.5 times livelier than 15:05-15:25. Out of
 * sample (78 days fit, 53 tested) it beat a constant x1.5 in every bucket
 * (log score +0.08 to +0.30 per forecast, 4 of 5 significant) and kept sd of z
 * at 0.75-1.00, with scale 1 chosen on the training days.
 */
export const AEX_VOL_PROFILE: VolProfile = {
  startsMin: [925, 930, 935, 940, 945, 950, 955, 960],
  levels: [1.468, 3.157, 2.601, 2.506, 2.446, 2.274, 2.115, 1.933],
};

export const AEX_ENGINE_DEFAULTS: Omit<WindowEngineConfig, 'rule'> = {
  ...CAC40_ENGINE_DEFAULTS,
  volProfile: AEX_VOL_PROFILE,
  volScale: 1,
  // Ten years of AEX minutes (1172 test days): the session blend helped only in the last
  // 5 minutes and hurt 35-20 minutes out, where the window opens on the US open. Off.
  sessionProfile: undefined,
  parityFilter: { maxPairSpreadPts: 1, minPairs: 3 },
  feePerLotEur: 2,
  edgeMinPts: 0.1,
  maxAskPts: 3,
};

/**
 * The strong profile: what real money may act on (the owner's decision of
 * 2026-12-15: live trading from 2027-01-04, smallest size, strongest signals).
 * The same engine with the near-certainty rule on top: a model buy must win
 * with 95% probability at 1.5 times our standard deviation and the least
 * favourable mean, and clear twice the usual edge. Both numbers were fixed
 * before looking at what they select, as a statement of "near-certain", not
 * fitted to results. An arbitrage pair must lock in at least EUR 10 after fees.
 * Evaluated every second, since a stale quote can go at any moment; no
 * hypothetical sells. It runs next to the ordinary shadow as its own
 * stream (<stream>-strong), so the evidence of the ordinary one is unchanged.
 */
export const STRONG_WIN_PROB = { min: 0.95, sdStress: 1.5 } as const;

export const CAC40_STRONG_DEFAULTS: Omit<WindowEngineConfig, 'rule'> = {
  ...CAC40_ENGINE_DEFAULTS,
  stepMs: 1_000,
  winProb: STRONG_WIN_PROB,
  edgeMinPts: 2,
  arbMinEdgePts: 1,
  maxTradesPerDay: 2,
  shadowSells: undefined,
};

export const AEX_STRONG_DEFAULTS: Omit<WindowEngineConfig, 'rule'> = {
  ...AEX_ENGINE_DEFAULTS,
  stepMs: 1_000,
  winProb: STRONG_WIN_PROB,
  edgeMinPts: 0.2,
  arbMinEdgePts: 0.1,
  maxTradesPerDay: 2,
  shadowSells: undefined,
};

export interface QuoteState {
  bid: number;
  ask: number;
  bidSize: number;
  askSize: number;
  /** When the bid or ask last changed (ms): a quote left standing while the market moves is stale. */
  changedAt: number;
}

/** One evaluated two-sided quote (for analysis). */
export interface EngineSample {
  t: number;
  conId: number;
  right: 'C' | 'P';
  strike: number;
  q: QuoteState;
  fair: number;
  /** The spot the model used (future-implied or index) and the index itself. */
  spot: number;
  index: number;
  mean: number;
  sd: number;
  knownFraction: number;
}

export interface EngineTrade {
  t: number;
  conId: number;
  localSymbol: string;
  right: 'C' | 'P';
  strike: number;
  ask: number;
  askSize: number;
  bid: number;
  fair: number;
  probItm: number;
  edgePts: number;
  knownFraction: number;
  spot: number;
  index: number;
  spotSource: 'future' | 'index';
  mean: number;
  sd: number;
  reason: 'model' | 'arbitrage';
  /** How long the quote had stood unchanged, and how far the index moved meanwhile (the stale-quote signature). */
  quoteAgeSec: number;
  indexMoveSinceQuote: number;
  /** With `winProb` only: the stressed probability that the payoff covers the ask and the fee. */
  winProb?: number;
  /** Arbitrage legs only: our value of the leg. The leg further under its value is the stale one. */
  value?: number;
  /** Arbitrage legs only: the pair's other leg (its conId), bought at the same step or held already. */
  pairWith?: number;
}

export type EngineRecord =
  | ({ kind: 'trade'; date: string } & EngineTrade)
  | {
      kind: 'arbitrage';
      t: number;
      date: string;
      call: { conId: number; strike: number; ask: number };
      put: { conId: number; strike: number; ask: number };
      costPts: number;
      floorPts: number;
    }
  | ({ kind: 'sellSpread'; date: string } & EngineSellSpread)
  | {
      kind: 'result';
      t: number;
      date: string;
      symbol: string;
      edsp: number | undefined;
      ticksMissing: number;
      samples: number;
      trades: Array<{ localSymbol: string; right: 'C' | 'P'; strike: number; ask: number; payoff: number; pnlEur: number; reason: string }>;
      pnlEur: number;
      multiplier: number;
      /** Hypothetical credit spreads (shadowSells): never allowed in the cash account. */
      sellSpreads?: Array<{ short: string; long: string; credit: number; payoff: number; pnlEur: number; maxLossEur: number }>;
      sellPnlEur?: number;
    };

/** A hypothetical credit vertical: short `short` at its bid, long `long` (further out) at its ask. */
export interface EngineSellSpread {
  t: number;
  right: 'C' | 'P';
  short: { conId: number; localSymbol: string; strike: number; bid: number; bidSize: number };
  long: { conId: number; localSymbol: string; strike: number; ask: number; askSize: number };
  credit: number;
  fair: number;
  edgePts: number;
  width: number;
  maxLossEur: number;
  knownFraction: number;
  spot: number;
  index: number;
}

export class WindowEngine {
  private readonly specs = new Map<number, IbContractSpec>();
  private readonly quotes = new Map<number, QuoteState>();
  private readonly h = new IndexHistory(12 * 3_600_000, 60_000);
  private indexConId: number | undefined;
  /** The future priced off (futureSpot), and (time, future mid - index) at recent index prints. */
  private futConId: number | undefined;
  private basis: Array<[number, number]> = [];
  /** Contracts subscribed right now (from the recorder's `tracking` events); quotes of others are stale. */
  private tracked: Set<number> | undefined;
  private date = '';
  /** Today's volatility profile, or undefined when it doesn't apply (US opening at 14:30 Paris). */
  private profileToday: VolProfile | undefined;
  private expiry = 0;
  private sessionStart = 0;
  private nextEval = 0;
  private options: IbContractSpec[] = [];
  private trades: EngineTrade[] = [];
  private sellSpreads: EngineSellSpread[] = [];
  private arbPairs = 0;
  private soldShort = new Set<number>();
  private sellRiskEur = 0;
  private bought = new Set<number>();
  /** Options that are a leg of a bought arbitrage pair: each hedges one pair only. */
  private paired = new Set<number>();
  private arbSeen = new Set<string>();
  private premiumEur = 0;
  private samples = 0;
  private settled = false;
  /** sessionBlend: the last session-blend factor applied (1 = none yet). */
  readonly stats = { events: 0, evaluations: 0, trades: 0, arbitrage: 0, results: 0, sessionBlend: 1, futureEvals: 0, parityEvals: 0, sellSpreads: 0 };

  constructor(
    private readonly symbol: string,
    private readonly cfg: WindowEngineConfig,
    private readonly emit: (rec: EngineRecord) => void,
    private readonly onSample?: (s: EngineSample) => void,
  ) {}

  onEvent(ev: IbkrEvent): void {
    this.stats.events++;
    // Evaluate at every step boundary passed, with the state as it was before this event.
    if (this.expiry > 0) this.advance(ev.recv);
    switch (ev.type) {
      case 'contracts':
        for (const s of ev.specs) {
          this.specs.set(s.conId, s);
          if (s.secType === 'IND') this.indexConId = s.conId;
        }
        this.refreshDay(ev.recv);
        break;
      case 'tracking': {
        this.tracked = new Set(ev.conIds);
        for (const id of [...this.quotes.keys()]) if (!this.tracked.has(id)) this.quotes.delete(id);
        this.refreshDay(ev.recv);
        break;
      }
      case 'snapshot':
        if (ev.conId === this.indexConId && (ev.fields['LAST'] ?? 0) > 0) this.onIndex(ev.recv, ev.fields['LAST']!);
        else this.applyQuote(ev.conId, ev.fields, ev.recv);
        break;
      case 'tick':
        if (ev.conId === this.indexConId) {
          if (ev.f === 'LAST' && ev.v > 0) this.onIndex(ev.recv, ev.v);
        } else this.applyQuote(ev.conId, { [ev.f]: ev.v }, ev.recv);
        break;
      case 'feedStatus':
        if (!ev.connected) {
          // Quotes die with the connection; fresh subscriptions bring new ones.
          this.h.onBreak(ev.recv);
          this.quotes.clear();
        }
        break;
      default:
        break;
    }
  }

  /** Settle the day if its expiry has passed (call on a timer when no events arrive). */
  advance(now: number): void {
    while (this.expiry > 0 && this.nextEval <= now && this.nextEval < this.expiry) {
      this.evaluate(this.nextEval);
      this.nextEval += this.cfg.stepMs;
    }
    if (this.expiry > 0 && !this.settled && now >= this.expiry + this.cfg.arrivalMs + 1_000) this.settle(now);
  }

  get trackedDate(): string {
    return this.date;
  }

  private onIndex(t: number, v: number): void {
    this.h.add(t, v);
    const m = this.futureMid();
    if (m === undefined) return;
    this.basis.push([t, m - v]);
    const cutoff = t - this.cfg.basisWindowMin * 60_000;
    let drop = 0;
    while (drop < this.basis.length && this.basis[drop]![0] < cutoff) drop++;
    if (drop > 0 || this.basis.length > 5_000) this.basis.splice(0, Math.max(drop, this.basis.length - 5_000));
  }

  /** The tracked future's mid, when it has a sane two-sided quote. */
  private futureMid(): number | undefined {
    if (this.futConId === undefined) return undefined;
    const q = this.quotes.get(this.futConId);
    if (!q || !(q.bid > 0) || !(q.ask > q.bid)) return undefined;
    const mid = (q.bid + q.ask) / 2;
    return q.ask - q.bid <= 0.001 * mid ? mid : undefined;
  }

  /** Future-implied spot and its variance (from the basis scatter), or undefined to use the index. */
  private futureSpotNow(): { spot: number; var: number } | undefined {
    if (!this.cfg.futureSpot || this.basis.length < 10) return undefined;
    const m = this.futureMid();
    if (m === undefined) return undefined;
    const xs = this.basis.map((b) => b[1]).sort((a, b) => a - b);
    const med = xs[xs.length >> 1]!;
    const mad = [...xs.map((x) => Math.abs(x - med))].sort((a, b) => a - b)[xs.length >> 1]!;
    return { spot: m - med, var: (1.4826 * mad) ** 2 };
  }

  /** The front future among the tracked contracts, skipping one that expires today. */
  private pickFuture(yyyymmdd: string): void {
    let best: IbContractSpec | undefined;
    for (const s of this.specs.values()) {
      if (s.secType !== 'FUT' || !s.expiry || s.expiry <= yyyymmdd || (this.tracked && !this.tracked.has(s.conId))) continue;
      if (!best || s.expiry < best.expiry!) best = s;
    }
    if (best?.conId !== this.futConId) {
      this.futConId = best?.conId;
      this.basis = [];
    }
  }

  private applyQuote(conId: number, fields: Record<string, number>, recv: number): void {
    if (!this.specs.has(conId) || (this.tracked && !this.tracked.has(conId))) return;
    const q = this.quotes.get(conId) ?? { bid: -1, ask: -1, bidSize: 0, askSize: 0, changedAt: recv };
    if ((fields['BID'] !== undefined && fields['BID'] !== q.bid) || (fields['ASK'] !== undefined && fields['ASK'] !== q.ask)) q.changedAt = recv;
    if (fields['BID'] !== undefined) q.bid = fields['BID'];
    if (fields['ASK'] !== undefined) q.ask = fields['ASK'];
    if (fields['BID_SIZE'] !== undefined) q.bidSize = fields['BID_SIZE'];
    if (fields['ASK_SIZE'] !== undefined) q.askSize = fields['ASK_SIZE'];
    this.quotes.set(conId, q);
  }

  /** Track the options expiring on the current Paris date. */
  private refreshDay(now: number): void {
    const date = parisFields(now).date;
    const yyyymmdd = date.replace(/-/g, '');
    if (date !== this.date) {
      this.date = date;
      this.profileToday = this.cfg.volProfile && usOpenParisMin(date) === 15 * 60 + 30 ? this.cfg.volProfile : undefined;
      this.expiry = parisTime(date, 16, 0);
      this.sessionStart = parisTime(date, 9, 5);
      this.nextEval = this.expiry - (this.cfg.rule.windowSec / 60 + this.cfg.startBeforeWindowMin) * 60_000;
      this.trades = [];
      this.sellSpreads = [];
      this.arbPairs = 0;
      this.soldShort = new Set();
      this.sellRiskEur = 0;
      this.bought = new Set();
      this.paired = new Set();
      this.arbSeen = new Set();
      this.premiumEur = 0;
      this.samples = 0;
      this.settled = now > this.expiry;
    }
    this.options = [...this.specs.values()].filter(
      (s) => s.secType === 'OPT' && s.expiry === yyyymmdd && s.strike !== undefined && s.right !== undefined && (!this.tracked || this.tracked.has(s.conId)),
    );
    this.pickFuture(yyyymmdd);
    if (this.nextEval < now) this.nextEval = Math.ceil(now / this.cfg.stepMs) * this.cfg.stepMs;
  }

  private evaluate(t: number): void {
    if (!this.options.length) return;
    const c = this.cfg;
    const index = this.h.valueAt(t);
    const fs = index === undefined ? undefined : this.futureSpotNow();
    const spot = fs?.spot ?? index;
    const spotSource = fs ? 'future' : 'index';
    const p = this.profileToday;
    let varRate = p
      ? deseasonalizedVarianceRate(this.h, p, t, c.volLookbackMin * 60_000, c.volStepSec * 1000)
      : this.h.varianceRate(t, c.volLookbackMin * 60_000, c.volStepSec * 1000);
    if (p && c.sessionProfile && varRate !== undefined) {
      const k = sessionBlendFactor(this.h, c.sessionProfile, t, this.sessionStart, c.volLookbackMin * 60_000, c.sessionWeightRecent);
      if (k !== undefined) {
        varRate *= k;
        this.stats.sessionBlend = k;
      }
    }
    if (spot === undefined || index === undefined || varRate === undefined || !(varRate > 0)) return;
    const dist = (spotNow: number) =>
      settlementDistribution({
        nowMs: t,
        expiryMs: this.expiry,
        windowSec: c.rule.windowSec,
        tickSec: c.rule.tickSec,
        align: c.rule.align,
        sampleDelayMs: c.arrivalMs,
        indexAt: (x) => this.h.valueAt(x),
        spotNow,
        spotNowVar: fs?.var ?? 0,
        sigma: Math.sqrt(varRate!) * (p ? c.volScale : c.volScaleNoProfile),
        ...(p ? { volProfile: (x: number) => profileAt(p, x) } : {}),
        basisSd: 0.01,
        tail: c.tail,
      });
    const d = dist(spot);
    if (!d.ok) return;
    this.stats.evaluations++;
    if (fs) this.stats.futureEvals++;
    const dMarket = c.parityFilter ? this.parityDistribution(d, spot, dist) : undefined;
    if (dMarket) this.stats.parityEvals++;
    // winProb: the candidates for the least favourable mean (ours, ours on the index itself, the market's).
    const stress: SettlementDistribution[] = [d];
    if (c.winProb) {
      const dIndex = fs ? dist(index) : undefined;
      if (dIndex?.ok) stress.push(dIndex);
      if (dMarket) stress.push(dMarket);
    }
    const mult = this.options[0]!.multiplier || 10;
    const feePts = c.feePerLotEur / mult;
    const live: Array<{ s: IbContractSpec; q: QuoteState }> = [];
    for (const s of this.options) {
      const q = this.quotes.get(s.conId);
      if (!q || !(q.ask > 0)) continue;
      live.push({ s, q });
      const v = optionValue(d, s.strike!, s.right === 'C' ? 'call' : 'put', 'linear', 1000);
      // With the parity filter, the buy must clear the edge at the lower of our value and the one at the market's forward.
      const vBuy = dMarket ? Math.min(v.value, optionValue(dMarket, s.strike!, s.right === 'C' ? 'call' : 'put', 'linear', 1000).value) : v.value;
      if (q.bid > 0 && q.ask >= q.bid) {
        this.samples++;
        this.onSample?.({ t, conId: s.conId, right: s.right!, strike: s.strike!, q: { ...q }, fair: v.value, spot, index, mean: d.mean, sd: d.sd, knownFraction: d.knownFraction });
      }
      const edge = vBuy - q.ask - feePts;
      if (edge > c.edgeMinPts && edge > c.edgeMinFrac * q.ask) {
        const win = c.winProb ? winProbability(s.right!, s.strike!, q.ask, feePts, stress, c.winProb.sdStress) : undefined;
        if (win !== undefined && !(win >= c.winProb!.min)) continue;
        this.tryBuy({
          t,
          conId: s.conId,
          localSymbol: s.localSymbol,
          right: s.right!,
          strike: s.strike!,
          ask: q.ask,
          askSize: q.askSize,
          bid: q.bid,
          fair: vBuy,
          probItm: v.probItm,
          edgePts: edge,
          knownFraction: d.knownFraction,
          spot,
          index,
          spotSource,
          mean: d.mean,
          sd: d.sd,
          reason: 'model',
          ...this.staleness(q, t, index),
          ...(win !== undefined ? { winProb: win } : {}),
        });
      }
    }
    this.scanArbitrage(t, live, feePts, d, { spot, index, spotSource });
    if (c.shadowSells) this.scanSellSpreads(t, live, feePts, mult, d, dMarket, { spot, index });
  }

  /**
   * Our distribution moved to the market's forward (put-call parity on the
   * nearest well-quoted pairs), or undefined when there are too few pairs or
   * almost all of the average is fixed already.
   */
  private parityDistribution(d: SettlementDistribution, spot: number, dist: (spotNow: number) => SettlementResult): SettlementDistribution | undefined {
    const f = this.cfg.parityFilter!;
    const byStrike = new Map<number, { c?: QuoteState; p?: QuoteState }>();
    for (const s of this.options) {
      const q = this.quotes.get(s.conId);
      if (!q || !(q.bid > 0) || !(q.ask > q.bid)) continue;
      const e = byStrike.get(s.strike!) ?? {};
      if (s.right === 'C') e.c = q;
      else e.p = q;
      byStrike.set(s.strike!, e);
    }
    const pairs = [...byStrike.entries()]
      .filter(([, e]) => e.c && e.p && e.c.ask - e.c.bid + (e.p.ask - e.p.bid) <= f.maxPairSpreadPts)
      .sort((a, b) => Math.abs(a[0] - d.mean) - Math.abs(b[0] - d.mean))
      .slice(0, 5);
    const unknown = 1 - d.knownFraction;
    if (pairs.length < f.minPairs || unknown < 0.05) return undefined;
    const fwds = pairs.map(([k, e]) => k + (e.c!.bid + e.c!.ask) / 2 - (e.p!.bid + e.p!.ask) / 2).sort((a, b) => a - b);
    const offset = fwds[fwds.length >> 1]! - d.mean;
    const moved = dist(spot + offset / unknown);
    return moved.ok ? moved : undefined;
  }

  /** Hypothetical credit verticals (shadowSells), conservative on fair value; recorded, never traded. */
  private scanSellSpreads(
    t: number,
    live: Array<{ s: IbContractSpec; q: QuoteState }>,
    feePts: number,
    mult: number,
    d: SettlementDistribution,
    dMarket: SettlementDistribution | undefined,
    at: { spot: number; index: number },
  ): void {
    const c = this.cfg;
    const lim = c.shadowSells!;
    const value = (dist: SettlementDistribution, x: IbContractSpec) => optionValue(dist, x.strike!, x.right === 'C' ? 'call' : 'put', 'linear', 1000).value;
    for (const right of ['C', 'P'] as const) {
      // Strikes in the direction of "further out": up for calls, down for puts.
      const side = live.filter((x) => x.s.right === right).sort((a, b) => (right === 'C' ? a.s.strike! - b.s.strike! : b.s.strike! - a.s.strike!));
      for (let i = 0; i < side.length; i++) {
        const sh = side[i]!;
        if (!(sh.q.bid > 0) || sh.q.bidSize < c.minAskSize || this.soldShort.has(sh.s.conId)) continue;
        const lg = side.slice(i + 1).find((x) => x.q.ask > 0 && x.q.askSize >= c.minAskSize);
        if (!lg) continue;
        const credit = sh.q.bid - lg.q.ask;
        if (!(credit > 0)) continue;
        const fairOurs = value(d, sh.s) - value(d, lg.s);
        const fair = dMarket ? Math.max(fairOurs, value(dMarket, sh.s) - value(dMarket, lg.s)) : fairOurs;
        const edge = credit - fair - 2 * feePts;
        if (!(edge > c.edgeMinPts && edge > c.edgeMinFrac * credit)) continue;
        const width = Math.abs(lg.s.strike! - sh.s.strike!);
        const maxLossEur = (width - credit) * mult + 2 * c.feePerLotEur;
        if (this.sellSpreads.length >= lim.maxPerDay || this.sellRiskEur + maxLossEur > lim.maxRiskEurPerDay) return;
        this.soldShort.add(sh.s.conId);
        this.sellRiskEur += maxLossEur;
        const rec: EngineSellSpread = {
          t,
          right,
          short: { conId: sh.s.conId, localSymbol: sh.s.localSymbol, strike: sh.s.strike!, bid: sh.q.bid, bidSize: sh.q.bidSize },
          long: { conId: lg.s.conId, localSymbol: lg.s.localSymbol, strike: lg.s.strike!, ask: lg.q.ask, askSize: lg.q.askSize },
          credit,
          fair,
          edgePts: edge,
          width,
          maxLossEur,
          knownFraction: d.knownFraction,
          ...at,
        };
        this.sellSpreads.push(rec);
        this.stats.sellSpreads++;
        this.emit({ kind: 'sellSpread', date: this.date, ...rec });
      }
    }
  }

  /** Call K1 + put K2 (K2 > K1) pays at least K2 - K1: asks below that, after fees, are riskless. */
  private scanArbitrage(
    t: number,
    live: Array<{ s: IbContractSpec; q: QuoteState }>,
    feePts: number,
    d: SettlementDistribution,
    at: { spot: number; index: number; spotSource: 'future' | 'index' },
  ): void {
    const calls = live.filter((x) => x.s.right === 'C' && x.q.askSize >= this.cfg.minAskSize);
    const puts = live.filter((x) => x.s.right === 'P' && x.q.askSize >= this.cfg.minAskSize);
    for (const c of calls) {
      for (const p of puts) {
        const floor = p.s.strike! - c.s.strike!;
        if (!(floor > 0)) continue;
        const cost = c.q.ask + p.q.ask + 2 * feePts;
        if (cost >= floor) continue;
        const key = `${c.s.conId}:${p.s.conId}`;
        // Written down once; whether to buy is looked at again at every step, since a pair
        // first seen too thin (or over a limit) can widen while a stale leg stays put.
        if (!this.arbSeen.has(key)) {
          this.arbSeen.add(key);
          this.stats.arbitrage++;
          this.emit({ kind: 'arbitrage', t, date: this.date, call: { conId: c.s.conId, strike: c.s.strike!, ask: c.q.ask }, put: { conId: p.s.conId, strike: p.s.strike!, ask: p.q.ask }, costPts: cost, floorPts: floor });
        }
        if (floor - cost < (this.cfg.arbMinEdgePts ?? 0)) continue;
        // Bought whole or not at all: a half-bought pair is an unhedged bet. A leg already held
        // completes it, but only once: a leg that hedges one pair cannot hedge a second.
        const legs = [c, p].filter((x) => !this.bought.has(x.s.conId));
        if ([c, p].some((x) => this.paired.has(x.s.conId))) continue;
        if (!legs.length || this.arbPairs >= this.cfg.maxArbPairsPerDay || legs.some((x) => x.q.ask > this.cfg.maxAskPts)) continue;
        const buys: EngineTrade[] = legs.map((x) => ({
          t,
          conId: x.s.conId,
          localSymbol: x.s.localSymbol,
          right: x.s.right!,
          strike: x.s.strike!,
          ask: x.q.ask,
          askSize: x.q.askSize,
          bid: x.q.bid,
          fair: NaN,
          probItm: NaN,
          edgePts: (floor - cost) / 2,
          knownFraction: d.knownFraction,
          ...at,
          mean: d.mean,
          sd: d.sd,
          reason: 'arbitrage',
          ...this.staleness(x.q, t, at.index),
          value: optionValue(d, x.s.strike!, x.s.right === 'C' ? 'call' : 'put', 'linear', 1000).value,
          pairWith: (x === c ? p : c).s.conId,
        }));
        const total = buys.reduce((a, tr) => a + this.costEur(tr), 0);
        if (this.premiumEur + total > this.cfg.maxPremiumEurPerDay) continue;
        this.arbPairs++;
        this.paired.add(c.s.conId);
        this.paired.add(p.s.conId);
        for (const tr of buys) this.recordBuy(tr);
      }
    }
  }

  private staleness(q: QuoteState, t: number, index: number): { quoteAgeSec: number; indexMoveSinceQuote: number } {
    const then = this.h.valueAt(q.changedAt);
    return { quoteAgeSec: Math.max(0, (t - q.changedAt) / 1000), indexMoveSinceQuote: then === undefined ? NaN : index - then };
  }

  private costEur(tr: EngineTrade): number {
    return tr.ask * (this.specs.get(tr.conId)?.multiplier || 10) + this.cfg.feePerLotEur;
  }

  private tryBuy(tr: EngineTrade): void {
    const c = this.cfg;
    if (this.bought.has(tr.conId) || tr.askSize < c.minAskSize || tr.ask > c.maxAskPts) return;
    if (this.trades.filter((x) => x.reason === 'model').length >= c.maxTradesPerDay) return;
    if (this.premiumEur + this.costEur(tr) > c.maxPremiumEurPerDay) return;
    this.recordBuy(tr);
  }

  private recordBuy(tr: EngineTrade): void {
    this.bought.add(tr.conId);
    this.premiumEur += this.costEur(tr);
    this.trades.push(tr);
    this.stats.trades++;
    this.emit({ kind: 'trade', date: this.date, ...tr });
  }

  private settle(now: number): void {
    this.settled = true;
    // No option of this market expires today (a weekend or holiday): no day to score.
    if (this.options.length === 0 && this.trades.length === 0) return;
    const r = this.cfg.rule;
    const vals = settlementTicks(this.expiry, r.windowSec, r.tickSec, r.align).map((t) => this.h.valueAt(t + this.cfg.arrivalMs));
    const missing = vals.filter((v) => v === undefined).length;
    const edsp = missing === 0 ? Math.round(((vals as number[]).reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : undefined;
    const mult = this.options[0]?.multiplier || 10;
    const trades = this.trades.map((tr) => {
      const payoff = edsp === undefined ? NaN : tr.right === 'C' ? Math.max(edsp - tr.strike, 0) : Math.max(tr.strike - edsp, 0);
      return { localSymbol: tr.localSymbol, right: tr.right, strike: tr.strike, ask: tr.ask, payoff, pnlEur: (payoff - tr.ask) * mult - this.cfg.feePerLotEur, reason: tr.reason };
    });
    const pay = (right: 'C' | 'P', k: number) => (edsp === undefined ? NaN : right === 'C' ? Math.max(edsp - k, 0) : Math.max(k - edsp, 0));
    const sellSpreads = this.sellSpreads.map((sp) => {
      const payoff = pay(sp.right, sp.short.strike) - pay(sp.right, sp.long.strike);
      return { short: sp.short.localSymbol, long: sp.long.localSymbol, credit: sp.credit, payoff, pnlEur: (sp.credit - payoff) * mult - 2 * this.cfg.feePerLotEur, maxLossEur: sp.maxLossEur };
    });
    this.stats.results++;
    this.emit({
      kind: 'result',
      t: now,
      date: this.date,
      symbol: this.symbol,
      edsp,
      ticksMissing: missing,
      samples: this.samples,
      trades,
      pnlEur: trades.reduce((a, b) => a + b.pnlEur, 0),
      multiplier: mult,
      sellSpreads,
      sellPnlEur: sellSpreads.reduce((a, b) => a + b.pnlEur, 0),
    });
  }
}

/**
 * Probability that an option bought at `ask` pays back the ask and the fee
 * (points), taking the least favourable of the given settlement distributions,
 * each with its standard deviation multiplied by `sdStress`.
 */
export function winProbability(right: 'C' | 'P', strike: number, ask: number, feePts: number, ds: Array<{ mean: number; sd: number; tail: Tail }>, sdStress: number): number {
  const breakeven = right === 'C' ? strike + ask + feePts : strike - ask - feePts;
  let worst = 1;
  for (const d of ds) {
    const sd = d.sd * sdStress;
    const below = sd > 0 ? unitCdf((breakeven - d.mean) / sd, d.tail) : d.mean < breakeven ? 1 : 0;
    worst = Math.min(worst, right === 'C' ? 1 - below : below);
  }
  return worst;
}

/** Settlement payoff of a trade at a given EDSP, in EUR after fees. */
export function tradePnlEur(tr: { right: 'C' | 'P'; strike: number; ask: number }, edsp: number, multiplier: number, feePerLotEur: number): number {
  const payoff = tr.right === 'C' ? Math.max(edsp - tr.strike, 0) : Math.max(tr.strike - edsp, 0);
  return (payoff - tr.ask) * multiplier - feePerLotEur;
}
