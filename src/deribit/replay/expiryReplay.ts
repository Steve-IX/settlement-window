import { IndexHistory } from '../indexHistory.js';
import { parseOptionName } from '../instrumentName.js';
import {
  DERIBIT_SETTLEMENT,
  optionValue,
  settlementDistribution,
  settlementTicks,
  type Payout,
  type Tail,
} from '../model/settlementPricing.js';
import { deliveryDate } from '../settlement.js';
import type { Currency, DeribitEvent, OptionSpec } from '../types.js';
import { DERIBIT_OPTION_FEES, deliveryFee, deliveryRate, tradeFee, type OptionFees } from './fees.js';
import { OptionBook, type Taken } from './optionBook.js';

/**
 * Replays a Deribit recording through the settlement-average model.
 *
 * Events are applied in arrival order, so at every moment the replay knows
 * exactly what the recorder knew: the index prints received so far, and every
 * option book rebuilt from its snapshot and changes. On a decision grid
 * (default every second, 07:30-07:55 before each 08:00 expiry: Deribit's
 * makers pull their quotes at 07:55) it prices every option of the expiring
 * series with the model, and:
 *
 * - Takers, one per latency: when the model value beats the best quote by
 *   more than the fees (and `minEdgeUsd`), an order is sent that arrives
 *   `latency` ms later and fills only against what is in the book then, up to
 *   its limit. A resting quote can be taken once (it counts again only after
 *   it is requoted), and after each order the instrument and side rest for
 *   `cooldownSec`.
 * - A maker: where the model leaves room after fees, it improves the best bid
 *   or ask by one tick, refreshing every decision. A taker trade printing on
 *   that side while the quote is live fills it, at the quote's price. This is
 *   an UPPER BOUND: it assumes every such taker would have traded with us.
 *   The fill still carries its adverse selection: positions are held to
 *   settlement.
 * - Samples: bid, ask, Deribit's mark, the model value and a naive value (the
 *   index at 08:00 instead of the average), and for each option near the money
 *   the settlement spread its bid, mid, ask and mark imply.
 *
 * Once the delivery price is known (from the recording, or rebuilt from the
 * index by Deribit's rule) every trade and sample is scored against it.
 */
export interface ReplayConfig {
  /** Decisions from this many minutes before expiry ... */
  fromMin: number;
  /** ... to this many (Deribit's market makers pull quotes 5 minutes before expiry). */
  toMin: number;
  /** Decision grid (ms). */
  stepMs: number;
  /** Taker order latencies to simulate (ms); each is a separate trader with its own positions. */
  latenciesMs: number[];
  /** Maker quote latency (ms); negative disables the maker. */
  makerLatencyMs: number;
  /** Edge required after fees, USD per contract. */
  minEdgeUsd: number;
  /** Contracts per order, and the most held per instrument (long or short). */
  orderSize: number;
  maxPosition: number;
  /** After an order, the same instrument and side wait this long (s). */
  cooldownSec: number;
  /** Realized volatility of the index: lookback (min) and return interval (s). */
  volLookbackMin: number;
  volStepSec: number;
  /**
   * Multiplies the measured volatility. Calibrated on 2025-12..2026-12
   * (pnpm deribit:history calibrate): Deribit's index is an average of
   * exchanges, so 10 s returns understate its variance by ~25% (60-120 s
   * returns do not), and the settlement window is more volatile than the half
   * hour before it on average. Best log score: 60 s returns, t4 tails, x1.1
   * (ETH) to x1.2 (BTC).
   */
  volScale: number;
  tail: Tail;
  /** Noise between our index prints and Deribit's samples (USD). */
  basisSd: number;
  /** Market-versus-model samples every this many seconds. */
  sampleEverySec: number;
  /** Options within this many naive sds of the mean count as "in play" for the spread samples. */
  inPlayNaiveSd: number;
  fees: OptionFees;
  /**
   * A silence longer than this (ms) in the recording breaks the index (it may
   * have moved unseen) and suspends the books until a change proves nothing
   * was missed.
   */
  maxSilenceMs: number;
  /**
   * The last index print still holds this long (s). Deribit publishes the
   * index only when it changes: in 2019-2021 BTC could go 10-20 s and ETH over
   * a minute without a print while the feed was up. Disconnects are explicit
   * events, so this is only the backstop.
   */
  indexStaleSec: number;
}

