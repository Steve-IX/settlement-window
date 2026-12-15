import { bootstrapMeanInterval, mean, quantileSorted, type Interval } from '../../shared/analysis/statistics.js';
import type { ExpiryResult, QuoteSample, Role, SimTrade } from './expiryReplay.js';

/**
 * What the replay says about the settlement-average idea on Deribit, for one
 * currency, across the expiries replayed. Every number can be checked against
 * the recording; the verdict refuses to conclude anything from fewer than
 * MIN_EXPIRIES_FOR_VERDICT expiries.
 *
 * 1. Spread: does the market price the AVERAGE (whose spread narrows as
 *    samples are fixed) or the index AT 08:00 (the naive spread)? The
 *    headline is the "naive share": the least-squares slope of (mid - model)
 *    on (naive - model) over the options in play, 0 if the market prices the
 *    model and 1 if it prices the naive value. It is robust to the tick and
 *    the spread, unlike the settlement sd each price implies (also shown, as
 *    a ratio to the model sd: a fair market quoted on a 0.0001 BTC tick
 *    already reads 1.3 or more once little time value is left).
 * 2. Prediction: which of model, mid, mark and naive best predicts the payoff
 *    of options still in play (RMSE), and the Brier score of P(in the money).
 * 3. Mispricing by moneyness.
 * 4. Frictionless check: one contract at the mid in the model's direction at
 *    every in-play sample, no fees. If even that loses, the model knows
 *    nothing the market does not. (Far options are left out: their payoff is
 *    certain, so "beating the mid" there only measures the quoted spread.)
 * 5. Trading: simulated takers per latency, and the maker (an upper bound),
 *    after fees, held to settlement, with P&L per expiry.
 */
export const MIN_EXPIRIES_FOR_VERDICT = 20;

export type Verdict = 'NOT_ENOUGH_DATA' | 'NO_EDGE' | 'INCONCLUSIVE' | 'EDGE_IN_SIMULATION';

export interface ReportOptions {
  /** Options within this many naive sds of the mean are "in play" (default 3). */
  inPlayNaiveSd?: number;
}

export interface SpreadRow {
  label: string;
  /** Option samples, and distinct sample times. */
  samples: number;
  times: number;
  /** Share of the naive mispricing present in the mid and in Deribit's mark (0 = priced like the model, 1 = like the naive value). */
  midNaiveShare: number | undefined;
  markNaiveShare: number | undefined;
  /** Median model sd (USD), and medians of each implied sd over the model sd. */
  modelSd: number;
  naive: number;
  bid: number | undefined;
  mid: number | undefined;
  ask: number | undefined;
  mark: number | undefined;
  /** RMS of (delivery - model mean) / model sd over sample times: about 1 if the model spread is right (needs many expiries). */
  realizedZ: number | undefined;
}

export interface PredictionRow {
  source: 'model' | 'naive' | 'mid' | 'mark';
  samples: number;
  /** RMS error against the payoff, USD per contract. */
  rmseUsd: number;
  /** Mean (price - payoff), USD per contract: positive means options were priced above what they paid. */
  biasUsd: number;
}

export interface MoneynessRow {
  label: string;
  samples: number;
  /** Mean (mid - model), (mid - naive) and (mark - model), USD per contract. */
  midMinusModel: number;
  midMinusNaive: number;
  markMinusModel: number | undefined;
  halfSpread: number;
}

export interface TradingRow {
  role: Role;
  latencyMs: number;
  /** Taker: orders sent. Maker: quotes posted (one per instrument, side and second). */
  orders: number;
  fills: number;
  missed: number;
  contracts: number;
  buys: number;
  sells: number;
  feesUsd: number;
  pnlUsd: number;
  /** Share of fills that made money after fees. */
  winRate: number | undefined;
  /** Expected edge at decision vs realized P&L, USD per contract. */
  expectedPerContract: number | undefined;
  realizedPerContract: number | undefined;
  perExpiry: { date: string; pnlUsd: number; fills: number }[];
  /** Bootstrap 95% interval of the mean P&L per expiry (5 or more expiries). */
  perExpiryInterval: Interval | undefined;
}

export interface ReplayReport {
  currency: string;
  expiries: { date: string; delivery: number | undefined; source: string; partial: boolean; evaluations: number; skipped: Record<string, number> }[];
  scored: number;
  spread: SpreadRow[];
  inPlay: { samples: number; far: number };
  prediction: PredictionRow[];
  brier: { model: number; naive: number; samples: number } | undefined;
  moneyness: MoneynessRow[];
  frictionless: { samples: number; meanUsd: number; perExpiry: { date: string; meanUsd: number; samples: number }[] } | undefined;
  trading: TradingRow[];
  verdict: Verdict;
  verdictReason: string;
}

