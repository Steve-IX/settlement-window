/**
 * Time abstraction so the engine runs identically live and in replay.
 */
export interface Clock {
  now(): number;
}

export interface Scheduler {
  /** Run fn at (or as soon as possible after) atMs on this clock. */
  schedule(atMs: number, fn: () => void): void;
}

/**
 * Process-wide corrected wall clock. Window boundaries are defined in oracle
 * time, and consumer PCs are often a second or more off, so the live process
 * measures its offset against exchange time servers (see clockSync.ts) and
 * every live timestamp goes through this.
 */
export const wallClock = {
  /** local - true time, in ms. */
  offsetMs: 0,
  now(): number {
    return Date.now() - wallClock.offsetMs;
  },
};

export class RealClock implements Clock, Scheduler {
  now(): number {
    return wallClock.now();
  }

  schedule(atMs: number, fn: () => void): void {
    const delay = Math.max(0, atMs - wallClock.now());
    if (delay === 0) {
      setImmediate(fn);
    } else {
      setTimeout(fn, delay);
    }
  }
}

interface Task {
  at: number;
  seq: number;
  fn: () => void;
}

/** Deterministic simulated clock for replay/backtests and tests. */
export class SimClock implements Clock, Scheduler {
  private t: number;
  private seq = 0;
  private tasks: Task[] = [];

  constructor(startMs = 0) {
    this.t = startMs;
  }

  now(): number {
    return this.t;
  }

  schedule(atMs: number, fn: () => void): void {
    const task: Task = { at: Math.max(atMs, this.t), seq: this.seq++, fn };
    // Insertion keeps tasks sorted by (at, seq); task counts are small.
    let i = this.tasks.length;
    while (i > 0) {
      const prev = this.tasks[i - 1]!;
      if (prev.at < task.at || (prev.at === task.at && prev.seq < task.seq)) break;
      i--;
    }
    this.tasks.splice(i, 0, task);
  }

  /** Advance time, running every task due at or before targetMs in order. */
  advanceTo(targetMs: number): void {
    while (this.tasks.length > 0 && this.tasks[0]!.at <= targetMs) {
      const task = this.tasks.shift()!;
      this.t = Math.max(this.t, task.at);
      task.fn();
    }
    this.t = Math.max(this.t, targetMs);
  }

  /** Run every remaining task. */
  drain(): void {
    while (this.tasks.length > 0) {
      const task = this.tasks.shift()!;
      this.t = Math.max(this.t, task.at);
      task.fn();
    }
  }

  get pending(): number {
    return this.tasks.length;
  }
}