/**
 * Event types a replay must be given; the rest of a recording (leads,
 * rankings, perp) can be skipped unparsed. Deribit's running estimate
 * (`expiryEst`, every 1-4 s) is unused by the model but needed: any event
 * shows the feed was alive, and on older days, with the index printing only
 * every few seconds, leaving it out looks like a silence and breaks the index.
 */
export const REPLAY_INPUT_TYPES: ReadonlySet<string> = new Set<DeribitEvent['type']>([
  'index',
  'expiryEst',
  'book',
  'bookGap',
  'tracking',
  'trade',
  'marks',
  'instruments',
  'delivery',
  'feedStatus',
  'clock',
]);

export const DEFAULT_REPLAY_CONFIG: ReplayConfig = {
  fromMin: 30,
  toMin: 5,
  stepMs: 1000,
  latenciesMs: [0, 50, 250],
  makerLatencyMs: 50,
  minEdgeUsd: 0,
  orderSize: 1,
  maxPosition: 5,
  cooldownSec: 10,
  volLookbackMin: 60,
  volStepSec: 60,
  volScale: 1.15,
  tail: 't4',
  basisSd: 0.02,
  sampleEverySec: 30,
  inPlayNaiveSd: 3,
  fees: DERIBIT_OPTION_FEES,
  maxSilenceMs: 5000,
  indexStaleSec: 60,
};

/** One option quote against the model at a sample time. Prices in the option's unit per contract. */
export interface QuoteSample {
  t: number;
  minutesLeft: number;
  instrument: string;
  strike: number;
  optionType: 'call' | 'put';
  bid: number;
  ask: number;
  mark: number | undefined;
  model: number;
  naive: number;
  probItm: number;
  probItmNaive: number;
  /** Model mean and spread of the delivery price (USD), and the naive spread. */
  mean: number;
  sd: number;
  naiveSd: number;
  knownFraction: number;
  /** Filled in once the delivery price is known. */
  payoff?: number;
}

/** The settlement spread (USD) one option's prices imply, next to the model's. */
export interface SpreadSample {
  t: number;
  minutesLeft: number;
  instrument: string;
  strike: number;
  mean: number;
  modelSd: number;
  naiveSd: number;
  bidSd: number | undefined;
  midSd: number | undefined;
  askSd: number | undefined;
  markSd: number | undefined;
}

export type Role = 'taker' | 'maker';

export interface SimTrade {
  role: Role;
  latencyMs: number;
  expiry: number;
  decidedAt: number;
  instrument: string;
  strike: number;
  optionType: 'call' | 'put';
  side: 'buy' | 'sell';
  amount: number;
  /** Average fill price (option unit per contract) and total trading fee. */
  price: number;
  fee: number;
  /** Model value and expected edge (USD per contract) when the order was sent. */
  model: number;
  edgeUsd: number;
  /** Filled in at settlement: payoff per contract, P&L after all fees (option unit and USD). */
  payoff?: number;
  pnlCoin?: number;
  pnlUsd?: number;
}

export interface TraderStats {
  role: Role;
  latencyMs: number;
  /** Taker: orders sent. Maker: quote-seconds posted. */
  orders: number;
  /** Taker orders that found nothing at their limit when they arrived. */
  missed: number;
  partial: number;
}

export interface ExpiryResult {
  currency: Currency;
  expiry: number;
  date: string;
  delivery: number | undefined;
  deliverySource: 'official' | 'rebuilt' | 'missing';
  /** The recording ended (or began) inside the decision window. */
  partial: boolean;
  evaluations: number;
  /** Decision times skipped, by reason. */
  skipped: Record<string, number>;
  quotes: QuoteSample[];
  spreads: SpreadSample[];
  trades: SimTrade[];
  traders: TraderStats[];
}

interface Instrument {
  name: string;
  expiry: number;
  strike: number;
  optionType: 'call' | 'put';
  payout: Payout;
  tickSize: number;
  tickSizeSteps: [number, number][];
}

interface Order {
  at: number;
  decidedAt: number;
  expiry: number;
  inst: Instrument;
  side: 'buy' | 'sell';
  amount: number;
  limit: number;
  model: number;
  edgeUsd: number;
}

interface MakerQuote {
  inst: Instrument;
  expiry: number;
  side: 'buy' | 'sell';
  price: number;
  /** Contracts still unfilled. */
  amount: number;
  from: number;
  to: number;
  decidedAt: number;
  model: number;
  edgeUsd: number;
}