const median = (xs: number[]): number | undefined => (xs.length === 0 ? undefined : quantileSorted([...xs].sort((a, b) => a - b), 0.5));
const defined = <T>(xs: (T | undefined)[]): T[] => xs.filter((x): x is T => x !== undefined);
const isLinear = (instrument: string): boolean => instrument.includes('_USDC');
/** USD per contract for a price in the option's unit (coin for inverse options). */
const usd = (instrument: string, x: number, delivery: number): number => (isLinear(instrument) ? x : x * delivery);

export function buildReport(currency: string, results: readonly ExpiryResult[], o: ReportOptions = {}): ReplayReport {
  const inPlayNaiveSd = o.inPlayNaiveSd ?? 3;
  const scored = results.filter((r) => r.delivery !== undefined);
  const all: { q: QuoteSample; r: ExpiryResult }[] = [];
  for (const r of scored) for (const q of r.quotes) if (q.payoff !== undefined) all.push({ q, r });
  const quotes = all.filter(({ q }) => Math.abs(q.strike - q.mean) <= inPlayNaiveSd * q.naiveSd);

  const prediction: PredictionRow[] = [];
  for (const source of ['model', 'naive', 'mid', 'mark'] as const) {
    const errs: number[] = [];
    for (const { q, r } of quotes) {
      const price = source === 'model' ? q.model : source === 'naive' ? q.naive : source === 'mid' ? (q.bid + q.ask) / 2 : q.mark;
      if (price !== undefined) errs.push(usd(q.instrument, price - q.payoff!, r.delivery!));
    }
    if (errs.length > 0) prediction.push({ source, samples: errs.length, rmseUsd: Math.sqrt(mean(errs.map((e) => e * e))), biasUsd: mean(errs) });
  }

  const itm = (q: QuoteSample) => (q.payoff! > 0 ? 1 : 0);
  const brier =
    quotes.length > 0
      ? {
          model: mean(quotes.map(({ q }) => (q.probItm - itm(q)) ** 2)),
          naive: mean(quotes.map(({ q }) => (q.probItmNaive - itm(q)) ** 2)),
          samples: quotes.length,
        }
      : undefined;

  const moneyness: MoneynessRow[] = [];
  const bands: [string, number, number][] = [
    ['at the money (< 0.5 sd)', 0, 0.5],
    ['near (0.5-1 sd)', 0.5, 1],
    ['1-2 sd', 1, 2],
    ['2-5 sd', 2, 5],
    ['far (> 5 sd)', 5, Infinity],
  ];
  for (const [label, lo, hi] of bands) {
    const rows = all.filter(({ q }) => {
      const z = q.sd > 0 ? Math.abs(q.strike - q.mean) / q.sd : Infinity;
      return z >= lo && z < hi;
    });
    if (rows.length === 0) continue;
    const marks = rows.filter(({ q }) => q.mark !== undefined);
    moneyness.push({
      label,
      samples: rows.length,
      midMinusModel: mean(rows.map(({ q, r }) => usd(q.instrument, (q.bid + q.ask) / 2 - q.model, r.delivery!))),
      midMinusNaive: mean(rows.map(({ q, r }) => usd(q.instrument, (q.bid + q.ask) / 2 - q.naive, r.delivery!))),
      markMinusModel: marks.length > 0 ? mean(marks.map(({ q, r }) => usd(q.instrument, q.mark! - q.model, r.delivery!))) : undefined,
      halfSpread: mean(rows.map(({ q, r }) => usd(q.instrument, (q.ask - q.bid) / 2, r.delivery!))),
    });
  }

  let frictionless: ReplayReport['frictionless'];
  const byDate = new Map<string, number[]>();
  const fr: number[] = [];
  for (const { q, r } of quotes) {
    const mid = (q.bid + q.ask) / 2;
    if (q.model === mid) continue;
    const pnl = usd(q.instrument, Math.sign(q.model - mid) * (q.payoff! - mid), r.delivery!);
    fr.push(pnl);
    const list = byDate.get(r.date) ?? [];
    list.push(pnl);
    byDate.set(r.date, list);
  }
  if (fr.length > 0) frictionless = { samples: fr.length, meanUsd: mean(fr), perExpiry: [...byDate].map(([date, xs]) => ({ date, meanUsd: mean(xs), samples: xs.length })) };

  const trading = tradingRows(scored);
  const { verdict, reason } = decide(scored.length, trading);
  return {
    currency,
    expiries: results.map((r) => ({ date: r.date, delivery: r.delivery, source: r.deliverySource, partial: r.partial, evaluations: r.evaluations, skipped: r.skipped })),
    scored: scored.length,
    spread: spreadRows(scored, quotes),
    inPlay: { samples: quotes.length, far: all.length - quotes.length },
    prediction,
    brier,
    moneyness,
    frictionless,
    trading,
    verdict,
    verdictReason: reason,
  };
}

