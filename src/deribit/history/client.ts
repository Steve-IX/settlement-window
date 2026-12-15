import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { gunzipSync, gzipSync } from 'zlib';
import type { Currency } from '../types.js';

/**
 * Deribit's public trade history (history.deribit.com), free and without an
 * account. Checked 2026-12-05: `public/get_last_trades_by_currency_and_time`
 * serves every trade back to early December 2024 (about two years; the
 * per-instrument call keeps less), with the index price at each trade. It
 * has no order books.
 *
 * Trades are fetched in blocks (6 h of options, 1 h of futures: about one to
 * three pages of 1,000 each), paging forward by timestamp with duplicates
 * dropped by trade id. Each finished block is cached on disk, so a long fetch
 * resumes where it stopped.
 */

export type HistoryKind = 'option' | 'future';

/** One trade as Deribit returns it (fields used by the studies). */
export interface HistoryTrade {
  trade_id: string;
  trade_seq?: number;
  instrument_name: string;
  timestamp: number;
  price: number;
  amount: number;
  direction: 'buy' | 'sell';
  index_price: number;
  mark_price?: number;
  /** Implied volatility of the trade price, percent (options). */
  iv?: number;
  block_trade_id?: string;
  combo_id?: string;
  liquidation?: string;
}

export interface HistoryClientOptions {
  baseUrl?: string;
  cacheDir?: string;
  concurrency?: number;
  /** Minimum gap between request starts (ms): Deribit limits unauthenticated requests per IP. */
  minIntervalMs?: number;
  maxRetries?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
}

const HOUR = 3_600_000;
const PAGE = 1000;
/** Cache block length by kind: options trade far less than futures. */
export const BLOCK_MS: Record<HistoryKind, number> = { option: 6 * HOUR, future: HOUR };

export class DeribitHistoryClient {
  readonly stats = { requests: 0, cachedBlocks: 0, fetchedBlocks: 0, retries: 0, trades: 0 };
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private active = 0;
  private readonly queue: (() => void)[] = [];
  private nextStart = 0;

