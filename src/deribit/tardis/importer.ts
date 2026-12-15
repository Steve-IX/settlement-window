import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { gzipSync } from 'zlib';
import { parseOptionName } from '../instrumentName.js';
import type { DeribitRest } from '../rest.js';
import { RULE_METHOD, SettlementWatcher, type SettlementCheck } from '../settlement.js';
import type { Currency, DeribitEvent, OptionSpec } from '../types.js';
import { MAX_SLICE_MINUTES, MAX_SYMBOLS_PER_REQUEST, type TardisClient, type TardisFilter } from './client.js';
import { TardisDayConverter, type ConverterStats, type StreamPlan } from './convert.js';
import { mergeStreams, parseSlice, type TardisLine } from './lines.js';

/**
 * Imports Deribit expiry days from Tardis.dev into recordings the replay
 * reads like our own: `<out>/<YYYY-MM-DD>/deribit-<cur>.jsonl.gz`.
 *
 * For each day: the expiring options (from Tardis.dev's symbol list), their
 * specs (Deribit's public/get_instrument still serves expired ones), the
 * official delivery price (public/get_delivery_prices), then three kinds of
 * request streams (each at most 50 symbols):
 *   market  deribit_price_index + estimated_expiration_price (+ markprice.options with `marks`)
 *   book    order books of up to 50 options, from 00:00 UTC (the day's snapshots)
 *   trades  trades of up to 50 options
 * Market and trades are fetched from `writeFromMin` before expiry; books
 * from midnight, so they can be rebuilt from Tardis.dev's 00:00 snapshots.
 * Every day is checked against Deribit's settlement rule as a by-product.
 */

/** Bump when the output of an import changes, so older imports are redone. */
export const IMPORTER_VERSION = 2;

export interface OptionLister {
  /** Inverse options of `currency` expiring at 08:00 UTC on `day` that Tardis.dev has data for that day. */
  expiring(currency: Currency, day: string): Promise<string[]>;
}

export interface DeribitMeta {
  /** Spec of one option (Deribit serves expired ones too). */
  spec(name: string): Promise<OptionSpec>;
  /** Official delivery price of an index on a day, if Deribit published one. */
  deliveryPrice(index: string, day: string): Promise<number | undefined>;
}

export interface ImportDayOptions {
  /** Write events from this many minutes before expiry (default 95: 06:25 UTC, an hour of index before 07:30). */
  writeFromMin?: number;
  /** Keep this many minutes after expiry (default 1). */
  afterMin?: number;
  sliceMinutes?: number;
  /**
   * Also import mark prices. Deribit's markprice.options carries the whole
   * chain every second (about 30 MB per 10 minutes in 2020), which uses up
   * Tardis.dev's free transfer allowance; the replay needs marks only for its
   * "mark naive share" column.
   */
  marks?: boolean;
  /** The last index print holds this long in the settlement check (s); see ReplayConfig.indexStaleSec. */
  indexStaleSec?: number;
}

export type SettlementVerdict = 'confirmed' | 'matches' | 'mismatch' | 'not scored' | 'no delivery price';

export interface DaySettlement {
  verdict: SettlementVerdict;
  official: number | null;
  /** Our rule's reconstruction minus the official price (USD). */
  ruleErrUsd: number | null;
  /** Deribit's last running estimate minus the official price (USD). */
  lastEstimateErrUsd: number | null;
  bestMethod: string | null;
  coverage: number;
  totalTicks: number | null;
  ticksCompared: number;
  ticksMatched: number;
}

export interface DayImport {
  version: number;
  date: string;
  currency: Currency;
  file: string;
  instruments: number;
  writeFrom: string;
  lines: number;
  badLines: number;
  events: Record<string, number>;
  gaps: number;
  disconnects: ConverterStats['disconnects'];
  lateDisconnects: number;
  resumedBooks: number;
  booksAtWrite: number;
  booksAtWindow: number | null;
  indexPrints: number;
  maxIndexGapSec: number;
  indexLagMs: { p50: number; p99: number } | null;
  settlement: DaySettlement;
  requests: number;
  cacheHits: number;
  seconds: number;
}

export interface ImporterDeps {
  client: TardisClient;
  lister: OptionLister;
  meta: DeribitMeta;
  outDir: string;
}

const DAY_MS = 86_400_000;

export class TardisImporter {
  constructor(private readonly d: ImporterDeps) {}

  outputPath(currency: Currency, day: string): string {
    return join(this.d.outDir, day, `deribit-${currency.toLowerCase()}.jsonl.gz`);
  }

