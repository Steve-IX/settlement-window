import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { gunzipSync, gzipSync } from 'zlib';

/**
 * Tardis.dev historical data-feeds API: raw exchange messages exactly as
 * Tardis.dev's recorder received them, in slices of 1 to 10 minutes.
 *
 *   GET /v1/data-feeds/<exchange>?from=<day>&offset=<minute>&sliceSize=<1..10>&filters=[...]
 *
 * - The first day of every month is free: no API key needed. Any other day
 *   needs a key (`Authorization: Bearer`), which this client never logs.
 * - At most 50 symbols per request, summed over all filters.
 * - The server may answer with a shorter slice than asked (`x-slice-size`).
 * - Rate limit: `x-ratelimit-limit/remaining/reset-after` headers (2,000 a
 *   minute without a key when checked on 2026-12-05); 429 means wait.
 * - Free data allowance (about 335 MB a month without a key, 2026-12-05):
 *   past it, 429 code 277 for about 30 days. This client then tries
 *   one-minute slices with what is left, and stops (TardisAccessError) when
 *   those are refused too.
 *
 * Responses are cached on disk (gzip) by day, offset, size and filters, so an
 * interrupted import resumes and a re-conversion downloads nothing.
 */

export interface TardisFilter {
  channel: string;
  symbols: string[];
}

export interface TardisSlice {
  /** Minutes the slice covers, from `offset` (can be fewer than asked). */
  minutes: number;
  text: string;
  cached: boolean;
}

export interface TardisClientOptions {
  baseUrl?: string;
  apiKey?: string;
  /** Directory for cached slices; omit to disable the cache. */
  cacheDir?: string;
  /** Requests in flight at once. */
  concurrency?: number;
  /** Retries of failed requests (network, 5xx). */
  maxRetries?: number;
  /**
   * 429s waited out per request before giving up. Tardis.dev answers 429 both
   * for its request rate and for its free transfer allowance ("This account
   * has reached its data transfer limit"), with the seconds until it resets.
   */
  maxRateLimitWaits?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
}

export class TardisAccessError extends Error {}

/**
 * 429 with code 277, "This account has reached its data transfer limit": the
 * free data allowance is used up, with retry-after of about 30 days (seen on
 * 2026-12-05 after ~335 MB). A one-minute slice can still fit in what is left
 * when a ten-minute one does not.
 */
class TardisTransferLimitError extends Error {
  constructor(
    message: string,
    readonly retryAfterSec: number | undefined,
  ) {
    super(message);
  }
}

export const MAX_SYMBOLS_PER_REQUEST = 50;
export const MAX_SLICE_MINUTES = 10;
const USER_AGENT = 'deribit-replay-importer';
const CACHE_HEADER = '#tardis-slice minutes=';

export function isFreeDay(day: string): boolean {
  return /^\d{4}-\d{2}-01$/.test(day);
}

export class TardisClient {
  readonly stats = { requests: 0, cacheHits: 0, retries: 0, rateLimitWaits: 0, bytes: 0 };
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly concurrency: number;
  private active = 0;
  private readonly queue: (() => void)[] = [];
  /** Largest slice asked for; drops to 1 when a bigger one no longer fits the transfer allowance. */
  private sliceCap = MAX_SLICE_MINUTES;
  /** From the last response's rate-limit headers. */
  private remaining: number | undefined;
  private resetAt = 0;

  constructor(private readonly o: TardisClientOptions = {}) {
    this.baseUrl = (o.baseUrl ?? 'https://api.tardis.dev/v1').replace(/\/$/, '');
    this.fetchImpl = o.fetch ?? fetch;
    this.sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.concurrency = Math.max(1, o.concurrency ?? 6);
  }

  get hasKey(): boolean {
    return !!this.o.apiKey;
  }