abstract class Trader {
  readonly position = new Map<string, number>();
  readonly trades: SimTrade[] = [];
  readonly stats = new Map<number, TraderStats>(); // per expiry
  constructor(
    readonly role: Role,
    readonly latencyMs: number,
  ) {}

  statsFor(expiry: number): TraderStats {
    let s = this.stats.get(expiry);
    if (!s) {
      s = { role: this.role, latencyMs: this.latencyMs, orders: 0, missed: 0, partial: 0 };
      this.stats.set(expiry, s);
    }
    return s;
  }

  /** Contracts that can still be added on this side within the position limit. */
  room(name: string, side: 'buy' | 'sell', maxPosition: number): number {
    const pos = this.position.get(name) ?? 0;
    return side === 'buy' ? maxPosition - pos : maxPosition + pos;
  }

  move(name: string, side: 'buy' | 'sell', amount: number): void {
    this.position.set(name, (this.position.get(name) ?? 0) + (side === 'buy' ? amount : -amount));
  }
}

class Taker extends Trader {
  readonly taken: Taken = new Map();
  readonly pending: Order[] = [];
  readonly lastOrder = new Map<string, number>();
  constructor(latencyMs: number) {
    super('taker', latencyMs);
  }
}

class Maker extends Trader {
  readonly quotes = new Map<string, MakerQuote>();
  constructor(latencyMs: number) {
    super('maker', latencyMs);
  }
}

/** An order a simulated taker decided to send (it reaches the book `latencyMs` later). */
export interface OrderIntent {
  role: 'taker';
  latencyMs: number;
  /** Server time of the decision, and when the order reaches the book. */
  decidedAt: number;
  sendAt: number;
  expiry: number;
  instrument: string;
  side: 'buy' | 'sell';
  amount: number;
  /** Limit price (the best quote seen), model value (option unit) and the edge after fees (USD per contract). */
  limit: number;
  model: number;
  edgeUsd: number;
}

/**
 * Optional callbacks, so the same strategy code serves the replay and the live
 * engine (shadow mode logs what it would send; an executor can send it).
 */
export interface ReplayHooks {
  onOrder?(o: OrderIntent): void;
  /** A simulated fill (taker or maker), before settlement. */
  onFill?(t: SimTrade): void;
  /** An expiry was scored once its delivery price was known. */
  onResult?(r: ExpiryResult): void;
}

interface Run {
  expiry: number;
  /** lastExpiryRun before this run began (to undo it if an earlier expiry turns up first). */
  prevLastExpiry: number;
  date: string;
  grid: number;
  end: number;
  nextSample: number;
  partial: boolean;
  evaluations: number;
  skipped: Record<string, number>;
  quotes: QuoteSample[];
  spreads: SpreadSample[];
}

type Dist = { mean: number; sd: number; tail: Tail };

export class DeribitReplay {
  private readonly cfg: ReplayConfig;
  private readonly indexName: string;
  private readonly feedName: string;
  private readonly index: IndexHistory;
  private readonly books = new Map<string, OptionBook>();
  private readonly marks = new Map<string, number>();
  private readonly instruments = new Map<string, Instrument | null>();
  private readonly byExpiry = new Map<number, Set<string>>();
  private readonly deliveries = new Map<string, number>();
  private readonly takers: Taker[];
  private readonly maker: Maker | undefined;
  private run: Run | undefined;
  private lastExpiryRun = -Infinity;
  private readonly waiting: Run[] = [];
  private readonly results: ExpiryResult[] = [];
  /** Local minus Deribit server clock (ms), from the recorder's `clock` events. */
  private clockOffset = 0;
  private lastRecv: number | undefined;
  private firstServerTime: number | undefined;

  constructor(
    readonly currency: Currency,
    cfg: Partial<ReplayConfig> = {},
    private readonly hooks: ReplayHooks = {},
  ) {
    this.cfg = { ...DEFAULT_REPLAY_CONFIG, ...cfg };
    this.index = new IndexHistory(3 * 3_600_000, this.cfg.indexStaleSec * 1000);
    this.indexName = `${currency.toLowerCase()}_usd`;
    this.feedName = `deribit-${currency.toLowerCase()}`;
    this.takers = this.cfg.latenciesMs.map((l) => new Taker(l));
    this.maker = this.cfg.makerLatencyMs >= 0 ? new Maker(this.cfg.makerLatencyMs) : undefined;
  }

  private get traders(): Trader[] {
    return this.maker ? [...this.takers, this.maker] : this.takers;
  }

