import type { OptionSpec } from './types.js';

/**
 * States after which an instrument no longer trades (its book subscription can go).
 *
 * Observed on instrument.state (2026-12-05): at the daily 08:00 settlement
 * EVERY option goes to `settlement` and back to `open` a few seconds later;
 * only the expiring ones go on to `delivered`. New listings start `inactive`
 * and then open. So `settlement`, `inactive` and `halted` are transient.
 */
const TERMINAL_STATES = new Set(['delivered', 'archivized', 'closed', 'terminated', 'deactivated']);
/** A terminal state is trusted only this close to the instrument's expiry (or after it). */
const TERMINAL_GUARD_MS = 60 * 60_000;

export interface TrackingChange {
  added: string[];
  removed: string[];
  expiries: number[];
}

/**
 * The option chain of one currency and the subset whose full order books are
 * recorded: every strike of the `trackExpiries` nearest expiries. The nearest
 * expiry is the one the settlement-average edge is about; the next one is
 * recorded too so that the book history is already there when it becomes the
 * nearest.
 */
export class InstrumentTracker {
  readonly specs = new Map<string, OptionSpec>();
  private trackedSet = new Set<string>();
  private expiries: number[] = [];

  constructor(private readonly trackExpiries: number) {
    if (!(trackExpiries >= 1)) throw new Error('trackExpiries must be >= 1');
  }

  /** Replace the known chain (startup, daily reload). */
  setChain(specs: OptionSpec[]): void {
    this.specs.clear();
    for (const s of specs) this.specs.set(s.name, s);
  }

  /** Add one listing (instrument created after the last full load). */
  addSpec(spec: OptionSpec): void {
    this.specs.set(spec.name, spec);
  }

  /**
   * An instrument reported a terminal state. Returns true if it was tracked
   * and should be dropped. A terminal state more than an hour before the
   * instrument's expiry is ignored: dropping a live book by mistake loses
   * data, keeping a dead one costs nothing (its book just goes quiet).
   */
  onTerminalState(name: string, state: string, nowMs: number): boolean {
    if (!TERMINAL_STATES.has(state)) return false;
    const spec = this.specs.get(name);
    if (spec && spec.expiry - nowMs > TERMINAL_GUARD_MS) return false;
    this.specs.delete(name);
    return this.trackedSet.has(name);
  }

  isTerminal(state: string): boolean {
    return TERMINAL_STATES.has(state);
  }

  get tracked(): ReadonlySet<string> {
    return this.trackedSet;
  }

  get trackedExpiries(): readonly number[] {
    return this.expiries;
  }

  isTracked(name: string): boolean {
    return this.trackedSet.has(name);
  }

  /** True if this expiry is one of the tracked ones. */
  isTrackedExpiry(expiry: number): boolean {
    return this.expiries.includes(expiry);
  }

  /** The earliest tracked expiry still in the future, if any. */
  nextExpiry(nowMs: number): number | undefined {
    return this.expiries.find((e) => e > nowMs);
  }

  /**
   * Recompute the tracked set for time `nowMs`: the `trackExpiries` nearest
   * expiries strictly after now. Returns what changed.
   */
  recompute(nowMs: number): TrackingChange {
    const expiries = [...new Set([...this.specs.values()].map((s) => s.expiry))].filter((e) => e > nowMs).sort((a, b) => a - b);
    this.expiries = expiries.slice(0, this.trackExpiries);
    const next = new Set([...this.specs.values()].filter((s) => this.expiries.includes(s.expiry)).map((s) => s.name));
    const added = [...next].filter((n) => !this.trackedSet.has(n)).sort();
    const removed = [...this.trackedSet].filter((n) => !next.has(n)).sort();
    this.trackedSet = next;
    return { added, removed, expiries: [...this.expiries] };
  }
}