  constructor(private readonly o: HistoryClientOptions = {}) {
    this.baseUrl = (o.baseUrl ?? 'https://history.deribit.com/api/v2').replace(/\/$/, '');
    this.fetchImpl = o.fetch ?? fetch;
    this.sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** Every trade of `currency`/`kind` with from <= timestamp < to, in time order. */
  async trades(currency: Currency, kind: HistoryKind, from: number, to: number): Promise<HistoryTrade[]> {
    const size = BLOCK_MS[kind];
    const blocks: number[] = [];
    for (let b = Math.floor(from / size) * size; b < to; b += size) blocks.push(b);
    const parts = await Promise.all(blocks.map((b) => this.block(currency, kind, b)));
    return parts.flat().filter((t) => t.timestamp >= from && t.timestamp < to);
  }

  /** One block of trades (see BLOCK_MS), cached once it is in the past. */
  async block(currency: Currency, kind: HistoryKind, blockStart: number): Promise<HistoryTrade[]> {
    const size = BLOCK_MS[kind];
    if (blockStart % size !== 0) throw new Error(`a ${kind} block must start on a multiple of ${size / HOUR} h`);
    const iso = new Date(blockStart).toISOString();
    const path = this.o.cacheDir ? join(this.o.cacheDir, currency.toLowerCase(), kind, iso.slice(0, 10), `${iso.slice(11, 13)}+${size / HOUR}h.jsonl.gz`) : undefined;
    if (path && existsSync(path)) {
      try {
        const text = gunzipSync(readFileSync(path)).toString('utf8');
        this.stats.cachedBlocks++;
        return text.length === 0 ? [] : text.trimEnd().split('\n').map((l) => JSON.parse(l) as HistoryTrade);
      } catch {
        /* damaged: fetch again */
      }
    }
    const end = blockStart + size - 1; // Deribit's end_timestamp is inclusive
    const out: HistoryTrade[] = [];
    const seen = new Set<string>();
    let start = blockStart;
    for (;;) {
      const page = await this.page(currency, kind, start, end);
      for (const t of page.trades) {
        if (t.timestamp < blockStart || t.timestamp > end || seen.has(String(t.trade_id))) continue;
        seen.add(String(t.trade_id));
        out.push(t);
      }
      if (!page.has_more || page.trades.length === 0) break;
      const last = page.trades[page.trades.length - 1]!.timestamp;
      // A full page of one millisecond cannot be paged by time; step past it (logged, it should not happen).
      if (last <= start) {
        this.o.log?.(`${currency} ${kind}: more than ${PAGE} trades at ${new Date(start).toISOString()}; some skipped`);
        start += 1;
      } else start = last;
    }
    out.sort((a, b) => a.timestamp - b.timestamp || (a.trade_seq ?? 0) - (b.trade_seq ?? 0));
    this.stats.fetchedBlocks++;
    this.stats.trades += out.length;
    // Cache only blocks that are over (a later fetch of the current one must see new trades).
    if (path && blockStart + size < Date.now() - 60_000) {
      mkdirSync(dirname(path), { recursive: true });
      const tmp = `${path}.${process.pid}.tmp`;
      writeFileSync(tmp, gzipSync(out.map((t) => JSON.stringify(slim(t))).join('\n') + (out.length ? '\n' : '')));
      renameSync(tmp, path);
    }
    return out;
  }

  private async page(currency: Currency, kind: HistoryKind, start: number, end: number): Promise<{ trades: HistoryTrade[]; has_more: boolean }> {
    const url =
      `${this.baseUrl}/public/get_last_trades_by_currency_and_time?` +
      new URLSearchParams({ currency, kind, start_timestamp: String(start), end_timestamp: String(end), count: String(PAGE), sorting: 'asc' }).toString();
    const maxRetries = this.o.maxRetries ?? 8;
    for (let attempt = 0; ; attempt++) {
      await this.slot();
      let detail = '';
      let wait = Math.min(60_000, 1000 * 2 ** attempt);
      try {
        this.stats.requests++;
        const res = await this.fetchImpl(url, { headers: { accept: 'application/json', 'user-agent': 'deribit-research' }, signal: AbortSignal.timeout(this.o.timeoutMs ?? 30_000) });
        const body = (await res.json()) as { result?: { trades: HistoryTrade[]; has_more: boolean }; error?: { code: number; message: string } };
        if (res.ok && body.result) return body.result;
        detail = body.error ? `${body.error.message} (${body.error.code})` : `HTTP ${res.status}`;
        // 10028 too_many_requests / HTTP 429: slow down; other errors are not retried unless 5xx.
        if (body.error?.code === 10028 || res.status === 429) wait = Math.max(wait, 5000);
        else if (res.status < 500) throw new Error(`Deribit history: ${detail}`);
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('Deribit history:')) throw err;
        detail = err instanceof Error ? err.message : String(err);
      } finally {
        this.release();
      }
      if (attempt >= maxRetries) throw new Error(`Deribit history: giving up after ${attempt + 1} attempts (${detail})`);
      this.stats.retries++;
      this.o.log?.(`Deribit history: ${detail}; retrying in ${(wait / 1000).toFixed(0)} s`);
      await this.sleep(wait);
    }
  }

  /** Concurrency limit plus a minimum gap between request starts. */
  private async slot(): Promise<void> {
    const limit = Math.max(1, this.o.concurrency ?? 4);
    while (this.active >= limit) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    const gap = this.o.minIntervalMs ?? 100;
    const now = Date.now();
    const at = Math.max(now, this.nextStart);
    this.nextStart = at + gap;
    if (at > now) await this.sleep(at - now);
  }

  private release(): void {
    this.active--;
    this.queue.shift()?.();
  }
}

/** Keep what the studies use (the cache stays small). */
function slim(t: HistoryTrade): HistoryTrade {
  return {
    trade_id: String(t.trade_id),
    ...(t.trade_seq !== undefined ? { trade_seq: t.trade_seq } : {}),
    instrument_name: t.instrument_name,
    timestamp: t.timestamp,
    price: t.price,
    amount: t.amount,
    direction: t.direction,
    index_price: t.index_price,
    ...(t.mark_price !== undefined ? { mark_price: t.mark_price } : {}),
    ...(t.iv !== undefined ? { iv: t.iv } : {}),
    ...(t.block_trade_id !== undefined ? { block_trade_id: t.block_trade_id } : {}),
    ...(t.combo_id !== undefined ? { combo_id: t.combo_id } : {}),
    ...(t.liquidation !== undefined ? { liquidation: t.liquidation } : {}),
  };
}