  /** Feed the next recorded event (in arrival order). */
  onEvent(ev: DeribitEvent): void {
    // A quiet recording: the index may have moved unseen; books wait for proof that nothing was missed.
    if (this.lastRecv !== undefined && ev.recv - this.lastRecv > this.cfg.maxSilenceMs) this.breakAll(this.serverTime(this.lastRecv) + 1, false);
    this.lastRecv = ev.recv;
    const now = this.serverTime(ev.recv);
    this.firstServerTime ??= now;
    this.advance(now);
    switch (ev.type) {
      case 'index':
        if (ev.index === this.indexName) this.index.add(ev.ts, ev.price);
        break;
      case 'book': {
        let book = this.books.get(ev.instrument);
        if (!book) {
          book = new OptionBook(ev.instrument);
          this.books.set(ev.instrument, book);
          this.learn(ev.instrument);
        }
        book.apply(ev.snapshot, ev.bids, ev.asks, ev.ts, ev.changeId, ev.prevChangeId);
        break;
      }
      case 'bookGap':
        this.books.get(ev.instrument)?.invalidate();
        break;
      case 'tracking': {
        // Books no longer recorded go quiet: they must not be read as live.
        const tracked = new Set(ev.instruments);
        for (const [name, book] of this.books) if (!tracked.has(name)) book.invalidate();
        break;
      }
      case 'trade':
        if (!ev.blockTradeId && !ev.comboId) this.onMarketTrade(ev.instrument, ev.direction, ev.price, ev.amount, ev.ts);
        break;
      case 'marks':
        for (const [name, mark] of ev.marks) this.marks.set(name, mark);
        break;
      case 'instruments':
        for (const s of ev.specs) this.learnSpec(s);
        break;
      case 'delivery':
        if (ev.index === this.indexName) {
          this.deliveries.set(ev.date, ev.price);
          this.settleWaiting(false);
        }
        break;
      case 'feedStatus':
        if (ev.feed === this.feedName && !ev.connected) this.breakAll(now, true);
        break;
      case 'clock':
        this.clockOffset = ev.offsetMs;
        break;
      default:
        break;
    }
  }

  /** End of the recording: score what can be scored. */
  finish(): ExpiryResult[] {
    if (this.run) {
      // A window the data never reached is not a result; one it ended inside is partial.
      if (this.run.evaluations > 0) {
        this.run.partial = true;
        this.waiting.push(this.run);
      }
      this.run = undefined;
    }
    for (const t of this.takers) t.pending.length = 0; // orders still in flight when the data ends
    this.maker?.quotes.clear();
    this.settleWaiting(true);
    return [...this.results].sort((a, b) => a.expiry - b.expiry);
  }

  // ---------------------------------------------------------------- time

  private serverTime(recv: number): number {
    return recv - this.clockOffset;
  }

  private advance(now: number): void {
    for (;;) {
      if (!this.run) this.startRun(now);
      const evalAt = this.run ? this.run.grid : Infinity;
      let orderAt = Infinity;
      for (const s of this.takers) if (s.pending.length > 0 && s.pending[0]!.at < orderAt) orderAt = s.pending[0]!.at;
      const next = Math.min(evalAt, orderAt);
      if (!(next <= now)) return;
      if (orderAt <= evalAt) {
        for (const s of this.takers) while (s.pending.length > 0 && s.pending[0]!.at <= orderAt) this.execute(s, s.pending.shift()!);
        continue;
      }
      const run = this.run!;
      this.evaluate(run.grid, run);
      run.grid += this.cfg.stepMs;
      if (run.grid > run.end) {
        this.waiting.push(run);
        this.run = undefined;
        this.settleWaiting(false);
      }
    }
  }

  /** Begin the decision window of the next expiry not yet replayed. */
  private startRun(now: number): void {
    const fromMs = this.cfg.fromMin * 60_000;
    const toMs = this.cfg.toMin * 60_000;
    let expiry = Infinity;
    for (const e of this.byExpiry.keys()) if (e > this.lastExpiryRun && e - toMs > now && e < expiry) expiry = e;
    if (!Number.isFinite(expiry)) return;
    const open = expiry - fromMs;
    const step = this.cfg.stepMs;
    const grid = now <= open ? open : open + Math.ceil((now - open) / step) * step;
    const prevLastExpiry = this.lastExpiryRun;
    this.lastExpiryRun = expiry;
    this.run = {
      expiry,
      prevLastExpiry,
      date: deliveryDate(expiry),
      grid,
      end: expiry - toMs,
      nextSample: grid,
      // The recording began inside the window (the start of a recording is not a disconnect).
      partial: (this.firstServerTime ?? now) > open,
      evaluations: 0,
      skipped: {},
      quotes: [],
      spreads: [],
    };
  }