  async importDay(currency: Currency, day: string, opts: ImportDayOptions = {}): Promise<DayImport | undefined> {
    const started = Date.now();
    const statsBefore = { ...this.d.client.stats };
    const writeFromMin = opts.writeFromMin ?? 95;
    const afterMin = opts.afterMin ?? 1;
    const sliceMinutes = Math.min(MAX_SLICE_MINUTES, opts.sliceMinutes ?? MAX_SLICE_MINUTES);
    if (!(writeFromMin > 30 && writeFromMin <= 480)) throw new Error('writeFromMin must be between 30 and 480 minutes before expiry');
    const dayStart = Date.parse(`${day}T00:00:00Z`);
    if (!Number.isFinite(dayStart)) throw new Error(`bad day ${day}`);
    const expiry = dayStart + 8 * 3_600_000;
    const index = `${currency.toLowerCase()}_usd`;
    const feed = `deribit-${currency.toLowerCase()}`;

    const names = sortOptions(await this.d.lister.expiring(currency, day));
    if (names.length === 0) return undefined;
    const template = await this.d.meta.spec(names[0]!);
    const specs = names.map((n) => specFromName(n, template));
    const official = await this.d.meta.deliveryPrice(index, day);

    // Request streams. Book streams cover the day from 00:00; the rest from writeFrom.
    const streams: StreamPlan[] = [{ kind: 'market', instruments: [] }];
    const filters: TardisFilter[][] = [
      [
        { channel: 'deribit_price_index', symbols: [index] },
        { channel: 'estimated_expiration_price', symbols: [index] },
        ...(opts.marks ? [{ channel: 'markprice.options', symbols: [index] }] : []),
      ],
    ];
    for (const kind of ['book', 'trades'] as const) {
      for (const chunk of chunks(names, MAX_SYMBOLS_PER_REQUEST)) {
        streams.push({ kind, instruments: chunk });
        filters.push([{ channel: kind, symbols: chunk }]);
      }
    }
    const writeOffset = 480 - writeFromMin;
    const endOffset = 480 + afterMin;
    const lines = await Promise.all(
      streams.map((s, i) => this.fetchStream(day, dayStart, filters[i]!, s.kind === 'book' ? 0 : writeOffset, endOffset, sliceMinutes, i)),
    );

    const events: DeribitEvent[] = [];
    const converter = new TardisDayConverter({
      currency,
      index,
      feed,
      expiry,
      specs,
      streams,
      writeFrom: dayStart + writeOffset * 60_000,
      emit: (ev) => events.push(ev),
    });
    for (const line of mergeStreams(lines)) converter.push(line);
    const stats = converter.finish();
    if (official !== undefined) insertByRecv(events, { type: 'delivery', recv: expiry + 30_000, index, date: day, price: official });

    const settlement = checkSettlement(events, expiry, day, index, official, (opts.indexStaleSec ?? 60) * 1000);
    const file = this.outputPath(currency, day);
    const header = {
      type: 'audit',
      kind: 'source',
      at: dayStart + writeOffset * 60_000,
      source: 'tardis.dev data-feeds (raw Deribit WebSocket messages, recorder in London)',
      importer: IMPORTER_VERSION,
      currency,
      expiry: new Date(expiry).toISOString(),
      instruments: names.length,
      marks: !!opts.marks,
    };
    writeAtomic(file, gzipSync([header, ...events].map((e) => JSON.stringify(e)).join('\n') + '\n'));

    const lag = percentiles(stats.indexLagMs);
    return {
      version: IMPORTER_VERSION,
      date: day,
      currency,
      file,
      instruments: names.length,
      writeFrom: new Date(dayStart + writeOffset * 60_000).toISOString(),
      lines: stats.lines,
      badLines: stats.badLines,
      events: stats.events,
      gaps: stats.gaps,
      disconnects: stats.disconnects,
      lateDisconnects: stats.lateDisconnects,
      resumedBooks: stats.resumedBooks,
      booksAtWrite: stats.booksAtWrite,
      booksAtWindow: stats.booksAtWindow ?? null,
      indexPrints: stats.indexPrints,
      maxIndexGapSec: Math.round(stats.maxIndexGapMs / 100) / 10,
      indexLagMs: lag,
      settlement,
      requests: this.d.client.stats.requests - statsBefore.requests,
      cacheHits: this.d.client.stats.cacheHits - statsBefore.cacheHits,
      seconds: Math.round((Date.now() - started) / 100) / 10,
    };
  }

