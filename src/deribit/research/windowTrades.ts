import { IndexHistory } from '../indexHistory.js';
import { DERIBIT_SETTLEMENT, optionValue, settlementDistribution, type Tail } from '../model/settlementPricing.js';
import { DERIBIT_OPTION_FEES, tradeFee, type OptionFees } from '../replay/fees.js';
import type { IndexPrint } from './calibration.js';
import type { Interval } from '../../shared/analysis/statistics.js';
import { clusteredMeanInterval, strategyPnl, type TradeOutcome } from './optionTradePnl.js';

/**
 * Does the settlement-average model know which trades to make?
 *
 * For every trade in the expiring options inside the 30-minute window, the
 * model values the option at that moment from the index path, and so does
 * the naive model (the index at 08:00 alone counts). The edge each predicts
 * for taking the same side as that trade's taker is
 *
 *   sell: (price - value) x index - fee        buy: (value - price) x index - fee
 *
 * A model that knows something: trades it favours earn more than the rest,
 * and realised P&L rises with predicted edge, close to one for one. The
 * naive model is the control: if it selects as well, the gain is a plain
 * volatility premium, not the averaging.
 */

export interface WindowTrade {
  outcome: TradeOutcome;
  /** Model and naive values (coin per contract) at the trade. */
  model: number;
  naive: number;
  /** Predicted edge for the taker's side, after the taker fee (USD per contract). */
  modelEdgeUsd: number;
  naiveEdgeUsd: number;
  /** Share of the average already fixed at the trade. */
  knownFraction: number;
}

export interface WindowConfig {
  volLookbackMin: number;
  volStepSec: number;
  /** Multiplies the volatility estimate (1 = as measured). */
  volScale: number;
  basisSd: number;
  tail: Tail;
  indexStaleSec: number;
  fees: OptionFees;
}

export const DEFAULT_WINDOW_CONFIG: WindowConfig = {
  volLookbackMin: 30,
  volStepSec: 10,
  volScale: 1,
  basisSd: 0.02,
  tail: 'normal',
  indexStaleSec: 60,
  fees: DERIBIT_OPTION_FEES,
};

/** Value the window trades of one expiry. Trades without enough index data are left out. */
export function valueWindowTrades(outcomes: readonly TradeOutcome[], prints: readonly IndexPrint[], expiry: number, cfg: Partial<WindowConfig> = {}): WindowTrade[] {
  const c = { ...DEFAULT_WINDOW_CONFIG, ...cfg };
  const h = new IndexHistory(6 * 3_600_000, c.indexStaleSec * 1000);
  for (const p of prints) h.add(p.ts, p.price);
  const windowStart = expiry - DERIBIT_SETTLEMENT.windowSec * 1000;
  const out: WindowTrade[] = [];
  for (const x of outcomes) {
    if (x.expiry !== expiry || x.ts < windowStart || x.ts >= expiry) continue;
    const spot = h.valueAt(x.ts);
    const measured = h.varianceRate(x.ts, c.volLookbackMin * 60_000, c.volStepSec * 1000);
    const varRate = measured === undefined ? undefined : measured * c.volScale ** 2;
    if (spot === undefined || varRate === undefined || !(varRate > 0)) continue;
    const d = settlementDistribution({
      nowMs: x.ts,
      expiryMs: expiry,
      windowSec: DERIBIT_SETTLEMENT.windowSec,
      tickSec: DERIBIT_SETTLEMENT.tickSec,
      align: DERIBIT_SETTLEMENT.align,
      sampleDelayMs: DERIBIT_SETTLEMENT.sampleDelayMs,
      indexAt: (t) => h.valueAt(t),
      spotNow: spot,
      spotNowVar: 0,
      sigma: Math.sqrt(varRate),
      basisSd: c.basisSd,
      tail: c.tail,
    });
    if (!d.ok) continue;
    const naiveDist = { mean: spot, sd: Math.sqrt((varRate * (expiry - x.ts)) / 1000), tail: c.tail };
    const model = optionValue(d, x.strike, x.optionType, 'inverse', 400).value;
    const naive = optionValue(naiveDist, x.strike, x.optionType, 'inverse', 400).value;
    const fee = tradeFee(x.price, c.fees, 'taker');
    const edge = (value: number) => ((x.direction === 'sell' ? x.price - value : value - x.price) - fee) * spot;
    out.push({ outcome: x, model, naive, modelEdgeUsd: edge(model), naiveEdgeUsd: edge(naive), knownFraction: d.knownFraction });
  }
  return out;
}

export interface SelectionRow {
  label: string;
  trades: number;
  days: number;
  /** Mean predicted edge and mean realised P&L, taking the taker's side once per trade (USD per contract). */
  predictedUsd: number;
  realizedUsd: number;
  interval: Interval;
  winRate: number;
  /** Contracts traded in the kept trades, and the P&L had all of them been taken (USD). */
  contracts: number;
  totalUsd: number;
}

/** Realised P&L of taking each trade's taker side, for the trades `select` keeps, with a bootstrap over days. */
export function selection(label: string, trades: readonly WindowTrade[], select: (t: WindowTrade) => boolean, predicted: (t: WindowTrade) => number, fees: OptionFees = DERIBIT_OPTION_FEES): SelectionRow | undefined {
  const kept = trades.filter(select);
  if (kept.length === 0) return undefined;
  const byDay = new Map<string, { sum: number; n: number }>();
  let realized = 0;
  let pred = 0;
  let wins = 0;
  let contracts = 0;
  let total = 0;
  for (const t of kept) {
    const pnl = strategyPnl(t.outcome, fees)[0]!.pnlUsd; // the taker's side comes first
    realized += pnl;
    contracts += t.outcome.amount;
    total += pnl * t.outcome.amount;
    pred += predicted(t);
    if (pnl > 0) wins++;
    const d = byDay.get(t.outcome.date) ?? { sum: 0, n: 0 };
    d.sum += pnl;
    d.n++;
    byDay.set(t.outcome.date, d);
  }
  return {
    label,
    trades: kept.length,
    days: byDay.size,
    predictedUsd: pred / kept.length,
    realizedUsd: realized / kept.length,
    interval: clusteredMeanInterval([...byDay.values()]),
    winRate: wins / kept.length,
    contracts,
    totalUsd: total,
  };
}

/** Trades split into `n` equal groups by predicted edge: realised against predicted, group by group. */
export function edgeDeciles(trades: readonly WindowTrade[], edge: (t: WindowTrade) => number, n = 10, fees: OptionFees = DERIBIT_OPTION_FEES): SelectionRow[] {
  const sorted = [...trades].sort((a, b) => edge(a) - edge(b));
  const rows: SelectionRow[] = [];
  for (let i = 0; i < n; i++) {
    const part = sorted.slice(Math.floor((i * sorted.length) / n), Math.floor(((i + 1) * sorted.length) / n));
    if (part.length === 0) continue;
    const set = new Set(part);
    const lo = edge(part[0]!);
    const hi = edge(part[part.length - 1]!);
    const row = selection(`${i + 1}: ${lo.toFixed(1)} to ${hi.toFixed(1)}`, part, (t) => set.has(t), edge, fees);
    if (row) rows.push(row);
  }
  return rows;
}
