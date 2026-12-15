import { IndexHistory } from './indexHistory.js';
import { DERIBIT_SETTLEMENT, settlementTicks } from './model/settlementPricing.js';

/**
 * Rebuilds Deribit's delivery price from the index prints this process
 * received, and checks it against the official value every day.
 *
 * The rule (DERIBIT_SETTLEMENT, measured 2026-12-05): 450 samples at 07:30:00,
 * 07:30:04, ..., 07:59:56, each the latest index print ~20 ms after the
 * sample time. The check scores that rule and two controls, and also backs
 * every individual sample out of Deribit's own running estimate
 * (estimated_expiration_price) to count how many of our sampled values agree
 * with Deribit's. If Deribit ever changes the rule, both numbers show it.
 *
 * Deribit publishes its index about once a second but only when the value
 * changes, so a missing print is not missing data; a dropped connection is.
 * Coverage therefore counts samples with a usable value, and a value is never
 * carried across a disconnect.
 */

export interface SettlementCandidate {
  method: string;
  value: number;
  /** value - official, USD. */
  errUsd: number;
  errBps: number;
  samples: number;
}

/** Our sampled index values against the samples implied by Deribit's running estimate. */
export interface TickAgreement {
  /** Samples both sides have. */
  compared: number;
  /** Of those, the ones that agree to the cent (allowing for the estimate's 2-decimal rounding). */
  matched: number;
  /** Average of the implied samples, when all of them could be backed out (should equal the official price). */
  impliedAverage?: number;
}

export interface SettlementCheck {
  expiry: number;
  date: string;
  official: number;
  windowSec: number;
  tickSec: number;
  totalTicks: number | undefined;
  /** Index prints received inside the window. */
  indexPrints: number;
  /** Share of the rule's samples for which this recorder had a value. The rule's average needs all of them: below 1, not scored. */
  coverage: number;
  /** Deribit's own last running estimate before expiry. */
  lastEstimate: { price: number; ts: number; leftTicks?: number; totalTicks?: number } | undefined;
  candidates: SettlementCandidate[];
  /** Closest reconstruction from our own index prints (the running estimate is not a reconstruction). */
  best: SettlementCandidate | undefined;
  /**
   * The rule held: the samples backed out of Deribit's estimate average to the
   * official price (to the cent), at least 98% of ours agree with them, and our
   * reconstruction is within 0.02 bps (or the cent rounding, if larger). Ours cannot be exact every day: a print
   * landing within milliseconds of a sample can go either way, and BTC moves
   * dollars a second.
   */
  ruleConfirmed: boolean;
  ticks: TickAgreement;
}

interface Estimate {
  ts: number;
  price: number;
  leftTicks?: number;
  totalTicks?: number;
}

export const RULE_METHOD = 'Deribit rule (ticks from window open)';

export class SettlementWatcher {
  private readonly index: IndexHistory;
  private readonly estimates: Estimate[] = [];
  private totalTicksSeen: number | undefined;

  constructor(
    private readonly windowSec: number = DERIBIT_SETTLEMENT.windowSec,
    private readonly defaultTickSec: number = DERIBIT_SETTLEMENT.tickSec,
    private readonly sampleDelayMs: number = DERIBIT_SETTLEMENT.sampleDelayMs,
    /** How much history to keep (ms). */
    keepMs = 50 * 60_000,
    /** Longest the index may go without a print and still be read (it only prints on change). */
    maxStaleMs = 10_000,
  ) {
    this.index = new IndexHistory(keepMs, maxStaleMs);
  }

  onIndex(ts: number, price: number): void {
    this.index.add(ts, price);
  }

  onEstimate(ts: number, price: number, estimated: boolean, leftTicks?: number, totalTicks?: number): void {
    if (!estimated) return;
    if (totalTicks !== undefined && totalTicks > 0) this.totalTicksSeen = totalTicks;
    this.estimates.push({ ts, price, ...(leftTicks !== undefined ? { leftTicks } : {}), ...(totalTicks !== undefined ? { totalTicks } : {}) });
    while (this.estimates.length > 2000) this.estimates.shift();
  }

  /** The Deribit connection dropped at `ts`: values before it are not carried past it. */
  onBreak(ts: number): void {
    this.index.onBreak(ts);
  }