/** Least-squares slope through the origin of y on x; undefined without spread in x. */
function slope(pairs: [number, number][]): number | undefined {
  let xy = 0;
  let xx = 0;
  for (const [x, y] of pairs) {
    xy += x * y;
    xx += x * x;
  }
  return xx > 0 ? xy / xx : undefined;
}

function spreadRows(results: readonly ExpiryResult[], inPlay: readonly { q: QuoteSample; r: ExpiryResult }[]): SpreadRow[] {
  const all = results.flatMap((r) => r.spreads.map((s) => ({ s, delivery: r.delivery!, date: r.date })));
  if (all.length === 0) return [];
  // 5-minute buckets by time left: [25, 30], [20, 25), ..., [5, 10).
  const top = Math.max(...all.map(({ s }) => s.minutesLeft));
  const groups = new Map<number, typeof all>();
  for (const x of all) {
    const k = Math.min(Math.floor(x.s.minutesLeft / 5), Math.max(0, Math.ceil(top / 5) - 1));
    const g = groups.get(k) ?? [];
    g.push(x);
    groups.set(k, g);
  }
  const rows: SpreadRow[] = [];
  for (const k of [...groups.keys()].sort((a, b) => b - a)) {
    const xs = groups.get(k)!;
    // A price below the option's zero-spread value (an in-the-money bid under intrinsic) implies no spread at all:
    // a median over the few prices that do would mislead, so a column needs most samples defined.
    const ratio = (pick: (s: (typeof xs)[number]['s']) => number | undefined) => {
      const r = defined(xs.map(({ s }) => (pick(s) !== undefined && s.modelSd > 0 ? pick(s)! / s.modelSd : undefined)));
      return r.length * 2 > xs.length ? median(r) : undefined;
    };
    // Realized error of the model mean: once per sample time, not once per option.
    const times = new Map<string, { mean: number; sd: number; delivery: number }>();
    for (const { s, delivery, date } of xs) times.set(`${date}|${s.t}`, { mean: s.mean, sd: s.modelSd, delivery });
    const z = [...times.values()].filter((v) => v.sd > 0).map((v) => ((v.delivery - v.mean) / v.sd) ** 2);
    const bucket = (m: number) => Math.min(Math.floor(m / 5), Math.max(0, Math.ceil(top / 5) - 1));
    const qs = inPlay.filter(({ q }) => bucket(q.minutesLeft) === k);
    const share = (price: (q: QuoteSample) => number | undefined): number | undefined => {
      const pairs: [number, number][] = [];
      for (const { q, r } of qs) {
        const p = price(q);
        if (p !== undefined) pairs.push([usd(q.instrument, q.naive - q.model, r.delivery!), usd(q.instrument, p - q.model, r.delivery!)]);
      }
      return slope(pairs);
    };
    rows.push({
      label: `${k * 5 + 5}-${k * 5} min before`,
      samples: xs.length,
      times: times.size,
      midNaiveShare: share((q) => (q.bid + q.ask) / 2),
      markNaiveShare: share((q) => q.mark),
      modelSd: median(xs.map(({ s }) => s.modelSd))!,
      naive: ratio((s) => s.naiveSd)!,
      bid: ratio((s) => s.bidSd),
      mid: ratio((s) => s.midSd),
      ask: ratio((s) => s.askSd),
      mark: ratio((s) => s.markSd),
      realizedZ: z.length > 0 ? Math.sqrt(mean(z)) : undefined,
    });
  }
  return rows;
}