  /** The data broke at `at`: a disconnect (`hard`: books need snapshots) or a silence (books resume on proof). */
  private breakAll(at: number, hard: boolean): void {
    this.index.onBreak(at);
    for (const b of this.books.values()) {
      if (hard) b.invalidate();
      else b.suspend();
    }
    this.maker?.quotes.clear();
  }

  // ---------------------------------------------------------------- instruments

  private learnSpec(s: OptionSpec): void {
    const known = this.instruments.get(s.name);
    const payout: Payout = s.instrumentType === 'linear' ? 'linear' : 'inverse';
    const inst = { name: s.name, expiry: s.expiry, strike: s.strike, optionType: s.optionType, payout, tickSize: s.tickSize, tickSizeSteps: s.tickSizeSteps };
    if (known) Object.assign(known, inst);
    else this.add(inst);
  }

  private learn(name: string): void {
    if (this.instruments.has(name)) return;
    const p = parseOptionName(name);
    if (!p || p.currency !== this.currency) {
      this.instruments.set(name, null);
      return;
    }
    // Deribit's BTC/ETH option ticks, used until the chain listing says otherwise.
    this.add({ name, expiry: p.expiry, strike: p.strike, optionType: p.optionType, payout: p.linear ? 'linear' : 'inverse', tickSize: 0.0001, tickSizeSteps: [[0.005, 0.0005]] });
  }

  private add(i: Instrument): void {
    this.instruments.set(i.name, i);
    let set = this.byExpiry.get(i.expiry);
    if (!set) {
      set = new Set();
      this.byExpiry.set(i.expiry, set);
    }
    set.add(i.name);
    // A recording that starts mid-day can show a later expiry's books first: if an earlier expiry
    // turns up before the run has decided anything, start over with it (the next event picks it).
    const run = this.run;
    if (run && run.evaluations === 0 && i.expiry < run.expiry && i.expiry > run.prevLastExpiry) {
      this.lastExpiryRun = run.prevLastExpiry;
      this.run = undefined;
    }
  }

  // ---------------------------------------------------------------- decisions

  private skip(run: Run, reason: string): void {
    run.skipped[reason] = (run.skipped[reason] ?? 0) + 1;
  }

