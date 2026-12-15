import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { gunzipSync } from 'zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { DeribitReplay, type ReplayConfig } from '../../../src/deribit/replay/expiryReplay.js';
import { TardisAccessError, TardisClient, isFreeDay, type TardisFilter } from '../../../src/deribit/tardis/client.js';
import { TardisDayConverter, type StreamPlan } from '../../../src/deribit/tardis/convert.js';
import { TardisImporter, insertByRecv, sortOptions, specFromName, type DeribitMeta, type OptionLister } from '../../../src/deribit/tardis/importer.js';
import { formatTardisTimestamp, mergeStreams, parseSlice, parseTardisTimestamp, type TardisLine } from '../../../src/deribit/tardis/lines.js';
import type { BookLevel, DeribitEvent, OptionSpec } from '../../../src/deribit/types.js';
import { syntheticDeribit } from './syntheticDeribit.js';

const tmpDirs: string[] = [];
function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), 'tardis-test-'));
  tmpDirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of tmpDirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('Tardis.dev lines', () => {
  it('parses receive timestamps to the microsecond and formats them back', () => {
    const t = parseTardisTimestamp('2024-12-01T07:30:00.2652712Z');
    expect(t).toBeCloseTo(Date.UTC(2024, 11, 1, 7, 30, 0, 265) + 0.271, 6);
    expect(formatTardisTimestamp(t)).toBe('2024-12-01T07:30:00.2652710Z');
    expect(formatTardisTimestamp(1000.9999)).toBe('1970-01-01T00:00:01.0010000Z'); // rounds up across the millisecond
    expect(() => parseTardisTimestamp('2024-12-01 07:30:00')).toThrow(/bad Tardis timestamp/);
  });

  it('turns empty lines into disconnect markers at the previous line time, once per run of them', () => {
    const a = '2024-12-01T07:30:00.0000000Z {"a":1}';
    const b = '2024-12-01T07:30:02.0000000Z {"b":2}';
    const lines = parseSlice(`\n${a}\n\n\n${b}\n`, 3, 42);
    expect(lines.filter((l) => l.message === undefined).map((l) => l.nextRecv)).toEqual([Date.UTC(2024, 11, 1, 7, 30), Date.UTC(2024, 11, 1, 7, 30, 2)]);
    expect(parseSlice(`${a}\n\n`, 0, 0)[1]!.nextRecv).toBeUndefined(); // no reconnect in this slice
    expect(lines.map((l) => [l.recv, l.message === undefined ? 'marker' : l.message, l.stream])).toEqual([
      [42, 'marker', 3],
      [Date.UTC(2024, 11, 1, 7, 30), '{"a":1}', 3],
      [Date.UTC(2024, 11, 1, 7, 30), 'marker', 3],
      [Date.UTC(2024, 11, 1, 7, 30, 2), '{"b":2}', 3],
    ]);
    expect(parseSlice('', 0, 0)).toEqual([]); // an empty minute is not a disconnect
  });

  it('merges streams by receive time, keeping each stream in order', () => {
    const s0: TardisLine[] = [
      { recv: 1, stream: 0, message: 'a' },
      { recv: 3, stream: 0, message: undefined },
      { recv: 3, stream: 0, message: 'b' },
    ];
    const s1: TardisLine[] = [
      { recv: 2, stream: 1, message: 'c' },
      { recv: 3, stream: 1, message: 'd' },
    ];
    expect(mergeStreams([s0, s1]).map((l) => l.message ?? '|')).toEqual(['a', 'c', '|', 'b', 'd']);
  });
});

/** A fake data-feeds endpoint answering from fixed responses. */
function fakeFetch(respond: (url: URL, headers: Record<string, string>) => { status?: number; body: string; headers?: Record<string, string> }) {
  const calls: { url: URL; headers: Record<string, string> }[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    calls.push({ url, headers });
    const r = respond(url, headers);
    return new Response(r.body, { status: r.status ?? 200, headers: r.headers ?? {} });
  }) as typeof fetch;
  return { f, calls };
}