function tradingRows(results: readonly ExpiryResult[]): TradingRow[] {
  const traders = new Map<string, { role: Role; latencyMs: number }>();
  for (const r of results) for (const t of r.traders) traders.set(`${t.role}|${t.latencyMs}`, { role: t.role, latencyMs: t.latencyMs });
  const order = [...traders.values()].sort((a, b) => (a.role === b.role ? a.latencyMs - b.latencyMs : a.role === 'taker' ? -1 : 1));
  return order.map(({ role, latencyMs }) => {
    const fills: { t: SimTrade; delivery: number; date: string }[] = [];
    let orders = 0;
    let missed = 0;
    for (const r of results) {
      const s = r.traders.find((x) => x.role === role && x.latencyMs === latencyMs);
      orders += s?.orders ?? 0;
      missed += s?.missed ?? 0;
      for (const t of r.trades) if (t.role === role && t.latencyMs === latencyMs && t.pnlUsd !== undefined) fills.push({ t, delivery: r.delivery!, date: r.date });
    }
    const contracts = fills.reduce((a, f) => a + f.t.amount, 0);
    const perExpiry = results.map((r) => {
      const mine = fills.filter((f) => f.date === r.date);
      return { date: r.date, pnlUsd: mine.reduce((a, f) => a + f.t.pnlUsd!, 0), fills: mine.length };
    });
    const pnls = perExpiry.map((e) => e.pnlUsd);
    return {
      role,
      latencyMs,
      orders,
      fills: fills.length,
      missed,
      contracts,
      buys: fills.filter((f) => f.t.side === 'buy').length,
      sells: fills.filter((f) => f.t.side === 'sell').length,
      feesUsd: fills.reduce((a, f) => a + usd(f.t.instrument, f.t.fee, f.delivery), 0),
      pnlUsd: pnls.reduce((a, b) => a + b, 0),
      winRate: fills.length > 0 ? fills.filter((f) => f.t.pnlUsd! > 0).length / fills.length : undefined,
      expectedPerContract: contracts > 0 ? fills.reduce((a, f) => a + f.t.edgeUsd * f.t.amount, 0) / contracts : undefined,
      realizedPerContract: contracts > 0 ? fills.reduce((a, f) => a + f.t.pnlUsd!, 0) / contracts : undefined,
      perExpiry,
      perExpiryInterval: pnls.length >= 5 ? bootstrapMeanInterval(pnls, { seed: 7 }) : undefined,
    };
  });
}

function decide(scored: number, trading: TradingRow[]): { verdict: Verdict; reason: string } {
  if (scored < MIN_EXPIRIES_FOR_VERDICT) {
    return {
      verdict: 'NOT_ENOUGH_DATA',
      reason: `${scored} scored expir${scored === 1 ? 'y' : 'ies'}; a verdict needs at least ${MIN_EXPIRIES_FOR_VERDICT}. Numbers below are descriptive only.`,
    };
  }
  // Judge the slowest taker: an edge that needs the fastest fills belongs to faster firms. The maker is an upper bound and never decides.
  const takers = trading.filter((t) => t.role === 'taker');
  const slow = takers[takers.length - 1];
  if (!slow || !slow.perExpiryInterval || slow.fills === 0) return { verdict: 'NO_EDGE', reason: 'the simulated takers found nothing to trade after fees' };
  const ci = slow.perExpiryInterval;
  const range = `${money(ci.lo)} to ${money(ci.hi)}`;
  if (ci.lo > 0) return { verdict: 'EDGE_IN_SIMULATION', reason: `at ${slow.latencyMs} ms the 95% interval of taker P&L per expiry is above zero (${range})` };
  if (ci.hi < 0) return { verdict: 'NO_EDGE', reason: `at ${slow.latencyMs} ms the 95% interval of taker P&L per expiry is below zero (${range})` };
  return { verdict: 'INCONCLUSIVE', reason: `at ${slow.latencyMs} ms the 95% interval of taker P&L per expiry spans zero (${range})` };
}