  private evaluate(t: number, run: Run): void {
    run.evaluations++;
    const cfg = this.cfg;
    this.maker?.quotes.clear(); // quotes live one decision step; they are re-decided below
    const last = this.index.last();
    if (!last || t - last.ts > cfg.indexStaleSec * 1000 || this.index.valueAt(t) === undefined) return this.skip(run, 'no current index');
    const measured = this.index.varianceRate(t, cfg.volLookbackMin * 60_000, cfg.volStepSec * 1000);
    if (measured === undefined) return this.skip(run, 'not enough index history for volatility');
    const varRate = measured * cfg.volScale ** 2;
    const d = settlementDistribution({
      nowMs: t,
      expiryMs: run.expiry,
      windowSec: DERIBIT_SETTLEMENT.windowSec,
      tickSec: DERIBIT_SETTLEMENT.tickSec,
      align: DERIBIT_SETTLEMENT.align,
      sampleDelayMs: DERIBIT_SETTLEMENT.sampleDelayMs,
      indexAt: (x) => this.index.valueAt(x),
      spotNow: last.price,
      spotNowVar: (varRate * Math.max(0, t - last.ts)) / 1000,
      sigma: Math.sqrt(varRate),
      basisSd: cfg.basisSd,
      tail: cfg.tail,
    });
    if (!d.ok) return this.skip(run, 'gap in the averaging samples');
    const naive: Dist = { mean: last.price, sd: Math.sqrt((varRate * Math.max(0, run.expiry - t)) / 1000), tail: cfg.tail };
    const live: { inst: Instrument; book: OptionBook }[] = [];
    for (const name of this.byExpiry.get(run.expiry) ?? []) {
      const book = this.books.get(name);
      const inst = this.instruments.get(name);
      if (book?.valid && inst) live.push({ inst, book });
    }
    if (live.length === 0) return this.skip(run, 'no live books');
    const sampling = t >= run.nextSample;
    if (sampling) run.nextSample += cfg.sampleEverySec * 1000;
    const minutesLeft = (run.expiry - t) / 60_000;
    const usdPerUnit = (inst: Instrument) => (inst.payout === 'inverse' ? d.mean : 1);
    const expectedDeliveryRate = deliveryRate(run.expiry, cfg.fees);

    for (const { inst, book } of live) {
      const { value, probItm } = optionValue(d, inst.strike, inst.optionType, inst.payout);
      // Expected delivery fee (charged only if it finishes in the money); a bound, ignoring the cap.
      const expectedDelivery = expectedDeliveryRate * probItm;
      for (const taker of this.takers) this.considerTake(taker, t, run.expiry, inst, book, value, expectedDelivery, usdPerUnit(inst));
      if (this.maker) this.considerQuote(this.maker, t, run.expiry, inst, book, value, expectedDelivery, usdPerUnit(inst));
      if (!sampling) continue;
      const bid = book.best('sell');
      const ask = book.best('buy');
      if (!bid || !ask) continue;
      const nv = optionValue(naive, inst.strike, inst.optionType, inst.payout);
      run.quotes.push({
        t,
        minutesLeft,
        instrument: inst.name,
        strike: inst.strike,
        optionType: inst.optionType,
        bid: bid.price,
        ask: ask.price,
        mark: this.marks.get(inst.name),
        model: value,
        naive: nv.value,
        probItm,
        probItmNaive: nv.probItm,
        mean: d.mean,
        sd: d.sd,
        naiveSd: naive.sd,
        knownFraction: d.knownFraction,
      });
      if (Math.abs(inst.strike - d.mean) <= cfg.inPlayNaiveSd * naive.sd) this.sampleSpread(t, run, d, naive.sd, inst, bid.price, ask.price);
    }
  }

  private considerTake(taker: Taker, t: number, expiry: number, inst: Instrument, book: OptionBook, value: number, expectedDelivery: number, usdPerUnit: number): void {
    const cfg = this.cfg;
    for (const side of ['buy', 'sell'] as const) {
      const key = `${inst.name}|${side}`;
      const last = taker.lastOrder.get(key);
      if (last !== undefined && t - last < cfg.cooldownSec * 1000) continue;
      const level = book.best(side, taker.taken);
      if (!level) continue;
      const fee = tradeFee(level.price, cfg.fees, 'taker') + expectedDelivery;
      const edge = side === 'buy' ? value - level.price - fee : level.price - value - fee;
      const edgeUsd = edge * usdPerUnit;
      if (!(edgeUsd > cfg.minEdgeUsd)) continue;
      const amount = Math.min(cfg.orderSize, taker.room(inst.name, side, cfg.maxPosition));
      if (amount <= 1e-9) continue;
      taker.move(inst.name, side, amount);
      taker.lastOrder.set(key, t);
      taker.statsFor(expiry).orders++;
      const order: Order = { at: t + taker.latencyMs, decidedAt: t, expiry, inst, side, amount, limit: level.price, model: value, edgeUsd };
      this.hooks.onOrder?.({
        role: 'taker',
        latencyMs: taker.latencyMs,
        decidedAt: t,
        sendAt: order.at,
        expiry,
        instrument: inst.name,
        side,
        amount,
        limit: level.price,
        model: value,
        edgeUsd,
      });
      if (taker.latencyMs === 0) this.execute(taker, order);
      else taker.pending.push(order);
    }
  }

  private execute(taker: Taker, o: Order): void {
    const book = this.books.get(o.inst.name);
    const fills = book ? book.take(o.side, o.amount, o.limit, taker.taken) : [];
    const filled = fills.reduce((a, f) => a + f.amount, 0);
    const stats = taker.statsFor(o.expiry);
    if (filled < o.amount - 1e-12) {
      // Release the part of the position that was not filled.
      taker.move(o.inst.name, o.side === 'buy' ? 'sell' : 'buy', o.amount - filled);
      if (filled > 1e-12) stats.partial++;
    }
    if (filled <= 1e-12) {
      stats.missed++;
      return;
    }
    const price = fills.reduce((a, f) => a + f.price * f.amount, 0) / filled;
    const fee = fills.reduce((a, f) => a + tradeFee(f.price, this.cfg.fees, 'taker') * f.amount, 0);
    const trade: SimTrade = {
      role: 'taker',
      latencyMs: taker.latencyMs,
      expiry: o.expiry,
      decidedAt: o.decidedAt,
      instrument: o.inst.name,
      strike: o.inst.strike,
      optionType: o.inst.optionType,
      side: o.side,
      amount: filled,
      price,
      fee,
      model: o.model,
      edgeUsd: o.edgeUsd,
    };
    taker.trades.push(trade);
    this.hooks.onFill?.(trade);
  }

