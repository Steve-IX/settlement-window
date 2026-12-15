import { appendFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { DeribitReplay, REPLAY_INPUT_TYPES, type ExpiryResult, type OrderIntent, type ReplayConfig, type SimTrade } from './replay/expiryReplay.js';
import type { Currency, DeribitEvent } from './types.js';

/**
 * The live engine in shadow mode: the replay's strategy, fed the recorder's
 * events as they arrive, logging every order it would send, every simulated
 * fill and each day's result. No orders are sent.
 *
 * It runs the same code as the replay and the forward test, so what it logs
 * live must match what they compute from the recording afterwards; the extra
 * it measures is timing: how long after each decision point the decision was
 * actually made (`lagMs`, wall clock against the decision's server time).
 * Errors are caught and counted: the shadow must never stop the recorder.
 */

export type ShadowRecord =
  | ({ kind: 'order'; wall: number; lagMs: number } & OrderIntent)
  | ({ kind: 'fill'; wall: number } & SimTrade)
  | {
      kind: 'result';
      wall: number;
      date: string;
      delivery: number | undefined;
      deliverySource: ExpiryResult['deliverySource'];
      evaluations: number;
      skipped: number;
      traders: { role: string; latencyMs: number; orders: number; fills: number; contracts: number; pnlUsd: number }[];
    }
  | { kind: 'error'; wall: number; message: string };

export interface ShadowOptions {
  currency: Currency;
  /** Where records go (default: data/deribit-shadow/<date>/<currency>.jsonl by the record's wall-clock date). */
  write?: (rec: ShadowRecord) => void;
  dir?: string;
  now?: () => number;
  config?: Partial<ReplayConfig>;
  /** Told about each finished day (for the recorder's log). */
  onResult?: (summary: Extract<ShadowRecord, { kind: 'result' }>) => void;
}

export class ShadowTrader {
  readonly stats = { events: 0, orders: 0, fills: 0, results: 0, errors: 0 };
  private readonly replay: DeribitReplay;
  private readonly write: (rec: ShadowRecord) => void;
  private readonly now: () => number;

  constructor(o: ShadowOptions) {
    this.now = o.now ?? (() => Date.now());
    const dir = o.dir ?? 'data/deribit-shadow';
    this.write =
      o.write ??
      ((rec) => {
        const day = new Date(rec.wall).toISOString().slice(0, 10);
        const path = join(dir, day);
        mkdirSync(path, { recursive: true });
        appendFileSync(join(path, `${o.currency.toLowerCase()}.jsonl`), `${JSON.stringify(rec)}\n`);
      });
    this.replay = new DeribitReplay(o.currency, o.config ?? {}, {
      onOrder: (x) => {
        this.stats.orders++;
        const wall = this.now();
        this.emit({ kind: 'order', wall, lagMs: wall - x.decidedAt, ...x });
      },
      onFill: (t) => {
        this.stats.fills++;
        this.emit({ kind: 'fill', wall: this.now(), ...t });
      },
      onResult: (r) => {
        this.stats.results++;
        const summary = summarize(r, this.now());
        this.emit(summary);
        o.onResult?.(summary);
      },
    });
  }

  /** Feed one recorded event, as it arrives. Never throws. */
  onEvent(ev: DeribitEvent): void {
    if (!REPLAY_INPUT_TYPES.has(ev.type)) return;
    this.stats.events++;
    try {
      this.replay.onEvent(ev);
    } catch (err) {
      this.fail(err);
    }
  }

  private emit(rec: ShadowRecord): void {
    try {
      this.write(rec);
    } catch (err) {
      this.stats.errors++;
      void err; // a full disk or the like: the recorder reports those itself
    }
  }

  private fail(err: unknown): void {
    this.stats.errors++;
    // The first few in full; then quietly counted (an error on every event would flood the log).
    if (this.stats.errors <= 5) this.emit({ kind: 'error', wall: this.now(), message: err instanceof Error ? (err.stack ?? err.message) : String(err) });
  }
}

function summarize(r: ExpiryResult, wall: number): Extract<ShadowRecord, { kind: 'result' }> {
  return {
    kind: 'result',
    wall,
    date: r.date,
    delivery: r.delivery,
    deliverySource: r.deliverySource,
    evaluations: r.evaluations,
    skipped: Object.values(r.skipped).reduce((a, b) => a + b, 0),
    traders: r.traders.map((t) => {
      const mine = r.trades.filter((x) => x.role === t.role && x.latencyMs === t.latencyMs);
      return {
        role: t.role,
        latencyMs: t.latencyMs,
        orders: t.orders,
        fills: mine.length,
        contracts: mine.reduce((a, x) => a + x.amount, 0),
        pnlUsd: mine.reduce((a, x) => a + (x.pnlUsd ?? 0), 0),
      };
    }),
  };
}
