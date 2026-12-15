import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { silentLog } from '../../../src/shared/core/log.js';
import { DeribitFeed, type DeribitFeedOptions } from '../../../src/deribit/feed.js';
import type { DeribitEvent } from '../../../src/deribit/types.js';
import { MockDeribit } from './mockDeribit.js';

const BASE = [
  'deribit_price_index.btc_usd',
  'deribit_price_ranking.btc_usd',
  'estimated_expiration_price.btc_usd',
  'deribit_volatility_index.btc_usd',
  'markprice.options.btc_usd',
  'trades.option.BTC.100ms',
  'ticker.BTC-PERPETUAL.100ms',
  'instrument.state.option.BTC',
  'platform_state',
];

describe('DeribitFeed', () => {
  let mock: MockDeribit;
  let feed: DeribitFeed;
  let events: DeribitEvent[];
  let books: string[];
  const states: [string, string][] = [];

  function make(over: Partial<DeribitFeedOptions> = {}): DeribitFeed {
    return new DeribitFeed({
      url: mock.url,
      currency: 'BTC',
      index: 'btc_usd',
      bookInterval: '100ms',
      heartbeatSec: 15,
      fullMarksEveryMs: 60_000,
      emit: (ev) => events.push(ev),
      log: silentLog,
      bookInstruments: () => books,
      isTracked: (n) => books.includes(n),
      onInstrumentState: (n, s) => states.push([n, s]),
      subscribeBatch: 3,
      subscribePaceMs: 5,
      ...over,
    });
  }

  const of = <T extends DeribitEvent['type']>(type: T) => events.filter((e): e is Extract<DeribitEvent, { type: T }> => e.type === type);

  beforeEach(async () => {
    mock = new MockDeribit();
    await mock.start();
    events = [];
    books = ['BTC-5DEC26-48000-C', 'BTC-5DEC26-48000-P', 'BTC-5DEC26-50000-C', 'BTC-6DEC26-48000-C'];
    states.length = 0;
  });

  afterEach(async () => {
    feed?.stop();
    await mock.stop();
  });

  async function connected(over: Partial<DeribitFeedOptions> = {}): Promise<void> {
    feed = make(over);
    feed.start();
    // set_heartbeat, then 9 base channels in batches of 3, then 4 books in batches of 3.
    await vi.waitFor(() => expect(mock.subscribed()).toHaveLength(BASE.length + books.length));
  }

  it('sets the heartbeat, then subscribes the base channels and every book in paced batches', async () => {
    await connected();
    expect(mock.requests[0]).toMatchObject({ method: 'public/set_heartbeat', params: { interval: 15 } });
    expect(mock.subscribed()).toEqual([...BASE, ...books.map((b) => `book.${b}.100ms`)]);
    const batches = mock.requests.filter((r) => r.method === 'public/subscribe').map((r) => (r.params['channels'] as string[]).length);
    expect(batches).toEqual([3, 3, 3, 3, 1]);
    expect(of('feedStatus')[0]).toMatchObject({ feed: 'deribit-btc', connected: true });
  });

  it('answers a heartbeat test_request with public/test, and ignores plain heartbeats', async () => {
    await connected();
    const n = mock.requests.length;
    mock.heartbeat('heartbeat');
    mock.heartbeat('test_request');
    await vi.waitFor(() => expect(mock.requests.slice(n).map((r) => r.method)).toEqual(['public/test']));
  });

  it('turns every channel into its event', async () => {
    await connected();
    mock.push('deribit_price_index.btc_usd', { timestamp: 1000, price: 48000.5, index_name: 'btc_usd' });
    mock.push('deribit_price_ranking.btc_usd', [
      { identifier: 'coinbase', price: 48001, original_price: 48001, weight: 20, enabled: true, timestamp: 990 },
      { identifier: 'kraken', price: 48002, original_price: 48002, weight: 20, enabled: true, timestamp: 995 },
      { identifier: 'binance', price: 48100, original_price: 48100, weight: 0, enabled: false, timestamp: 999 },
    ]);
    mock.push('estimated_expiration_price.btc_usd', { seconds: 600, timestamp: 1001, price: 48010, is_estimated: true, left_ticks: 150, total_ticks: 450 });
    mock.push('estimated_expiration_price.btc_usd', { seconds: 3600, timestamp: 1002, price: 48000, is_estimated: false });
    mock.push('deribit_volatility_index.btc_usd', { timestamp: 1003, volatility: 55.5, index_name: 'btc_usd' });
    mock.push('trades.option.BTC.100ms', [
      { instrument_name: 'BTC-5DEC26-48000-C', timestamp: 1004, trade_id: 42, trade_seq: 7, price: 0.012, amount: 1.5, direction: 'buy', index_price: 48000, mark_price: 0.0118, iv: 61.2, tick_direction: 0 },
      { instrument_name: 'BTC-27DEC26-60000-C', timestamp: 1004, trade_id: '43', trade_seq: 1, price: 0.002, amount: 25, direction: 'sell', index_price: 48000, mark_price: 0.0021, block_trade_id: 'B1' },
    ]);
    mock.push('ticker.BTC-PERPETUAL.100ms', {
      instrument_name: 'BTC-PERPETUAL', timestamp: 1005, best_bid_price: 48010, best_bid_amount: 1000, best_ask_price: 48010.5, best_ask_amount: 2000,
      mark_price: 48010.2, index_price: 48000.5, last_price: 48010, funding_8h: 0.0001, stats: { volume: 1 },
    });
    mock.push('instrument.state.option.BTC', { instrument_name: 'BTC-5DEC26-48000-C', state: 'settlement', timestamp: 1006 });
    await vi.waitFor(() => expect(of('instrumentState')).toHaveLength(1));

    expect(of('index')[0]).toMatchObject({ index: 'btc_usd', ts: 1000, price: 48000.5 });
    expect(of('ranking')[0]).toMatchObject({
      ts: 995, // newest enabled constituent
      rows: [['coinbase', 48001, 20, 1, 990], ['kraken', 48002, 20, 1, 995], ['binance', 48100, 0, 0, 999]],
    });
    const [inWindow, outside] = of('expiryEst');
    expect(inWindow).toMatchObject({ ts: 1001, price: 48010, seconds: 600, estimated: true, leftTicks: 150, totalTicks: 450 });
    expect(outside).toMatchObject({ estimated: false });
    expect(outside).not.toHaveProperty('leftTicks');
    expect(of('dvol')[0]).toMatchObject({ ts: 1003, value: 55.5 });
    expect(of('trade')).toHaveLength(2);
    expect(of('trade')[0]).toMatchObject({ instrument: 'BTC-5DEC26-48000-C', tradeId: '42', seq: 7, price: 0.012, amount: 1.5, direction: 'buy', iv: 61.2 });
    expect(of('trade')[1]).toMatchObject({ tradeId: '43', blockTradeId: 'B1' });
    expect(of('trade')[1]).not.toHaveProperty('iv');
    expect(of('perp')[0]).toMatchObject({ instrument: 'BTC-PERPETUAL', bid: 48010, bidSize: 1000, ask: 48010.5, askSize: 2000, mark: 48010.2, index: 48000.5, last: 48010, funding8h: 0.0001 });
    expect(of('perp')[0]).not.toHaveProperty('stats');
    expect(states).toEqual([['BTC-5DEC26-48000-C', 'settlement']]);
  });

  it('records marks of tracked expiries on every update and the whole chain at the full-chain interval', async () => {
    feed = make({ fullMarksEveryMs: 400 });
    feed.start();
    await vi.waitFor(() => expect(mock.subscribed()).toHaveLength(BASE.length + books.length));
    const chain = (ts: number) => [
      { instrument_name: 'BTC-5DEC26-48000-C', mark_price: 0.01, iv: 0.6, timestamp: ts },
      { instrument_name: 'BTC-27DEC26-60000-C', mark_price: 0.002, iv: 0.7, timestamp: ts },
    ];
    mock.push('markprice.options.btc_usd', chain(1)); // first: full
    await vi.waitFor(() => expect(of('marks')).toHaveLength(1));
    mock.push('markprice.options.btc_usd', chain(2)); // tracked only
    await vi.waitFor(() => expect(of('marks')).toHaveLength(2));
    await new Promise((r) => setTimeout(r, 450));
    mock.push('markprice.options.btc_usd', chain(3)); // full again
    await vi.waitFor(() => expect(of('marks')).toHaveLength(3));
    expect(of('marks').map((m) => [m.full, m.marks.map((r) => r[0])])).toEqual([
      [true, ['BTC-5DEC26-48000-C', 'BTC-27DEC26-60000-C']],
      [false, ['BTC-5DEC26-48000-C']],
      [true, ['BTC-5DEC26-48000-C', 'BTC-27DEC26-60000-C']],
    ]);
    expect(of('marks')[0]!.marks[0]).toEqual(['BTC-5DEC26-48000-C', 0.01, 0.6]);
  });

  it('records platform locks for its own index only, and only when the state changes', async () => {
    await connected();
    mock.push('platform_state', { price_index: 'btc_usd', locked: false });
    mock.push('platform_state', { price_index: 'arb_usdc', locked: true });
    mock.push('platform_state', { price_index: 'btc_usd', locked: false });
    mock.push('platform_state', { price_index: 'btc_usd', locked: true });
    mock.push('deribit_price_index.btc_usd', { timestamp: 1, price: 1, index_name: 'btc_usd' }); // marker
    await vi.waitFor(() => expect(of('index')).toHaveLength(1));
    expect(of('platform').map((p) => p.locked)).toEqual([false, true]);
  });

  it('passes books through in sequence and resyncs on a gap', async () => {
    await connected();
    const name = 'BTC-5DEC26-48000-C';
    const ch = `book.${name}.100ms`;
    mock.push(ch, { instrument_name: name, type: 'snapshot', change_id: 10, timestamp: 1, bids: [['new', 0.01, 5]], asks: [['new', 0.012, 3]] });
    mock.push(ch, { instrument_name: name, type: 'change', change_id: 11, prev_change_id: 10, timestamp: 2, bids: [['change', 0.01, 4]], asks: [] });
    mock.push(ch, { instrument_name: name, type: 'change', change_id: 15, prev_change_id: 13, timestamp: 3, bids: [], asks: [['delete', 0.012, 0]] }); // gap
    mock.push(ch, { instrument_name: name, type: 'change', change_id: 16, prev_change_id: 15, timestamp: 4, bids: [], asks: [] }); // ignored until resync
    await vi.waitFor(() => expect(mock.unsubscribed()).toEqual([ch]));
    await vi.waitFor(() => expect(mock.subscribed().filter((c) => c === ch)).toHaveLength(2));
    mock.push(ch, { instrument_name: name, type: 'snapshot', change_id: 20, timestamp: 5, bids: [['new', 0.01, 4]], asks: [] });
    mock.push(ch, { instrument_name: name, type: 'change', change_id: 21, prev_change_id: 20, timestamp: 6, bids: [['delete', 0.01, 0]], asks: [] });
    await vi.waitFor(() => expect(of('book')).toHaveLength(4));

    expect(of('book').map((b) => [b.changeId, b.snapshot, b.prevChangeId])).toEqual([
      [10, true, undefined],
      [11, false, 10],
      [20, true, undefined],
      [21, false, 20],
    ]);
    expect(of('book')[0]).toMatchObject({ instrument: name, ts: 1, bids: [['new', 0.01, 5]], asks: [['new', 0.012, 3]] });
    expect(of('bookGap')).toEqual([expect.objectContaining({ instrument: name, expectedPrev: 11, gotPrev: 13 })]);
    expect(feed.stats).toMatchObject({ gaps: 1, resyncs: 1 });
  });

  it('ignores books it is not tracking', async () => {
    await connected();
    mock.push('book.BTC-27DEC26-60000-C.100ms', { instrument_name: 'BTC-27DEC26-60000-C', type: 'snapshot', change_id: 1, timestamp: 1, bids: [], asks: [] });
    mock.push('deribit_price_index.btc_usd', { timestamp: 1, price: 1, index_name: 'btc_usd' });
    await vi.waitFor(() => expect(of('index')).toHaveLength(1));
    expect(of('book')).toHaveLength(0);
  });

  it('adds and removes book subscriptions at runtime', async () => {
    await connected();
    const from = mock.requests.length;
    await feed.updateBooks(['BTC-7DEC26-48000-C'], ['BTC-5DEC26-48000-C', 'BTC-NOT-TRACKED']);
    expect(mock.unsubscribed(from)).toEqual(['book.BTC-5DEC26-48000-C.100ms']);
    expect(mock.subscribed(from)).toEqual(['book.BTC-7DEC26-48000-C.100ms']);
    expect(feed.bookCount).toBe(4);
  });

  it('survives the 08:00 rollover burst: changes are coalesced and paced under the rate limit', async () => {
    // Deribit closed both connections at 08:00:02 on 2026-12-05 when one unsubscribe per expiring option went out at once.
    mock.minSubscriptionGapMs = 20;
    feed = make({ subscribePaceMs: 30, coalesceMs: 20 });
    feed.start();
    // The initial subscriptions go through the same pacer, so they pass the limit too.
    await vi.waitFor(() => expect(mock.subscribed()).toHaveLength(BASE.length + books.length), { timeout: 5000 });
    const from = mock.requests.length;
    const gone = ['BTC-5DEC26-48000-C', 'BTC-5DEC26-48000-P', 'BTC-5DEC26-50000-C'];
    const fresh = ['BTC-7DEC26-48000-C', 'BTC-7DEC26-48000-P', 'BTC-7DEC26-50000-C', 'BTC-7DEC26-52000-C'];
    // One call per instrument, all in the same instant, as the recorder makes them.
    await Promise.all([...gone.map((n) => feed.updateBooks([], [n])), ...fresh.map((n) => feed.updateBooks([n], []))]);
    expect(mock.overLimitCloses).toBe(0);
    expect(mock.connections).toBe(1);
    expect(mock.unsubscribed(from).sort()).toEqual(gone.map((n) => `book.${n}.100ms`).sort());
    expect(mock.subscribed(from).sort()).toEqual(fresh.map((n) => `book.${n}.100ms`).sort());
    // Seven changes, batches of three: 1 unsubscribe + 3 subscribe requests, not seven separate ones.
    const sent = mock.requests.slice(from);
    expect(sent).toHaveLength(1 + Math.ceil(fresh.length / 3));
    for (let i = 1; i < sent.length; i++) expect(sent[i]!.at - sent[i - 1]!.at).toBeGreaterThanOrEqual(20);
    expect(feed.bookCount).toBe(books.length - gone.length + fresh.length);
  });

  it('sends nothing for a book removed and added back before the change goes out', async () => {
    await connected({ coalesceMs: 30 });
    const from = mock.requests.length;
    const name = 'BTC-6DEC26-48000-C';
    await Promise.all([feed.updateBooks([], [name]), feed.updateBooks([name], [])]);
    expect(mock.requests.slice(from)).toHaveLength(0);
    expect(feed.bookCount).toBe(books.length);
  });

  it('counts subscriptions the server does not confirm', async () => {
    mock.reject.add('book.BTC-5DEC26-50000-C.100ms');
    await connected();
    await vi.waitFor(() => expect(feed.stats.subscribeFailures).toBe(1));
  });

  it('reconnects and subscribes everything again after the connection drops', async () => {
    await connected();
    const name = 'BTC-5DEC26-48000-C';
    mock.push(`book.${name}.100ms`, { instrument_name: name, type: 'snapshot', change_id: 1, timestamp: 1, bids: [], asks: [] });
    await vi.waitFor(() => expect(of('book')).toHaveLength(1));
    const from = mock.requests.length;
    mock.dropClient();
    await vi.waitFor(() => expect(mock.connections).toBe(2), { timeout: 5000 });
    await vi.waitFor(() => expect(mock.subscribed(from)).toHaveLength(BASE.length + books.length), { timeout: 5000 });
    expect(mock.requests[from]!.method).toBe('public/set_heartbeat');
    expect(of('feedStatus').map((s) => s.connected)).toEqual([true, false, true]);
    // A change continuing the old sequence is a gap now: the new session must start from a fresh snapshot.
    mock.push(`book.${name}.100ms`, { instrument_name: name, type: 'change', change_id: 2, prev_change_id: 1, timestamp: 2, bids: [], asks: [] });
    await vi.waitFor(() => expect(of('bookGap')).toHaveLength(1));
  });
});