  /**
   * Post one tick better than the best bid (ask) when that still leaves the
   * required edge after the maker fee; never join the queue behind others,
   * never cross the book.
   */
  private considerQuote(maker: Maker, t: number, expiry: number, inst: Instrument, book: OptionBook, value: number, expectedDelivery: number, usdPerUnit: number): void {
    const cfg = this.cfg;
    const bestBid = book.best('sell');
    const bestAsk = book.best('buy');
    for (const side of ['buy', 'sell'] as const) {
      const room = Math.min(cfg.orderSize, maker.room(inst.name, side, cfg.maxPosition));
      if (room <= 1e-9) continue;
      const own = side === 'buy' ? bestBid : bestAsk;
      const other = side === 'buy' ? bestAsk : bestBid;
      const improved = own ? (side === 'buy' ? own.price + tick(inst, own.price) : own.price - tick(inst, own.price - 1e-12)) : undefined;
      const raw = improved ?? (side === 'buy' ? tick(inst, 0) : undefined);
      const price = raw === undefined ? undefined : Math.round(raw * 1e8) / 1e8; // stay on the tick grid
      if (price === undefined || !(price > 0)) continue;
      if (other && (side === 'buy' ? price >= other.price : price <= other.price)) continue;
      const edge = side === 'buy' ? value - price : price - value;
      const edgeUsd = (edge - tradeFee(price, cfg.fees, 'maker') - expectedDelivery) * usdPerUnit;
      if (!(edgeUsd > cfg.minEdgeUsd)) continue;
      maker.quotes.set(`${inst.name}|${side}`, {
        inst,
        expiry,
        side,
        price,
        amount: room,
        from: t + maker.latencyMs,
        to: t + cfg.stepMs + maker.latencyMs,
        decidedAt: t,
        model: value,
        edgeUsd,
      });
      maker.statsFor(expiry).orders++;
    }
  }

  /** A taker trade printed: it fills a live maker quote on the side it hit, if ours was better. */
  private onMarketTrade(instrument: string, direction: 'buy' | 'sell', price: number, amount: number, ts: number): void {
    const maker = this.maker;
    if (!maker) return;
    const side = direction === 'sell' ? 'buy' : 'sell'; // a taker sell hits bids
    const q = maker.quotes.get(`${instrument}|${side}`);
    if (!q || q.amount <= 1e-12 || ts < q.from || ts >= q.to) return;
    // The taker accepted `price`; ours is at least as good for them.
    if (side === 'buy' ? price > q.price + 1e-12 : price < q.price - 1e-12) return;
    const fill = Math.min(q.amount, amount);
    q.amount -= fill;
    maker.move(instrument, side, fill);
    const trade: SimTrade = {
      role: 'maker',
      latencyMs: maker.latencyMs,
      expiry: q.expiry,
      decidedAt: q.decidedAt,
      instrument,
      strike: q.inst.strike,
      optionType: q.inst.optionType,
      side,
      amount: fill,
      price: q.price,
      fee: tradeFee(q.price, this.cfg.fees, 'maker') * fill,
      model: q.model,
      edgeUsd: q.edgeUsd,
    };
    maker.trades.push(trade);
    this.hooks.onFill?.(trade);
  }

  /** The settlement spread at which the model's value of this option equals its bid, mid, ask and mark. */
  private sampleSpread(t: number, run: Run, d: Dist, naiveSd: number, inst: Instrument, bid: number, ask: number): void {
    const value = (sd: number) => optionValue({ mean: d.mean, sd, tail: d.tail }, inst.strike, inst.optionType, inst.payout, 1000).value;
    const implied = (target: number | undefined): number | undefined => (target === undefined ? undefined : impliedSd(value, target, d.mean));
    run.spreads.push({
      t,
      minutesLeft: (run.expiry - t) / 60_000,
      instrument: inst.name,
      strike: inst.strike,
      mean: d.mean,
      modelSd: d.sd,
      naiveSd,
      bidSd: implied(bid),
      midSd: implied((bid + ask) / 2),
      askSd: implied(ask),
      markSd: implied(this.marks.get(inst.name)),
    });
  }

