/**
 * Deribit index prints as received, with the two questions both the live
 * settlement check and the replay ask of them:
 *
 * - What did the index read at time t? The latest print at or before t.
 *   Deribit publishes the index about once a second but only when it changes,
 *   so a print up to `maxStaleMs` old still holds; a value is never carried
 *   across a disconnect, when the index may have moved unseen.
 * - How volatile is it? Realized variance per second from returns sampled on a
 *   regular grid, which is what a random walk of the settlement samples needs.
 */
export interface IndexPrint {
  ts: number;
  price: number;
}

export class IndexHistory {
  private readonly ts: number[] = [];
  private readonly px: number[] = [];
  private readonly breaks: number[] = [];

  constructor(
    /** How much history to keep (ms before the latest print). */
    private readonly keepMs = 3 * 3_600_000,
    /** Longest the index may go without a print and still be read. */
    private readonly maxStaleMs = 10_000,
  ) {}

  add(ts: number, price: number): void {
    if (!(price > 0) || !Number.isFinite(ts)) return;
    const n = this.ts.length;
    if (n > 0 && ts < this.ts[n - 1]!) return;
    this.ts.push(ts);
    this.px.push(price);
    this.trim(ts);
  }

  /** The feed dropped at `ts`. */
  onBreak(ts: number): void {
    this.breaks.push(ts);
    while (this.breaks.length > 0 && this.breaks[0]! < ts - this.keepMs) this.breaks.shift();
  }

  get size(): number {
    return this.ts.length;
  }

  last(): IndexPrint | undefined {
    const n = this.ts.length;
    return n > 0 ? { ts: this.ts[n - 1]!, price: this.px[n - 1]! } : undefined;
  }

  /** Prints with from <= ts <= to. */
  between(from: number, to: number): IndexPrint[] {
    const out: IndexPrint[] = [];
    for (let i = this.lowerBound(from); i < this.ts.length && this.ts[i]! <= to; i++) out.push({ ts: this.ts[i]!, price: this.px[i]! });
    return out;
  }

  /** The index value at `t` (latest print at or before it), unless too stale or the feed broke in between. */
  valueAt(t: number): number | undefined {
    const i = this.upperBound(t) - 1; // last print with ts <= t
    if (i < 0) return undefined;
    const pts = this.ts[i]!;
    if (t - pts > this.maxStaleMs) return undefined;
    for (const b of this.breaks) if (b > pts && b <= t) return undefined;
    return this.px[i]!;
  }

  /**
   * Realized variance rate ($^2 per second) over [now - lookbackMs, now] from
   * returns over `stepMs`. Returns undefined with fewer than `minReturns`
   * usable returns (missing values are skipped, not bridged).
   */
  varianceRate(nowMs: number, lookbackMs: number, stepMs: number, minReturns = 20): number | undefined {
    let sum = 0;
    let n = 0;
    let prev = this.valueAt(nowMs - lookbackMs);
    for (let t = nowMs - lookbackMs + stepMs; t <= nowMs + 1e-9; t += stepMs) {
      const v = this.valueAt(t);
      if (v !== undefined && prev !== undefined) {
        sum += (v - prev) ** 2;
        n++;
      }
      prev = v;
    }
    return n >= minReturns ? sum / (n * (stepMs / 1000)) : undefined;
  }

  /** First index with ts > t. */
  private upperBound(t: number): number {
    let lo = 0;
    let hi = this.ts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.ts[mid]! <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** First index with ts >= t. */
  private lowerBound(t: number): number {
    let lo = 0;
    let hi = this.ts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.ts[mid]! < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  private trim(latest: number): void {
    const cutoff = latest - this.keepMs;
    if (this.ts.length === 0 || this.ts[0]! >= cutoff) return;
    const k = this.lowerBound(cutoff);
    // Trimming is amortised: only once a good chunk is stale.
    if (k < 4096 && k < this.ts.length / 2) return;
    this.ts.splice(0, k);
    this.px.splice(0, k);
  }
}