  /** Score reconstructions of the delivery price of the expiry at `expiry` against the official value. */
  check(expiry: number, official: number, date: string): SettlementCheck {
    const start = expiry - this.windowSec * 1000;
    const tickSec = this.totalTicksSeen ? this.windowSec / this.totalTicksSeen : this.defaultTickSec;
    const n = Math.round(this.windowSec / tickSec);
    const inWindow = this.index.between(start, expiry);
    const delay = this.sampleDelayMs;
    const ruleTimes = settlementTicks(expiry, this.windowSec, tickSec, 'start').map((t) => t + delay);
    const shiftedTimes = settlementTicks(expiry, this.windowSec, tickSec, 'end').map((t) => t + delay);
    const ruleValues = ruleTimes.map((t) => this.index.valueAt(t));
    const covered = ruleValues.filter((v) => v !== undefined).length;
    const coverage = covered / n;

    const candidates: SettlementCandidate[] = [];
    const score = (method: string, values: number[]): void => {
      if (values.length === 0) return;
      const value = values.reduce((a, b) => a + b, 0) / values.length;
      const errUsd = value - official;
      candidates.push({ method, value, errUsd, errBps: (errUsd / official) * 1e4, samples: values.length });
    };
    /** All values, or none: a partial average is not a reconstruction. */
    const complete = (values: (number | undefined)[]): number[] => (values.every((v) => v !== undefined) ? (values as number[]) : []);
    score(RULE_METHOD, complete(ruleValues));
    score('control: ticks shifted to end at expiry', complete(shiftedTimes.map((t) => this.index.valueAt(t))));
    score('control: every index print in the window', inWindow.map((p) => p.price));
    const lastEst = [...this.estimates].reverse().find((e) => e.ts <= expiry + 1000 && e.ts >= start);
    if (lastEst) {
      const errUsd = lastEst.price - official;
      candidates.push({ method: "Deribit's last running estimate", value: lastEst.price, errUsd, errBps: (errUsd / official) * 1e4, samples: 1 });
    }

    const scored = covered === n;
    const reconstructions = candidates.filter((c) => c.method !== "Deribit's last running estimate");
    const rule = candidates.find((c) => c.method === RULE_METHOD);
    const ticks = this.tickAgreement(start, n, ruleValues);
    const ruleConfirmed =
      scored &&
      rule !== undefined &&
      Math.abs(rule.errUsd) <= Math.max(0.0051, official * 2e-6) &&
      ticks.impliedAverage !== undefined &&
      Math.abs(ticks.impliedAverage - official) <= 0.0051 && // the official price is rounded to the cent
      ticks.compared === n &&
      ticks.matched >= 0.98 * ticks.compared;
    // At this precision the ranking is noise: a confirmed rule is the best match.
    const best = !scored ? undefined : ruleConfirmed ? rule : [...reconstructions].sort((a, b) => Math.abs(a.errUsd) - Math.abs(b.errUsd))[0];
    return {
      expiry,
      date,
      official,
      windowSec: this.windowSec,
      tickSec,
      totalTicks: this.totalTicksSeen,
      indexPrints: inWindow.length,
      coverage,
      lastEstimate: lastEst,
      candidates,
      best,
      ruleConfirmed,
      ticks,
    };
  }

  /**
   * Deribit's running estimate during the window is
   *   est_k = (x_0 + ... + x_{k-1} + (n - k) * x_k) / n,   k = n - left_ticks,
   * i.e. the samples so far plus the current one projected over the rest
   * (verified: with one tick left it already equals the delivery price). So
   * each sample can be backed out in turn: x_k = (n * est_k - S_k) / (n - k).
   * The estimate is rounded to the cent, and that rounding is amplified
   * n / (n - k) times, so the tolerance grows towards the end of the window.
   */
  private tickAgreement(start: number, n: number, ours: (number | undefined)[]): TickAgreement {
    const byK = new Map<number, number>();
    for (const e of this.estimates) {
      if (e.leftTicks === undefined || e.totalTicks !== n || e.ts < start - 1000) continue;
      const k = n - e.leftTicks;
      if (k >= 0 && k < n && !byK.has(k)) byK.set(k, e.price);
    }
    let sum = 0;
    let compared = 0;
    let matched = 0;
    let k = 0;
    for (; k < n; k++) {
      const est = byK.get(k);
      if (est === undefined) break; // the recursion needs every estimate up to here
      const x = (n * est - sum) / (n - k);
      sum += x;
      const v = ours[k];
      if (v === undefined) continue;
      compared++;
      if (Math.abs(x - v) < 0.011 + (0.006 * n) / (n - k)) matched++;
    }
    return { compared, matched, ...(k === n ? { impliedAverage: sum / n } : {}) };
  }
}

/** UTC date (YYYY-MM-DD) Deribit labels a delivery price with. */
export function deliveryDate(expiry: number): string {
  return new Date(expiry).toISOString().slice(0, 10);
}