  /** One slice of `minutes` (1-10) starting `offset` minutes after 00:00 UTC of `day`. */
  async slice(exchange: string, day: string, offset: number, minutes: number, filters: TardisFilter[]): Promise<TardisSlice> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`day must be YYYY-MM-DD, got ${day}`);
    if (!this.o.apiKey && !isFreeDay(day)) {
      throw new TardisAccessError(`${day}: only the first day of each month is free on Tardis.dev; set TARDIS_API_KEY for other days`);
    }
    if (!Number.isInteger(offset) || offset < 0) throw new Error(`bad offset ${offset}`);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_SLICE_MINUTES) throw new Error(`slice size must be 1-${MAX_SLICE_MINUTES} minutes`);
    const symbols = filters.reduce((a, f) => a + f.symbols.length, 0);
    if (symbols > MAX_SYMBOLS_PER_REQUEST) throw new Error(`${symbols} symbols in one request; Tardis.dev allows ${MAX_SYMBOLS_PER_REQUEST}`);
    if (filters.some((f) => f.symbols.length === 0)) throw new Error('every filter needs symbols (an empty list means every instrument on the exchange)');

    const filterJson = JSON.stringify(filters);
    // A slice cached at the size asked for, or at the size this run can still fetch.
    const ask = Math.min(minutes, this.sliceCap);
    for (const size of ask === minutes ? [minutes] : [minutes, ask]) {
      const path = this.cachePath(exchange, day, offset, size, filterJson);
      const hit = path ? readCache(path) : undefined;
      if (hit) {
        this.stats.cacheHits++;
        return { ...hit, cached: true };
      }
    }
    const url = `${this.baseUrl}/data-feeds/${exchange}?${new URLSearchParams({
      from: day,
      offset: String(offset),
      ...(ask > 1 ? { sliceSize: String(ask) } : {}),
      filters: filterJson,
    }).toString()}`;
    let res: { text: string; sliceMinutes: number | undefined };
    try {
      res = await this.withSlot(() => this.get(url));
    } catch (err) {
      if (!(err instanceof TardisTransferLimitError)) throw err;
      if (ask > 1) {
        if (this.sliceCap > 1) {
          this.sliceCap = 1;
          const days = err.retryAfterSec !== undefined ? ` (it resets in ${(err.retryAfterSec / 86_400).toFixed(1)} days)` : '';
          this.o.log?.(`Tardis.dev's data transfer allowance is (nearly) used up${days}; trying one-minute slices with what is left.`);
        }
        return this.slice(exchange, day, offset, 1, filters);
      }
      const when = err.retryAfterSec !== undefined ? `; it resets in ${(err.retryAfterSec / 86_400).toFixed(1)} days` : '';
      throw new TardisAccessError(`Tardis.dev's data transfer limit is reached even for one-minute slices${when}. Cached days still import.`);
    }
    const got = res.sliceMinutes ?? ask;
    if (!(got >= 1 && got <= ask)) throw new Error(`Tardis.dev answered a ${got}-minute slice to a ${ask}-minute request`);
    const cachePath = this.cachePath(exchange, day, offset, ask, filterJson);
    if (cachePath) writeCache(cachePath, got, res.text);
    return { minutes: got, text: res.text, cached: false };
  }

  private cachePath(exchange: string, day: string, offset: number, minutes: number, filterJson: string): string | undefined {
    if (!this.o.cacheDir) return undefined;
    const hash = createHash('sha256').update(filterJson).digest('hex').slice(0, 16);
    return join(this.o.cacheDir, exchange, day, `${String(offset).padStart(4, '0')}+${minutes}-${hash}.txt.gz`);
  }

  private async withSlot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.concurrency) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }

  private async get(url: string): Promise<{ text: string; sliceMinutes: number | undefined }> {
    const maxRetries = this.o.maxRetries ?? 8;
    const maxWaits = this.o.maxRateLimitWaits ?? 120;
    let failures = 0;
    let waits = 0;
    for (;;) {
      // Stay under the rate limit: when the window is nearly used up, wait for its reset.
      const now = Date.now();
      if (this.remaining !== undefined && this.remaining <= this.concurrency && now < this.resetAt) {
        this.stats.rateLimitWaits++;
        await this.sleep(this.resetAt - now);
        this.remaining = undefined;
      }
      let status = 0;
      let retryAfterMs: number | undefined;
      let detail = '';
      try {
        this.stats.requests++;
        const res = await this.fetchImpl(url, {
          headers: {
            accept: 'application/json',
            'accept-encoding': 'gzip',
            'user-agent': USER_AGENT,
            ...(this.o.apiKey ? { authorization: `Bearer ${this.o.apiKey}` } : {}),
          },
          signal: AbortSignal.timeout(this.o.timeoutMs ?? 60_000),
        });
        status = res.status;
        this.noteRateLimit(res.headers);
        const text = await res.text();
        if (res.ok) {
          this.stats.bytes += text.length;
          const size = res.headers.get('x-slice-size');
          return { text, sliceMinutes: size !== null ? Number(size) : undefined };
        }
        detail = errorMessage(text);
        if (status === 429) {
          const limit = transferLimit(text, res.headers);
          if (limit) throw new TardisTransferLimitError(detail, limit.retryAfterSec);
        }
        const after = Number(res.headers.get('x-ratelimit-reset-after') ?? res.headers.get('retry-after'));
        if (Number.isFinite(after) && after > 0) retryAfterMs = after * 1000;
        // Client errors other than rate limiting will not get better by retrying.
        if (status >= 400 && status < 500 && status !== 429 && status !== 408) {
          if (status === 401 || status === 403) throw new TardisAccessError(`Tardis.dev refused the request (HTTP ${status}): ${detail}`);
          throw new Error(`Tardis.dev: HTTP ${status}: ${detail}`);
        }
      } catch (err) {
        if (err instanceof TardisAccessError || err instanceof TardisTransferLimitError || (err instanceof Error && err.message.startsWith('Tardis.dev: HTTP'))) throw err;
        detail = err instanceof Error ? err.message : String(err);
      }
      const limited = status === 429;
      if (limited ? ++waits > maxWaits : ++failures > maxRetries) {
        throw new Error(`Tardis.dev: giving up after ${failures + waits} attempts (${status ? `HTTP ${status}: ` : ''}${detail})`);
      }
      const backoff = (limited ? retryAfterMs : undefined) ?? Math.min(60_000, 1000 * 2 ** (limited ? waits : failures - 1)) * (0.75 + Math.random() * 0.5);
      if (limited) this.stats.rateLimitWaits++;
      else this.stats.retries++;
      // Every request in flight hits the same limit: say so once per wait, not once per request.
      if (!limited || waits === 1) this.o.log?.(`Tardis.dev ${status ? `HTTP ${status}` : 'request failed'} (${detail.slice(0, 120)}); retrying in ${(backoff / 1000).toFixed(1)} s`);
      await this.sleep(backoff);
    }
  }

  private noteRateLimit(h: Headers): void {
    const remaining = Number(h.get('x-ratelimit-remaining'));
    const after = Number(h.get('x-ratelimit-reset-after'));
    if (h.get('x-ratelimit-remaining') !== null && Number.isFinite(remaining)) this.remaining = remaining;
    if (h.get('x-ratelimit-reset-after') !== null && Number.isFinite(after)) this.resetAt = Date.now() + after * 1000;
  }
}