  // ---------------------------------------------------------------- settlement

  private settleWaiting(final: boolean): void {
    for (let i = 0; i < this.waiting.length; ) {
      const run = this.waiting[i]!;
      const official = this.deliveries.get(run.date);
      if (official === undefined && !final) {
        i++;
        continue;
      }
      this.waiting.splice(i, 1);
      if (official !== undefined) this.score(run, official, 'official');
      else {
        const rebuilt = this.rebuildDelivery(run.expiry);
        this.score(run, rebuilt, rebuilt === undefined ? 'missing' : 'rebuilt');
      }
    }
  }

  /** Delivery price by Deribit's rule from the recorded index, if every sample is there. */
  private rebuildDelivery(expiry: number): number | undefined {
    const r = DERIBIT_SETTLEMENT;
    const ticks = settlementTicks(expiry, r.windowSec, r.tickSec, r.align);
    let sum = 0;
    for (const t of ticks) {
      const v = this.index.valueAt(t + r.sampleDelayMs);
      if (v === undefined) return undefined;
      sum += v;
    }
    return Math.round((sum / ticks.length) * 100) / 100;
  }

  private score(run: Run, delivery: number | undefined, source: ExpiryResult['deliverySource']): void {
    const payoffOf = (inst: Instrument): number | undefined => {
      if (delivery === undefined) return undefined;
      const intrinsic = inst.optionType === 'call' ? Math.max(delivery - inst.strike, 0) : Math.max(inst.strike - delivery, 0);
      return inst.payout === 'inverse' ? intrinsic / delivery : intrinsic;
    };
    const trades: SimTrade[] = [];
    for (const trader of this.traders) {
      for (let i = trader.trades.length - 1; i >= 0; i--) {
        const tr = trader.trades[i]!;
        if (tr.expiry !== run.expiry) continue;
        trader.trades.splice(i, 1);
        const inst = this.instruments.get(tr.instrument);
        const payoff = inst ? payoffOf(inst) : undefined;
        if (inst && payoff !== undefined && delivery !== undefined) {
          const gross = (tr.side === 'buy' ? payoff - tr.price : tr.price - payoff) * tr.amount;
          const pnlCoin = gross - tr.fee - deliveryFee(payoff, run.expiry, this.cfg.fees) * tr.amount;
          trades.push({ ...tr, payoff, pnlCoin, pnlUsd: inst.payout === 'inverse' ? pnlCoin * delivery : pnlCoin });
        } else {
          trades.push(tr);
        }
      }
      for (const name of this.byExpiry.get(run.expiry) ?? []) trader.position.delete(name);
    }
    trades.sort((a, b) => a.decidedAt - b.decidedAt || a.latencyMs - b.latencyMs);
    for (const q of run.quotes) {
      const inst = this.instruments.get(q.instrument);
      const payoff = inst ? payoffOf(inst) : undefined;
      if (payoff !== undefined) q.payoff = payoff;
    }
    const result: ExpiryResult = {
      currency: this.currency,
      expiry: run.expiry,
      date: run.date,
      delivery,
      deliverySource: source,
      partial: run.partial,
      evaluations: run.evaluations,
      skipped: run.skipped,
      quotes: run.quotes,
      spreads: run.spreads,
      trades,
      traders: this.traders.map((s) => s.stats.get(run.expiry) ?? { role: s.role, latencyMs: s.latencyMs, orders: 0, missed: 0, partial: 0 }),
    };
    this.results.push(result);
    this.hooks.onResult?.(result);
  }
}

/** Price increment at `price` for this instrument (Deribit: 0.0001 below 0.005 BTC, 0.0005 above). */
export function tick(inst: { tickSize: number; tickSizeSteps: [number, number][] }, price: number): number {
  let t = inst.tickSize;
  for (const [above, size] of inst.tickSizeSteps) if (price >= above) t = size;
  return t;
}

/** Solve value(sd) = target for sd by bisection (value increases with sd). Undefined below the zero-spread value. */
export function impliedSd(value: (sd: number) => number, target: number, scale: number): number | undefined {
  let lo = 0;
  let hi = scale * 0.05;
  if (!(target > value(1e-9 * scale))) return undefined;
  while (value(hi) < target) {
    hi *= 2;
    if (hi > scale) return undefined;
  }
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (value(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