const f = (x: number | undefined, d = 2): string => (x === undefined || !Number.isFinite(x) ? '-' : x.toFixed(d));
function money(x: number): string {
  return `${x < 0 ? '-' : ''}$${Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

export function formatReport(r: ReplayReport): string {
  const L: string[] = [];
  const title = `Deribit ${r.currency} options: settlement-average replay`;
  L.push(title, '='.repeat(title.length), `Verdict: ${r.verdict}. ${r.verdictReason}`, '');
  L.push(`Expiries: ${r.expiries.length} replayed, ${r.scored} scored.`);
  for (const e of r.expiries) {
    const skipped = Object.entries(e.skipped).map(([k, v]) => `${k} ${v}`).join(', ');
    L.push(
      `  ${e.date}: delivery ${e.delivery ?? 'unknown'} (${e.source})${e.partial ? ', PARTIAL window' : ''}, ${e.evaluations} decision times` + (skipped ? `, skipped: ${skipped}` : ''),
    );
  }
  L.push('');
  const pct = (x: number | undefined) => (x === undefined ? '-' : `${(x * 100).toFixed(0)}%`);
  L.push('1. Does the market price the average, or the index at 08:00? (options in play)');
  L.push('                                     naive share       model   implied sd / model sd');
  L.push('   window            options times    mid   mark          sd   naive    mid   mark   realized z');
  for (const s of r.spread) {
    L.push(
      `   ${s.label.padEnd(17)} ${String(s.samples).padStart(7)} ${String(s.times).padStart(5)} ${pct(s.midNaiveShare).padStart(6)} ${pct(s.markNaiveShare).padStart(6)} ${`$${f(s.modelSd, 1)}`.padStart(11)} ${f(
        s.naive,
      ).padStart(7)} ${f(s.mid).padStart(6)} ${f(s.mark).padStart(6)} ${f(s.realizedZ).padStart(12)}`,
    );
  }
  L.push("   (naive share: how much of the naive model's mispricing is in the price. 0% = priced on the average, like the model;");
  L.push('    100% = priced as if the index at 08:00 alone counted. implied sd / model sd: tick and spread push it above 1 even in');
  L.push('    a market quoting the model; "-" = undefined for most options. realized z ~ 1 over many expiries if the model is right.)');
  L.push('');
  L.push(`2. Predicting the payoff, options in play (USD per contract; ${r.inPlay.far} far-away samples left out)`);
  for (const p of r.prediction) L.push(`   ${p.source.padEnd(6)} RMSE ${f(p.rmseUsd).padStart(9)}   bias (price - payoff) ${f(p.biasUsd).padStart(9)}   n=${p.samples}`);
  if (r.brier) L.push(`   P(in the money) Brier score: model ${f(r.brier.model, 4)}, naive ${f(r.brier.naive, 4)} (n=${r.brier.samples}; lower is better)`);
  L.push('');
  L.push('3. Mispricing by distance from the money, in model sd (USD per contract, all samples)');
  L.push('   band                        n   mid-model  mid-naive  mark-model  half-spread');
  for (const m of r.moneyness) {
    L.push(
      `   ${m.label.padEnd(25)} ${String(m.samples).padStart(5)} ${f(m.midMinusModel).padStart(10)} ${f(m.midMinusNaive).padStart(10)} ${f(m.markMinusModel).padStart(11)} ${f(m.halfSpread).padStart(12)}`,
    );
  }
  L.push('');
  if (r.frictionless) {
    L.push(`4. Frictionless check (1 contract at the mid in the model's direction, no fees, in play): mean ${f(r.frictionless.meanUsd)} USD, n=${r.frictionless.samples}`);
    for (const e of r.frictionless.perExpiry) L.push(`   ${e.date}: ${f(e.meanUsd)} USD (n=${e.samples})`);
    L.push('   (negative: the model knows less than the mid; positive is necessary, not sufficient)');
    L.push('');
  }
  L.push('5. Simulated trading, held to settlement, after trading and delivery fees');
  L.push('   trader         orders  fills  missed  buys  sells  contracts      fees        P&L   win%  expected/ctr  realized/ctr');
  for (const t of r.trading) {
    const who = `${t.role} ${t.latencyMs} ms`;
    L.push(
      `   ${who.padEnd(13)} ${String(t.orders).padStart(7)} ${String(t.fills).padStart(6)} ${String(t.missed).padStart(7)} ${String(t.buys).padStart(5)} ${String(t.sells).padStart(6)} ${f(
        t.contracts,
        1,
      ).padStart(10)} ${money(t.feesUsd).padStart(9)} ${money(t.pnlUsd).padStart(10)} ${t.winRate === undefined ? '     -' : `${(t.winRate * 100).toFixed(0)}%`.padStart(6)} ${f(
        t.expectedPerContract,
      ).padStart(13)} ${f(t.realizedPerContract).padStart(13)}`,
    );
    if (t.perExpiryInterval) L.push(`                 P&L per expiry: mean ${money(mean(t.perExpiry.map((e) => e.pnlUsd)))}, 95% interval ${money(t.perExpiryInterval.lo)} to ${money(t.perExpiryInterval.hi)}`);
  }
  L.push('   (maker = an upper bound: every taker trade on its side while its quote was best is assumed to have been ours)');
  return L.join('\n');
}