function transferLimit(text: string, h: Headers): { retryAfterSec: number | undefined } | undefined {
  let code: unknown;
  let after: unknown;
  try {
    const j = JSON.parse(text) as { code?: unknown; retryAfterSeconds?: unknown; message?: unknown };
    code = j.code;
    after = j.retryAfterSeconds;
    if (code !== 277 && !(typeof j.message === 'string' && /data transfer limit/i.test(j.message))) return undefined;
  } catch {
    return undefined;
  }
  const sec = Number(after ?? h.get('retry-after'));
  return { retryAfterSec: Number.isFinite(sec) && sec > 0 ? sec : undefined };
}

function errorMessage(text: string): string {
  try {
    const j = JSON.parse(text) as { message?: string };
    if (typeof j.message === 'string') return j.message.length > 300 ? `${j.message.slice(0, 150)} ... ${j.message.slice(-150)}` : j.message;
  } catch {
    /* not JSON */
  }
  return text.slice(0, 300);
}

function readCache(path: string): { minutes: number; text: string } | undefined {
  if (!existsSync(path)) return undefined;
  try {
    const all = gunzipSync(readFileSync(path)).toString('utf8');
    const nl = all.indexOf('\n');
    const head = nl >= 0 ? all.slice(0, nl) : all;
    if (!head.startsWith(CACHE_HEADER)) return undefined;
    const minutes = Number(head.slice(CACHE_HEADER.length));
    if (!Number.isInteger(minutes) || minutes < 1) return undefined;
    return { minutes, text: nl >= 0 ? all.slice(nl + 1) : '' };
  } catch {
    return undefined; // damaged entry: download again
  }
}

function writeCache(path: string, minutes: number, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, gzipSync(`${CACHE_HEADER}${minutes}\n${text}`));
  renameSync(tmp, path);
}