  /** Lines of one request stream over [from, to) minutes of the day, in order. */
  private async fetchStream(day: string, dayStart: number, filters: TardisFilter[], from: number, to: number, size: number, stream: number): Promise<TardisLine[]> {
    const windows: [number, number][] = [];
    for (let o = from; o < to; o += size) windows.push([o, Math.min(size, to - o)]);
    const parts = await Promise.all(
      windows.map(async ([o, n]) => {
        const out: TardisLine[] = [];
        for (let at = o; at < o + n; ) {
          const s = await this.d.client.slice('deribit', day, at, o + n - at, filters);
          for (const l of parseSlice(s.text, stream, dayStart + at * 60_000)) out.push(l);
          at += s.minutes;
        }
        return out;
      }),
    );
    return parts.flat();
  }
}

/** Run the recorder's settlement check over an imported day. */
export function checkSettlement(events: DeribitEvent[], expiry: number, day: string, index: string, official: number | undefined, indexStaleMs = 60_000): DaySettlement {
  const empty: DaySettlement = {
    verdict: 'no delivery price',
    official: null,
    ruleErrUsd: null,
    lastEstimateErrUsd: null,
    bestMethod: null,
    coverage: 0,
    totalTicks: null,
    ticksCompared: 0,
    ticksMatched: 0,
  };
  if (official === undefined) return empty;
  const w = new SettlementWatcher(undefined, undefined, undefined, undefined, indexStaleMs);
  for (const ev of events) {
    if (ev.type === 'index' && ev.index === index) w.onIndex(ev.ts, ev.price);
    else if (ev.type === 'expiryEst' && ev.index === index) w.onEstimate(ev.ts, ev.price, ev.estimated, ev.leftTicks, ev.totalTicks);
    else if (ev.type === 'feedStatus' && !ev.connected) w.onBreak(ev.recv);
  }
  const c = w.check(expiry, official, day);
  return { ...summarize(c), official };
}

function summarize(c: SettlementCheck): Omit<DaySettlement, 'official'> {
  const rule = c.candidates.find((x) => x.method === RULE_METHOD);
  const est = c.candidates.find((x) => x.method === "Deribit's last running estimate");
  const tolerance = Math.max(0.0051, c.official * 2e-6);
  let verdict: SettlementVerdict;
  if (c.coverage < 1 || !rule) verdict = 'not scored';
  else if (c.ruleConfirmed) verdict = 'confirmed';
  // Older estimates carry no (or fractional) tick counts, so samples cannot be
  // backed out of them: the reconstruction itself is the test.
  else if (Math.abs(rule.errUsd) <= tolerance) verdict = 'matches';
  else verdict = 'mismatch';
  return {
    verdict,
    ruleErrUsd: rule ? round(rule.errUsd, 4) : null,
    lastEstimateErrUsd: est ? round(est.errUsd, 4) : null,
    bestMethod: c.best?.method ?? null,
    coverage: round(c.coverage, 4),
    totalTicks: c.totalTicks ?? null,
    ticksCompared: c.ticks.compared,
    ticksMatched: c.ticks.matched,
  };
}

/** Options sorted by strike then type, so request chunks are stable and near-the-money options share one. */
export function sortOptions(names: string[]): string[] {
  return [...new Set(names)].sort((a, b) => {
    const pa = parseOptionName(a);
    const pb = parseOptionName(b);
    if (!pa || !pb) return a < b ? -1 : a > b ? 1 : 0;
    return pa.strike - pb.strike || (pa.optionType < pb.optionType ? -1 : pa.optionType > pb.optionType ? 1 : 0);
  });
}

/** A spec for `name`, with the currency-wide fields (ticks, sizes) of `template`. */
export function specFromName(name: string, template: OptionSpec): OptionSpec {
  const p = parseOptionName(name);
  if (!p) throw new Error(`not an option name: ${name}`);
  return {
    name,
    strike: p.strike,
    optionType: p.optionType,
    expiry: p.expiry,
    instrumentType: template.instrumentType,
    settlementCurrency: template.settlementCurrency,
    tickSize: template.tickSize,
    tickSizeSteps: template.tickSizeSteps,
    minTradeAmount: template.minTradeAmount,
    contractSize: template.contractSize,
    priceIndex: template.priceIndex,
  };
}

export function chunks<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

/** Insert keeping receive order (after events with the same time). */
export function insertByRecv(events: DeribitEvent[], ev: DeribitEvent): void {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid]!.recv <= ev.recv) lo = mid + 1;
    else hi = mid;
  }
  events.splice(lo, 0, ev);
}

function percentiles(xs: number[]): { p50: number; p99: number } | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
  return { p50: round(at(0.5), 1), p99: round(at(0.99), 1) };
}

function round(x: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}

function writeAtomic(path: string, data: Buffer): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

// ---------------------------------------------------------------- production sources

/**
 * Expiring options from Tardis.dev's symbol list (GET /v1/exchanges/deribit,
 * about 235 MB). Only the inverse BTC/ETH options are kept, in a small cache
 * file; historical listings do not change, so it is fetched again only when
 * asked or when a day after the cached list is requested.
 */
