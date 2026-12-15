import { quantileSorted, seededUniform, type Interval } from '../../shared/analysis/statistics.js';
import type { HistoryTrade } from '../history/client.js';
import { parseOptionName } from '../instrumentName.js';
import { DERIBIT_OPTION_FEES, deliveryFee, tradeFee, type OptionFees } from '../replay/fees.js';

/**
 * What every short-dated option trade earned, held to settlement, after fees.
 *
 * Each trade is a price at which someone actually dealt. Held to expiry and
 * settled at Deribit's official delivery price, it tells what four simple
 * strategies would have made at that moment:
 *
 *   taker buy   pay the ask, like trades marked `buy`
 *   taker sell  hit the bid, like trades marked `sell`
 *   maker sell  be the ask a `buy` lifted (an upper bound: the queue is ignored,
 *               but adverse selection is real, these trades did happen)
 *   maker buy   be the bid a `sell` hit
 *
 * If short-dated options are priced above what they pay (a volatility
 * premium), sellers make money; after fees, by enough to trade, is the
 * question. Trades on one day share one delivery price, so intervals are a
 * bootstrap over days, not over trades.
 */

export type Strategy = 'taker buy' | 'taker sell' | 'maker sell' | 'maker buy';
export const STRATEGIES: readonly Strategy[] = ['taker buy', 'taker sell', 'maker sell', 'maker buy'];

export interface TradeOutcome {
  date: string;
  expiry: number;
  instrument: string;
  optionType: 'call' | 'put';
  strike: number;
  ts: number;
  hoursLeft: number;
  /** Taker's side, as Deribit marks it. */
  direction: 'buy' | 'sell';
  /** Option price (coin per contract), contracts, index at the trade. */
  price: number;
  amount: number;
  index: number;
  iv: number | undefined;
  /** Out-of-the-money distance in implied sds (ln(K/S) / (iv sqrt T), sign flipped for puts): negative = in the money. */
  otmSd: number | undefined;
  delivery: number;
  /** Payoff at delivery, coin per contract. */
  payoff: number;
  /** Premium in USD per contract at the trade (price x index). */
  premiumUsd: number;
  block: boolean;
  combo: boolean;
}

export interface OutcomeOptions {
  /** Keep trades up to this many hours before expiry (default 24). */
  maxHours?: number;
  fees?: OptionFees;
}

const YEAR_MS = 365.25 * 86_400_000;

/** Outcomes of the trades in options expiring at `expiry`, settled at `delivery` (USD). */
export function tradeOutcomes(trades: readonly HistoryTrade[], expiry: number, delivery: number, o: OutcomeOptions = {}): TradeOutcome[] {
  const maxMs = (o.maxHours ?? 24) * 3_600_000;
  const date = new Date(expiry).toISOString().slice(0, 10);
  const out: TradeOutcome[] = [];
  for (const t of trades) {
    const p = parseOptionName(t.instrument_name);
    if (!p || p.linear || p.expiry !== expiry) continue;
    const left = expiry - t.timestamp;
    if (!(left > 0 && left <= maxMs)) continue;
    const intrinsic = p.optionType === 'call' ? Math.max(delivery - p.strike, 0) : Math.max(p.strike - delivery, 0);
    const T = left / YEAR_MS;
    const sdLog = t.iv !== undefined && t.iv > 0 ? (t.iv / 100) * Math.sqrt(T) : undefined;
    const z = sdLog !== undefined && t.index_price > 0 ? Math.log(p.strike / t.index_price) / sdLog : undefined;
    out.push({
      date,
      expiry,
      instrument: t.instrument_name,
      optionType: p.optionType,
      strike: p.strike,
      ts: t.timestamp,
      hoursLeft: left / 3_600_000,
      direction: t.direction,
      price: t.price,
      amount: t.amount,
      index: t.index_price,
      iv: t.iv,
      otmSd: z === undefined ? undefined : p.optionType === 'call' ? z : -z,
      delivery,
      payoff: intrinsic / delivery,
      premiumUsd: t.price * t.index_price,
      block: !!t.block_trade_id,
      combo: !!t.combo_id,
    });
  }
  return out;
}

/** Which strategy a trade is evidence for, and its P&L there (USD per contract, after trading and delivery fees). */
export function strategyPnl(x: TradeOutcome, fees: OptionFees = DERIBIT_OPTION_FEES): { strategy: Strategy; pnlUsd: number }[] {
  const longGross = x.payoff - x.price; // coin per contract for whoever bought
  const del = deliveryFee(x.payoff, x.expiry, fees);
  const usd = (coin: number) => coin * x.delivery;
  if (x.direction === 'buy') {
    return [
      { strategy: 'taker buy', pnlUsd: usd(longGross - tradeFee(x.price, fees, 'taker') - del) },
      { strategy: 'maker sell', pnlUsd: usd(-longGross - tradeFee(x.price, fees, 'maker') - del) },
    ];
  }
  return [
    { strategy: 'taker sell', pnlUsd: usd(-longGross - tradeFee(x.price, fees, 'taker') - del) },
    { strategy: 'maker buy', pnlUsd: usd(longGross - tradeFee(x.price, fees, 'maker') - del) },
  ];
}