describe('TardisClient', () => {
  const filters: TardisFilter[] = [{ channel: 'deribit_price_index', symbols: ['btc_usd'] }];

  it('asks for a slice, without a key on a free day, and reports a shorter slice the server chose', async () => {
    const { f, calls } = fakeFetch(() => ({ body: 'x\n', headers: { 'x-slice-size': '3' } }));
    const c = new TardisClient({ fetch: f });
    const s = await c.slice('deribit', '2024-12-01', 385, 10, filters);
    expect(s).toEqual({ minutes: 3, text: 'x\n', cached: false });
    const u = calls[0]!.url;
    expect(u.pathname).toBe('/v1/data-feeds/deribit');
    expect(Object.fromEntries(u.searchParams)).toEqual({ from: '2024-12-01', offset: '385', sliceSize: '10', filters: JSON.stringify(filters) });
    expect(calls[0]!.headers['authorization']).toBeUndefined();
  });

  it('refuses a day that is not free without a key, and sends the key when there is one', async () => {
    const { f, calls } = fakeFetch(() => ({ body: '' }));
    expect(isFreeDay('2024-12-01')).toBe(true);
    expect(isFreeDay('2024-12-02')).toBe(false);
    await expect(new TardisClient({ fetch: f }).slice('deribit', '2024-12-02', 0, 1, filters)).rejects.toBeInstanceOf(TardisAccessError);
    expect(calls).toHaveLength(0);
    await new TardisClient({ fetch: f, apiKey: 'k123' }).slice('deribit', '2024-12-02', 0, 1, filters);
    expect(calls[0]!.headers['authorization']).toBe('Bearer k123');
  });

  it('checks the request before sending it: 50 symbols at most, and no empty symbol lists', async () => {
    const { f, calls } = fakeFetch(() => ({ body: '' }));
    const c = new TardisClient({ fetch: f });
    const many = Array.from({ length: 51 }, (_, i) => `X${i}`);
    await expect(c.slice('deribit', '2024-12-01', 0, 1, [{ channel: 'book', symbols: many }])).rejects.toThrow(/51 symbols/);
    await expect(c.slice('deribit', '2024-12-01', 0, 1, [{ channel: 'book', symbols: [] }])).rejects.toThrow(/every instrument/);
    await expect(c.slice('deribit', '2024-12-01', 0, 11, filters)).rejects.toThrow(/1-10 minutes/);
    expect(calls).toHaveLength(0);
  });

  it('waits out a 429 for the time the server gives, and does not retry other client errors', async () => {
    let n = 0;
    const { f } = fakeFetch(() =>
      ++n === 1 ? { status: 429, body: '{"message":"slow down"}', headers: { 'x-ratelimit-reset-after': '7' } } : { body: 'ok\n' },
    );
    const waits: number[] = [];
    const c = new TardisClient({ fetch: f, sleep: async (ms) => void waits.push(ms) });
    expect((await c.slice('deribit', '2024-12-01', 0, 1, filters)).text).toBe('ok\n');
    expect(waits).toEqual([7000]);
    expect(c.stats).toMatchObject({ requests: 2, retries: 0, rateLimitWaits: 1 });

    // Waiting out the request rate does not use up the retries for real failures.
    let m = 0;
    const quota = fakeFetch(() => (++m <= 3 ? { status: 429, body: '{"message":"Too many requests"}', headers: { 'x-ratelimit-reset-after': '30' } } : { body: 'ok\n' }));
    const patient = new TardisClient({ fetch: quota.f, maxRetries: 0, sleep: async () => {} });
    expect((await patient.slice('deribit', '2024-12-01', 0, 1, filters)).text).toBe('ok\n');
    expect(patient.stats.rateLimitWaits).toBe(3);
    const impatient = new TardisClient({ fetch: fakeFetch(() => ({ status: 429, body: '{}' })).f, maxRateLimitWaits: 2, sleep: async () => {} });
    await expect(impatient.slice('deribit', '2024-12-01', 0, 1, filters)).rejects.toThrow(/giving up after 3 attempts \(HTTP 429/);

    const bad = fakeFetch(() => ({ status: 400, body: '{"code":220,"message":"Invalid filters"}' }));
    const c2 = new TardisClient({ fetch: bad.f, sleep: async () => {} });
    await expect(c2.slice('deribit', '2024-12-01', 0, 1, filters)).rejects.toThrow(/HTTP 400: Invalid filters/);
    expect(bad.calls).toHaveLength(1);
  });

  it('tries one-minute slices when a ten-minute one no longer fits the transfer allowance', async () => {
    const limit = { status: 429, body: '{"code":277,"message":"This account has reached its data transfer limit.","retryAfterSeconds":2582412}', headers: { 'retry-after': '2582412', 'x-ratelimit-reset-after': '15' } };
    const { f, calls } = fakeFetch((url) => (url.searchParams.has('sliceSize') ? limit : { body: 'one\n', headers: { 'x-slice-size': '1' } }));
    const logs: string[] = [];
    const waits: number[] = [];
    const c = new TardisClient({ fetch: f, sleep: async (ms) => void waits.push(ms), log: (m) => logs.push(m) });
    expect(await c.slice('deribit', '2024-12-01', 0, 10, filters)).toEqual({ minutes: 1, text: 'one\n', cached: false });
    expect(await c.slice('deribit', '2024-12-01', 1, 10, filters)).toMatchObject({ minutes: 1 });
    expect(calls.map((x) => x.url.searchParams.get('sliceSize'))).toEqual(['10', null, null]); // asked big once, then small
    expect(waits).toEqual([]); // no point waiting 30 days
    expect(logs).toEqual(["Tardis.dev's data transfer allowance is (nearly) used up (it resets in 29.9 days); trying one-minute slices with what is left."]);
    // When even one-minute slices are refused, stop: nothing more can be downloaded.
    const shut = new TardisClient({ fetch: fakeFetch(() => limit).f, sleep: async () => {} });
    await expect(shut.slice('deribit', '2024-12-01', 0, 10, filters)).rejects.toThrow(/even for one-minute slices; it resets in 29.9 days/);
  });

  it('retries server errors with backoff, then gives up', async () => {
    const { f, calls } = fakeFetch(() => ({ status: 503, body: 'down' }));
    const waits: number[] = [];
    const c = new TardisClient({ fetch: f, maxRetries: 2, sleep: async (ms) => void waits.push(ms) });
    await expect(c.slice('deribit', '2024-12-01', 0, 1, filters)).rejects.toThrow(/giving up after 3 attempts \(HTTP 503: down\)/);
    expect(calls).toHaveLength(3);
    expect(waits).toHaveLength(2);
    expect(waits[1]!).toBeGreaterThan(waits[0]!);
  });

  it('serves a slice it has fetched before from the disk cache', async () => {
    const dir = tmp();
    const { f, calls } = fakeFetch(() => ({ body: 'line\n', headers: { 'x-slice-size': '2' } }));
    await new TardisClient({ fetch: f, cacheDir: dir }).slice('deribit', '2024-12-01', 10, 2, filters);
    const again = new TardisClient({ fetch: f, cacheDir: dir });
    expect(await again.slice('deribit', '2024-12-01', 10, 2, filters)).toEqual({ minutes: 2, text: 'line\n', cached: true });
    expect(calls).toHaveLength(1);
    expect(again.stats.cacheHits).toBe(1);
  });
});

// ---------------------------------------------------------------- converter

const DAY0 = Date.UTC(2024, 11, 1);
const EXP = DAY0 + 8 * 3_600_000;
const OPT_A = 'BTC-1DEC24-96000-C';
const OPT_B = 'BTC-1DEC24-96000-P';
const SPEC: OptionSpec = {
  name: OPT_A,
  strike: 96_000,
  optionType: 'call',
  expiry: EXP,
  instrumentType: 'reversed',
  settlementCurrency: 'BTC',
  tickSize: 0.0001,
  tickSizeSteps: [[0.005, 0.0005]],
  minTradeAmount: 0.1,
  contractSize: 1,
  priceIndex: 'btc_usd',
};

function rpc(channel: string, data: unknown): string {
  return JSON.stringify({ jsonrpc: '2.0', method: 'subscription', params: { channel, data } });
}
function bookMsg(name: string, changeId: number, prev: number | undefined, bids: BookLevel[], asks: BookLevel[], ts: number, typed = true): string {
  return rpc(`book.${name}.raw`, {
    ...(typed ? { type: prev === undefined ? 'snapshot' : 'change' } : {}),
    timestamp: ts,
    instrument_name: name,
    change_id: changeId,
    ...(prev !== undefined ? { prev_change_id: prev } : {}),
    bids,
    asks,
  });
}

describe('TardisDayConverter', () => {
  const streams: StreamPlan[] = [
    { kind: 'market', instruments: [] },
    { kind: 'book', instruments: [OPT_A, OPT_B] },
    { kind: 'trades', instruments: [OPT_A, OPT_B] },
  ];
  const specs = [SPEC, specFromName(OPT_B, SPEC)];
  const writeFrom = EXP - 95 * 60_000;

  function convert(lines: TardisLine[]) {
    const out: DeribitEvent[] = [];
    const c = new TardisDayConverter({ currency: 'BTC', index: 'btc_usd', feed: 'deribit-btc', expiry: EXP, specs, streams, writeFrom, emit: (e) => out.push(e) });
    for (const l of lines) c.push(l);
    return { out, stats: c.finish() };
  }

  it('carries books from the midnight snapshot and writes their state as one snapshot at writeFrom', () => {
    const { out, stats } = convert([
      // 2019-style snapshot: no `type` field, no prev_change_id.
      { recv: DAY0 + 500, stream: 1, message: bookMsg(OPT_A, 10, undefined, [['new', 0.01, 1], ['new', 0.009, 2]], [['new', 0.012, 3]], DAY0 + 400, false) },
      { recv: DAY0 + 600, stream: 1, message: bookMsg(OPT_A, 11, 10, [['change', 0.01, 0.5], ['delete', 0.009, 0]], [['new', 0.011, 1]], DAY0 + 550) },
      { recv: writeFrom + 10, stream: 0, message: rpc('deribit_price_index.btc_usd', { index_name: 'btc_usd', price: 96_000.5, timestamp: writeFrom + 3 }) },
    ]);
    expect(out.map((e) => e.type)).toEqual(['instruments', 'tracking', 'book', 'index']);
    expect(out[2]).toEqual({ type: 'book', recv: writeFrom, instrument: OPT_A, ts: DAY0 + 550, changeId: 11, snapshot: true, bids: [['new', 0.01, 0.5]], asks: [['new', 0.011, 1], ['new', 0.012, 3]] });
    expect(out[1]).toMatchObject({ expiries: [EXP], instruments: [OPT_A, OPT_B] });
    expect(stats).toMatchObject({ booksAtWrite: 1, gaps: 0, indexPrints: 1 });
    expect(stats.indexLagMs).toEqual([7]);
  });

  it('writes a gap once, drops the book until a snapshot, and writes changes with their predecessor', () => {
    const t = writeFrom + 1000;
    const { out, stats } = convert([
      { recv: t, stream: 1, message: bookMsg(OPT_A, 1, undefined, [['new', 0.01, 1]], [], t) },
      { recv: t + 1, stream: 1, message: bookMsg(OPT_A, 2, 1, [['change', 0.01, 2]], [], t + 1) },
      { recv: t + 2, stream: 1, message: bookMsg(OPT_A, 5, 4, [['change', 0.01, 3]], [], t + 2) }, // 3-4 missed
      { recv: t + 3, stream: 1, message: bookMsg(OPT_A, 6, 5, [['change', 0.01, 4]], [], t + 3) },
      { recv: t + 4, stream: 1, message: bookMsg(OPT_A, 9, undefined, [['new', 0.02, 1]], [], t + 4) },
    ]);
    const books = out.filter((e) => e.type === 'book' || e.type === 'bookGap');
    expect(books.map((e) => (e.type === 'book' ? `${e.changeId}${e.snapshot ? 's' : `<${e.prevChangeId}`}` : `gap ${e.expectedPrev}/${e.gotPrev}`))).toEqual([
      '1s',
      '2<1',
      'gap 2/4',
      '9s',
    ]);
    expect(stats.gaps).toBe(1);
  });

  it('after a dropped book stream, resumes a book only when the next change proves nothing was missed', () => {
    const t = writeFrom + 1000;
    const { out, stats } = convert([
      { recv: t, stream: 1, message: bookMsg(OPT_A, 1, undefined, [['new', 0.01, 1]], [], t) },
      { recv: t, stream: 1, message: bookMsg(OPT_B, 50, undefined, [['new', 0.02, 1]], [], t) },
      { recv: t + 5, stream: 1, message: undefined }, // disconnect
      { recv: t + 9, stream: 1, message: bookMsg(OPT_A, 2, 1, [['change', 0.01, 7]], [], t + 9) }, // continuous
      { recv: t + 9, stream: 1, message: bookMsg(OPT_B, 53, 52, [['change', 0.02, 7]], [], t + 9) }, // not
    ]);
    const tail = out.filter((e) => e.recv >= t + 5);
    expect(tail).toEqual([
      { type: 'bookGap', recv: t + 5, instrument: OPT_A, expectedPrev: 1, gotPrev: null },
      { type: 'bookGap', recv: t + 5, instrument: OPT_B, expectedPrev: 50, gotPrev: null },
      { type: 'book', recv: t + 9, instrument: OPT_A, ts: t + 9, changeId: 2, snapshot: true, bids: [['new', 0.01, 7]], asks: [] },
    ]);
    expect(stats).toMatchObject({ resumedBooks: 1, gaps: 1, disconnects: { market: 0, book: 1, trades: 0 } });
  });

  it('writes a dropped market stream as a feed disconnect, then rewrites the books the replay drops with it', () => {
    const t = writeFrom + 1000;
    const { out } = convert([
      { recv: t, stream: 1, message: bookMsg(OPT_A, 1, undefined, [['new', 0.01, 1]], [], t) },
      { recv: t + 5, stream: 0, message: undefined },
      { recv: t + 8, stream: 0, message: rpc('estimated_expiration_price.btc_usd', { seconds: 1800, price: 96_000, is_estimated: false }) },
    ]);
    expect(out.filter((e) => e.recv >= t + 5)).toEqual([
      { type: 'feedStatus', recv: t + 5, feed: 'deribit-btc', connected: false },
      { type: 'book', recv: t + 5, instrument: OPT_A, ts: t, changeId: 1, snapshot: true, bids: [['new', 0.01, 1]], asks: [] },
      { type: 'feedStatus', recv: t + 8, feed: 'deribit-btc', connected: true },
      // Older estimates have no timestamp: the receive time stands in.
      { type: 'expiryEst', recv: t + 8, index: 'btc_usd', ts: t + 8, price: 96_000, seconds: 1800, estimated: false },
    ]);
  });

  it('keeps marks and trades of the expiring options only', () => {
    const t = writeFrom + 1000;
    const { out } = convert([
      {
        recv: t,
        stream: 0,
        message: rpc('markprice.options.btc_usd', [
          { instrument_name: OPT_A, mark_price: 0.01, iv: 0.5, timestamp: t - 1 },
          { instrument_name: 'BTC-6DEC24-99000-P', mark_price: 0.03, iv: 0.5, timestamp: t - 1 },
        ]),
      },
      {
        recv: t + 1,
        stream: 2,
        message: rpc(`trades.${OPT_B}.raw`, [
          { instrument_name: OPT_B, timestamp: t, trade_id: 77, trade_seq: 3, price: 0.02, amount: 0.5, direction: 'sell', index_price: 96_000, iv: 50 },
        ]),
      },
    ]);
    expect(out.filter((e) => e.type === 'marks' || e.type === 'trade')).toEqual([
      { type: 'marks', recv: t, index: 'btc_usd', ts: t - 1, full: false, marks: [[OPT_A, 0.01, 0.5]] },
      { type: 'trade', recv: t + 1, instrument: OPT_B, ts: t, tradeId: '77', seq: 3, price: 0.02, amount: 0.5, direction: 'sell', indexPrice: 96_000, iv: 50 },
    ]);
  });
});

describe('importer helpers', () => {
  it('sorts options by strike then type, and builds specs from a template', () => {
    expect(sortOptions(['BTC-1DEC24-100000-P', 'BTC-1DEC24-96000-P', 'BTC-1DEC24-100000-C', 'BTC-1DEC24-96000-C'])).toEqual([
      'BTC-1DEC24-96000-C',
      'BTC-1DEC24-96000-P',
      'BTC-1DEC24-100000-C',
      'BTC-1DEC24-100000-P',
    ]);
    expect(specFromName(OPT_B, SPEC)).toEqual({ ...SPEC, name: OPT_B, optionType: 'put' });
    expect(() => specFromName('BTC-PERPETUAL', SPEC)).toThrow(/not an option/);
  });

  it('inserts an event after others with the same receive time', () => {
    const evs: DeribitEvent[] = [1, 2, 2, 3].map((recv) => ({ type: 'feedStatus', recv, feed: String(recv), connected: true }));
    insertByRecv(evs, { type: 'feedStatus', recv: 2, feed: 'new', connected: true });
    expect(evs.map((e) => (e.type === 'feedStatus' ? e.feed : ''))).toEqual(['1', '2', '2', 'new', '3']);
  });
});

// ---------------------------------------------------------------- end to end

/**
 * The generated market (see syntheticDeribit.ts) as Tardis.dev would serve it:
 * raw Deribit messages tagged with channel and symbol.
 */
function asTardis(events: DeribitEvent[]): { recv: number; channel: string; symbol: string; message: string }[] {
  const lastChange = new Map<string, number>();
  const out: { recv: number; channel: string; symbol: string; message: string }[] = [];
  for (const e of events) {
    if (e.type === 'index') {
      out.push({ recv: e.recv, channel: 'deribit_price_index', symbol: e.index, message: rpc(`deribit_price_index.${e.index}`, { index_name: e.index, price: e.price, timestamp: e.ts }) });
    } else if (e.type === 'book') {
      const prev = e.snapshot ? undefined : lastChange.get(e.instrument);
      lastChange.set(e.instrument, e.changeId);
      out.push({ recv: e.recv, channel: 'book', symbol: e.instrument, message: bookMsg(e.instrument, e.changeId, prev, e.bids, e.asks, e.ts) });
    } else if (e.type === 'trade') {
      out.push({
        recv: e.recv,
        channel: 'trades',
        symbol: e.instrument,
        message: rpc(`trades.${e.instrument}.raw`, [
          { instrument_name: e.instrument, timestamp: e.ts, trade_id: e.tradeId, trade_seq: e.seq, price: e.price, amount: e.amount, direction: e.direction, index_price: e.indexPrice, mark_price: e.markPrice },
        ]),
      });
    }
  }
  return out;
}

/** A data-feeds endpoint over those lines; answers at most `maxMinutes` per request, as the real one may. */
function fakeDataFeeds(lines: ReturnType<typeof asTardis>, maxMinutes = 10) {
  return fakeFetch((url) => {
    const day = Date.parse(`${url.searchParams.get('from')}T00:00:00Z`);
    const offset = Number(url.searchParams.get('offset'));
    const minutes = Math.min(maxMinutes, Number(url.searchParams.get('sliceSize') ?? 1));
    const filters = JSON.parse(url.searchParams.get('filters')!) as TardisFilter[];
    if (filters.reduce((a, f) => a + f.symbols.length, 0) > 50) return { status: 400, body: '{"message":"too many symbols"}' };
    const from = day + offset * 60_000;
    const to = from + minutes * 60_000;
    const body = lines
      .filter((l) => l.recv >= from && l.recv < to && filters.some((f) => f.channel === l.channel && f.symbols.includes(l.symbol)))
      .map((l) => `${formatTardisTimestamp(l.recv)} ${l.message}\n`)
      .join('');
    return { body, headers: { 'x-slice-size': String(minutes), 'x-ratelimit-remaining': '1999', 'x-ratelimit-reset-after': '60' } };
  });
}

describe('Tardis.dev import end to end', () => {
  const EXPIRY = Date.UTC(2024, 2, 1, 8); // Friday 1 Mar 2024: a free day
  const DAY = '2024-03-01';
  const market = (() => {
    const evs = syntheticDeribit({
      days: 1,
      seed: 11,
      sigma: 3,
      strikeOffsets: [-200, -100, 0, 100, 200],
      quoting: 'naive',
      halfSpread: (v) => 0.0001 + 0.03 * v,
      quoteEveryMs: 5000,
      firstExpiry: EXPIRY,
    });
    const atm = (evs.find((e) => e.type === 'instruments') as Extract<DeribitEvent, { type: 'instruments' }>).specs[4]!.name;
    const trade = (ts: number, direction: 'buy' | 'sell'): DeribitEvent => ({
      type: 'trade', recv: ts + 5, instrument: atm, ts, tradeId: String(ts), seq: 1, price: direction === 'buy' ? 0.05 : 0.0001, amount: 0.3, direction, indexPrice: 48_000, markPrice: 0.01,
    });
    return [...evs, trade(EXPIRY - 10 * 60_000 + 500, 'buy'), trade(EXPIRY - 21 * 60_000 + 700, 'sell')].sort((a, b) => a.recv - b.recv);
  })();
  const specs = (market.find((e) => e.type === 'instruments') as Extract<DeribitEvent, { type: 'instruments' }>).specs;
  const delivery = market.find((e) => e.type === 'delivery') as Extract<DeribitEvent, { type: 'delivery' }>;
  const lister: OptionLister = { expiring: async (c, d) => (c === 'BTC' && d === DAY ? [...specs].reverse().map((s) => s.name) : []) };
  const meta: DeribitMeta = {
    spec: async (name) => specs.find((s) => s.name === name)!,
    deliveryPrice: async (index, d) => (index === 'btc_usd' && d === DAY ? delivery.price : undefined),
  };
  const cfg: Partial<ReplayConfig> = { volStepSec: 10, volScale: 1, tail: 'normal', stepMs: 2000, sampleEverySec: 150, latenciesMs: [0, 250], makerLatencyMs: 50, maxPosition: 3, cooldownSec: 20 };

  function replay(events: DeribitEvent[], c: Partial<ReplayConfig>) {
    const r = new DeribitReplay('BTC', c);
    for (const e of events) r.onEvent(e);
    return r.finish();
  }
  const readEvents = (file: string): DeribitEvent[] =>
    gunzipSync(readFileSync(file))
      .toString('utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as DeribitEvent | { type: 'audit' })
      .filter((e): e is DeribitEvent => e.type !== 'audit');

  it('writes the same index, books and trades the market had, and the replay gives the same results', async () => {
    const out = tmp();
    const server = fakeDataFeeds(asTardis(market), 3); // the server cuts every slice to 3 minutes
    const client = new TardisClient({ fetch: server.f, cacheDir: join(out, 'cache'), sleep: async () => {} });
    const importer = new TardisImporter({ client, lister, meta, outDir: out });
    const r = (await importer.importDay('BTC', DAY))!;
    expect(r).toMatchObject({ instruments: 10, gaps: 0, booksAtWrite: 0, booksAtWindow: 10, badLines: 0 });
    expect(r.disconnects).toEqual({ market: 0, book: 0, trades: 0 });
    // No running estimates in the generated market, so the samples cannot be checked one by one; the rule reproduces the price.
    expect(r.settlement).toMatchObject({ verdict: 'matches', official: delivery.price, coverage: 1 });
    expect(Math.abs(r.settlement.ruleErrUsd!)).toBeLessThan(0.006); // the official price is rounded to the cent

    const imported = readEvents(r.file);
    const writeFrom = EXPIRY - 95 * 60_000;
    for (const type of ['index', 'book', 'trade'] as const) {
      // Kept: writeFrom (06:25) up to one minute after expiry.
      const want = market.filter((e) => e.type === type && e.recv >= writeFrom && e.recv < EXPIRY + 60_000);
      expect(want.length).toBeGreaterThan(0);
      expect(imported.filter((e) => e.type === type)).toEqual(want);
    }
    expect(imported.filter((e) => e.type === 'delivery')).toEqual([{ ...delivery, recv: EXPIRY + 30_000 }]);

    const original = replay(market, cfg);
    const fromTardis = replay(imported, cfg);
    expect(original).toHaveLength(1);
    expect(original[0]!.trades.length).toBeGreaterThan(0);
    expect(original[0]!.trades.some((t) => t.role === 'maker')).toBe(true);
    expect(fromTardis).toEqual(original);

    // A second import is served from the cache and writes the same file.
    const before = server.calls.length;
    const again = (await new TardisImporter({ client: new TardisClient({ fetch: server.f, cacheDir: join(out, 'cache') }), lister, meta, outDir: out }).importDay('BTC', DAY))!;
    expect(server.calls.length).toBe(before);
    expect(again.cacheHits).toBeGreaterThan(0);
    expect(readEvents(again.file)).toEqual(imported);
  });

  it('carries the books through the hours it does not write, and the replay still agrees', async () => {
    const out = tmp();
    const server = fakeDataFeeds(asTardis(market));
    const importer = new TardisImporter({ client: new TardisClient({ fetch: server.f }), lister, meta, outDir: out });
    // Write from 07:00 only: the books (quoted since 06:25) must be written as snapshots of their state then.
    const r = (await importer.importDay('BTC', DAY, { writeFromMin: 60 }))!;
    expect(r.booksAtWrite).toBe(10);
    const imported = readEvents(r.file);
    const at = EXPIRY - 60 * 60_000;
    expect(imported.filter((e) => e.type === 'book' && e.recv === at && e.snapshot)).toHaveLength(10);
    expect(imported.every((e) => e.recv >= at)).toBe(true);
    // Volatility from the 25 minutes before each decision, which both recordings have.
    const c = { ...cfg, volLookbackMin: 25 };
    expect(replay(imported, c)).toEqual(replay(market, c));
  });
});