export class TardisOptionLister implements OptionLister {
  private byDay: Map<string, Record<string, [string, string, string | null][]>> | undefined;
  private fetchedAt = 0;

  constructor(
    private readonly cacheFile: string,
    private readonly baseUrl = 'https://api.tardis.dev/v1',
    private readonly log: (msg: string) => void = () => {},
    private refresh = false,
  ) {}

  async expiring(currency: Currency, day: string): Promise<string[]> {
    await this.load(day);
    const dayStart = Date.parse(`${day}T00:00:00Z`);
    const rows = this.byDay!.get(day)?.[currency] ?? [];
    return rows.filter(([, since, to]) => Date.parse(since) <= dayStart + 8 * 3_600_000 && (to === null || Date.parse(to) > dayStart)).map(([id]) => id);
  }

  private async load(day: string): Promise<void> {
    if (this.byDay && this.fetchedAt > Date.parse(`${day}T00:00:00Z`) + DAY_MS) return;
    if (!this.refresh && existsSync(this.cacheFile)) {
      const c = JSON.parse(readFileSync(this.cacheFile, 'utf8')) as { fetchedAt: number; days: Record<string, Record<string, [string, string, string | null][]>> };
      if (c.fetchedAt > Date.parse(`${day}T00:00:00Z`) + DAY_MS) {
        this.byDay = new Map(Object.entries(c.days));
        this.fetchedAt = c.fetchedAt;
        return;
      }
    }
    this.refresh = false;
    this.log("Downloading Tardis.dev's Deribit symbol list (about 235 MB, once)...");
    const res = await fetch(`${this.baseUrl}/exchanges/deribit`, { headers: { 'user-agent': 'deribit-replay-importer', 'accept-encoding': 'gzip' } });
    if (!res.ok) throw new Error(`Tardis.dev exchange list: HTTP ${res.status}`);
    const body = (await res.json()) as { availableSymbols: { id: string; type: string; availableSince: string; availableTo?: string }[] };
    const days: Record<string, Record<string, [string, string, string | null][]>> = {};
    for (const s of body.availableSymbols) {
      if (s.type !== 'option') continue;
      const p = parseOptionName(s.id);
      if (!p || p.linear || (p.currency !== 'BTC' && p.currency !== 'ETH')) continue;
      const d = new Date(p.expiry).toISOString().slice(0, 10);
      ((days[d] ??= {})[p.currency] ??= []).push([s.id, s.availableSince, s.availableTo ?? null]);
    }
    this.fetchedAt = Date.now();
    this.byDay = new Map(Object.entries(days));
    writeAtomic(this.cacheFile, Buffer.from(JSON.stringify({ fetchedAt: this.fetchedAt, days })));
  }
}

/** Specs and delivery prices from Deribit's public REST API, cached on disk. */
export class DeribitHistoryMeta implements DeribitMeta {
  private readonly deliveries = new Map<string, Map<string, number>>();
  /** Indexes whose full history was fetched in this run: a day missing from it has no delivery price. */
  private readonly fetched = new Set<string>();

  constructor(
    private readonly rest: Pick<DeribitRest, 'optionSpec' | 'deliveryPrices'>,
    private readonly cacheDir: string,
  ) {}

  async spec(name: string): Promise<OptionSpec> {
    const path = join(this.cacheDir, 'instruments', `${name}.json`);
    if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8')) as OptionSpec;
    const spec = await this.rest.optionSpec(name);
    if (!spec) throw new Error(`Deribit does not describe ${name} as an option`);
    writeAtomic(path, Buffer.from(JSON.stringify(spec)));
    return spec;
  }

  async deliveryPrice(index: string, day: string): Promise<number | undefined> {
    let known = this.deliveries.get(index);
    const path = join(this.cacheDir, `delivery-${index}.json`);
    if (!known && existsSync(path)) {
      known = new Map(Object.entries(JSON.parse(readFileSync(path, 'utf8')) as Record<string, number>));
      this.deliveries.set(index, known);
    }
    if (known?.has(day) || this.fetched.has(index)) return known?.get(day);
    // Not cached (or a newer day): fetch the whole history once, 100 a page (Deribit's maximum).
    const all = new Map<string, number>();
    for (let offset = 0; ; offset += 100) {
      const page = await this.rest.deliveryPrices(index, 100, offset);
      for (const d of page) all.set(d.date, d.price);
      if (page.length < 100) break;
    }
    this.deliveries.set(index, all);
    this.fetched.add(index);
    writeAtomic(path, Buffer.from(JSON.stringify(Object.fromEntries(all))));
    return all.get(day);
  }
}