export interface PnlRow {
  label: string;
  strategy: Strategy;
  trades: number;
  days: number;
  contracts: number;
  /** Mean P&L per contract, each trade weighted once (a strategy trading one contract each time). */
  meanUsd: number;
  /** 95% interval of that mean, bootstrapping whole days. */
  interval: Interval;
  /** Mean weighted by contracts traded (the flow). */
  flowMeanUsd: number;
  /** Total P&L over total premium, each trade weighted once. */
  perPremium: number;
  winRate: number;
  /** Worst single day's mean P&L per contract (the tail a day can bring). */
  worstDayMeanUsd: number;
}

/** Group outcomes by `key` (undefined = left out) and summarise each strategy in each group. */
export function summarize(
  outcomes: readonly TradeOutcome[],
  key: (x: TradeOutcome) => string | undefined,
  o: { fees?: OptionFees; resamples?: number; seed?: number; strategies?: readonly Strategy[] } = {},
): PnlRow[] {
  const groups = new Map<string, Map<Strategy, { pnl: number[]; amount: number[]; premium: number[]; date: string[] }>>();
  for (const x of outcomes) {
    const k = key(x);
    if (k === undefined) continue;
    let g = groups.get(k);
    if (!g) {
      g = new Map();
      groups.set(k, g);
    }
    for (const { strategy, pnlUsd } of strategyPnl(x, o.fees)) {
      let s = g.get(strategy);
      if (!s) {
        s = { pnl: [], amount: [], premium: [], date: [] };
        g.set(strategy, s);
      }
      s.pnl.push(pnlUsd);
      s.amount.push(x.amount);
      s.premium.push(x.premiumUsd);
      s.date.push(x.date);
    }
  }
  const rows: PnlRow[] = [];
  for (const [label, g] of groups) {
    for (const strategy of o.strategies ?? STRATEGIES) {
      const s = g.get(strategy);
      if (!s || s.pnl.length === 0) continue;
      const byDay = new Map<string, { sum: number; n: number }>();
      s.pnl.forEach((p, i) => {
        const d = byDay.get(s.date[i]!) ?? { sum: 0, n: 0 };
        d.sum += p;
        d.n++;
        byDay.set(s.date[i]!, d);
      });
      const days = [...byDay.values()];
      const total = s.pnl.reduce((a, b) => a + b, 0);
      const flow = s.pnl.reduce((a, p, i) => a + p * s.amount[i]!, 0);
      const contracts = s.amount.reduce((a, b) => a + b, 0);
      rows.push({
        label,
        strategy,
        trades: s.pnl.length,
        days: days.length,
        contracts,
        meanUsd: total / s.pnl.length,
        interval: clusteredMeanInterval(days, { ...(o.resamples !== undefined ? { resamples: o.resamples } : {}), ...(o.seed !== undefined ? { seed: o.seed } : {}) }),
        flowMeanUsd: contracts > 0 ? flow / contracts : NaN,
        perPremium: total / s.premium.reduce((a, b) => a + b, 0),
        winRate: s.pnl.filter((p) => p > 0).length / s.pnl.length,
        worstDayMeanUsd: Math.min(...days.map((d) => d.sum / d.n)),
      });
    }
  }
  return rows;
}

/**
 * Percentile bootstrap of a mean over observations that come in clusters
 * (here: days). Resamples whole clusters; the mean is total over count.
 */
export function clusteredMeanInterval(clusters: readonly { sum: number; n: number }[], o: { resamples?: number; seed?: number; level?: number } = {}): Interval {
  const k = clusters.length;
  if (k === 0) return { lo: NaN, hi: NaN };
  const resamples = o.resamples ?? 2000;
  const level = o.level ?? 0.95;
  const uniform = seededUniform(o.seed ?? 7);
  const means = new Array<number>(resamples);
  for (let r = 0; r < resamples; r++) {
    let s = 0;
    let n = 0;
    for (let i = 0; i < k; i++) {
      const c = clusters[Math.floor(uniform() * k)]!;
      s += c.sum;
      n += c.n;
    }
    means[r] = s / n;
  }
  means.sort((a, b) => a - b);
  return { lo: quantileSorted(means, (1 - level) / 2), hi: quantileSorted(means, 1 - (1 - level) / 2) };
}

/** Bucket labels used by the study. */
export function hoursBucket(x: TradeOutcome): string {
  const h = x.hoursLeft;
  return h <= 0.5 ? '0-30 min' : h <= 2 ? '30 min-2 h' : h <= 6 ? '2-6 h' : h <= 12 ? '6-12 h' : '12-24 h';
}

/** Inside Deribit's 30-minute settlement window, by minutes left. */
export function windowBucket(x: TradeOutcome): string | undefined {
  const m = x.hoursLeft * 60;
  return m > 30 ? undefined : m > 25 ? 'window 30-25 min' : m > 15 ? 'window 25-15 min' : m > 5 ? 'window 15-5 min' : 'window 5-0 min';
}

export function moneynessBucket(x: TradeOutcome): string | undefined {
  const z = x.otmSd;
  if (z === undefined) return undefined;
  return z < -1 ? 'in the money (> 1 sd)' : z <= 1 ? 'at the money (within 1 sd)' : z <= 2 ? 'out 1-2 sd' : z <= 3 ? 'out 2-3 sd' : 'out > 3 sd';
}

export function quarterBucket(x: TradeOutcome): string {
  const d = new Date(x.expiry);
  return `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
}
