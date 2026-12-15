import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDeribitConfig } from '../../../src/deribit/config.js';
import { InstrumentTracker } from '../../../src/deribit/instruments.js';
import { KrakenFeed, krakenSymbol } from '../../../src/deribit/kraken.js';
import { parseInstrument } from '../../../src/deribit/rest.js';
import { RULE_METHOD, SettlementWatcher, deliveryDate } from '../../../src/deribit/settlement.js';
import { DERIBIT_INPUT_TYPES, type DeribitEvent, type OptionSpec } from '../../../src/deribit/types.js';
import { discoverRecordings, loadEvents, newStreamStats, streamEvents } from '../../../src/shared/backtest/eventStream.js';
import { silentLog } from '../../../src/shared/core/log.js';
import { Recorder } from '../../../src/shared/engine/recorder.js';
import { MockWebSocketServer } from '../../mocks/websocketServer.js';
import { rng } from '../shared/helpers.js';

const DAY = 86_400_000;
const EXP1 = Date.UTC(2026, 11, 5, 8); // 5 Dec 2026 08:00 UTC
const EXP2 = EXP1 + DAY;
const EXP3 = EXP1 + 2 * DAY;

function spec(name: string, expiry: number, strike: number, optionType: 'call' | 'put' = 'call'): OptionSpec {
  return {
    name,
    strike,
    optionType,
    expiry,
    instrumentType: 'reversed',
    settlementCurrency: 'BTC',
    tickSize: 0.0001,
    tickSizeSteps: [],
    minTradeAmount: 0.1,
    contractSize: 1,
    priceIndex: 'btc_usd',
  };
}

describe('parseInstrument', () => {
  it('maps a public/get_instruments option record (real payload shape)', () => {
    const raw = {
      state: 'open', price_index: 'btc_usd', kind: 'option', instrument_name: 'BTC-5DEC26-40000-C', maker_commission: 0.0003, taker_commission: 0.0003,
      instrument_type: 'reversed', product_group: 'BTC', instrument_id: 745081, underlying_type: 'crypto', expiration_timestamp: 1796457600000,
      creation_timestamp: 1796291369000, is_active: true, contract_size: 1, tick_size: 0.0001, strike: 40000, counter_currency: 'USD',
      option_type: 'call', min_trade_amount: 0.1, settlement_currency: 'BTC', tick_size_steps: [{ above_price: 0.005, tick_size: 0.0005 }],
    };
    expect(parseInstrument(raw)).toEqual({
      name: 'BTC-5DEC26-40000-C', strike: 40000, optionType: 'call', expiry: 1796457600000, instrumentType: 'reversed', settlementCurrency: 'BTC',
      tickSize: 0.0001, tickSizeSteps: [[0.005, 0.0005]], minTradeAmount: 0.1, contractSize: 1, priceIndex: 'btc_usd',
    });
    expect(new Date(1796457600000).toISOString()).toBe('2026-12-05T08:00:00.000Z');
    expect(parseInstrument({ ...raw, kind: 'future' })).toBeNull();
  });
});

describe('InstrumentTracker', () => {
  const chain = [
    spec('BTC-5DEC26-48000-C', EXP1, 48000),
    spec('BTC-5DEC26-48000-P', EXP1, 48000, 'put'),
    spec('BTC-6DEC26-50000-C', EXP2, 50000),
    spec('BTC-7DEC26-50000-C', EXP3, 50000),
  ];

  it('tracks every strike of the nearest expiries and rolls forward after each expiry', () => {
    const t = new InstrumentTracker(2);
    t.setChain(chain);
    const first = t.recompute(EXP1 - 3_600_000);
    expect(first).toEqual({ added: ['BTC-5DEC26-48000-C', 'BTC-5DEC26-48000-P', 'BTC-6DEC26-50000-C'], removed: [], expiries: [EXP1, EXP2] });
    expect(t.nextExpiry(EXP1 - 1)).toBe(EXP1);
    expect(t.isTracked('BTC-7DEC26-50000-C')).toBe(false);
    // At the expiry instant the expiring options are no longer tracked.
    const roll = t.recompute(EXP1);
    expect(roll).toEqual({ added: ['BTC-7DEC26-50000-C'], removed: ['BTC-5DEC26-48000-C', 'BTC-5DEC26-48000-P'], expiries: [EXP2, EXP3] });
    expect(t.recompute(EXP1 + 1000)).toEqual({ added: [], removed: [], expiries: [EXP2, EXP3] });
  });

  it('drops an instrument only on a final state near its expiry, and picks up new listings', () => {
    const t = new InstrumentTracker(2);
    t.setChain(chain);
    const now = EXP1 - 1000;
    t.recompute(now);
    // Seen on 2026-12-05: at the 08:00 daily settlement EVERY option goes to `settlement` and back to `open`
    // seconds later, and new listings start `inactive`. None of these may drop a live book.
    for (const s of ['open', 'settlement', 'inactive', 'halted']) expect(t.onTerminalState('BTC-5DEC26-48000-C', s, now)).toBe(false);
    // A final state a day before expiry is not trusted: the book stays recorded.
    expect(t.onTerminalState('BTC-6DEC26-50000-C', 'closed', now)).toBe(false);
    expect(t.specs.has('BTC-6DEC26-50000-C')).toBe(true);
    expect(t.onTerminalState('BTC-5DEC26-48000-C', 'delivered', now)).toBe(true);
    expect(t.onTerminalState('BTC-7DEC26-50000-C', 'delivered', EXP3)).toBe(false); // final, but not tracked
    expect(t.recompute(now).removed).toEqual(['BTC-5DEC26-48000-C']);
    t.addSpec(spec('BTC-5DEC26-52000-C', EXP1, 52000));
    expect(t.recompute(now).added).toEqual(['BTC-5DEC26-52000-C']);
    expect(() => new InstrumentTracker(0)).toThrow();
  });
});

describe('SettlementWatcher', () => {
  const START = EXP1 - 1_800_000;
  type Print = { ts: number; price: number };

  /** 1 Hz index prints with jitter, 07:20 to 08:01, on a random walk ($8/s), rounded to the cent. */
  function window(seed: number, o: { drop?: (ts: number) => boolean; sigma?: number; level?: number; changesOnly?: boolean } = {}): Print[] {
    const r = rng(seed);
    const prints: Print[] = [];
    let x = o.level ?? 48_000;
    for (let t = EXP1 - 40 * 60_000; t <= EXP1 + 60_000; t += 1000) {
      x += (o.sigma ?? 8) * r.normal();
      const ts = t + Math.floor(r.uniform() * 300); // prints land a little after each second
      const price = Math.round(x * 100) / 100;
      // Deribit publishes the index only when it changes.
      if (o.changesOnly && prints.length > 0 && prints[prints.length - 1]!.price === price) continue;
      if (!o.drop?.(ts)) prints.push({ ts, price });
    }
    return prints;
  }
  /** Value at t = last print at or before t. */
  const at = (prints: Print[], t: number) => [...prints].reverse().find((p) => p.ts <= t)!.price;
  const ruleTicks = (n = 450) => Array.from({ length: n }, (_, k) => START + (k * 1_800_000) / n + 20);
  const shiftedTicks = (n = 450) => Array.from({ length: n }, (_, k) => START + ((k + 1) * 1_800_000) / n + 20);
  const cents = (x: number) => Math.round(x * 100) / 100;

  /**
   * Deribit's side of one expiry under a given sampling: its running estimate
   * every tick (samples so far plus the current one projected over the rest,
   * rounded to the cent) and the official price.
   */
  function deribit(w: SettlementWatcher, prints: Print[], ticks: number[]): number {
    const n = ticks.length;
    let sum = 0;
    ticks.forEach((t, k) => {
      const x = at(prints, t);
      w.onEstimate(t + 20, cents((sum + (n - k) * x) / n), true, n - k, n);
      sum += x;
    });
    return cents(sum / n);
  }

  function feed(w: SettlementWatcher, prints: Print[]): void {
    for (const p of prints) w.onIndex(p.ts, p.price);
  }

  it('confirms Deribit\'s rule: samples at 07:30:00 .. 07:59:56, each agreeing with the ones implied by its estimate', () => {
    const prints = window(1);
    const w = new SettlementWatcher();
    feed(w, prints);
    const official = deribit(w, prints, ruleTicks());
    const c = w.check(EXP1, official, deliveryDate(EXP1));
    expect(c.date).toBe('2026-12-05');
    expect(c.coverage).toBe(1);
    expect(c.ruleConfirmed).toBe(true);
    expect(c.best?.method).toBe(RULE_METHOD);
    expect(c.ticks).toEqual({ compared: 450, matched: 450, impliedAverage: expect.closeTo(official, 2) });
    expect(c.candidates.map((k) => k.method)).toEqual([
      RULE_METHOD,
      'control: ticks shifted to end at expiry',
      'control: every index print in the window',
      "Deribit's last running estimate",
    ]);
    // The controls really differ, so the check can tell the methods apart.
    expect(Math.abs(c.candidates[1]!.errUsd)).toBeGreaterThan(0.01);
    // With one sample left, Deribit's estimate already is the delivery price.
    expect(c.candidates[3]!.errUsd).toBeCloseTo(0, 9);
  });

  it('flags a change of rule: the official price stops matching and so do the individual samples', () => {
    const prints = window(2);
    const w = new SettlementWatcher();
    feed(w, prints);
    const official = deribit(w, prints, shiftedTicks()); // Deribit samples 07:30:04 .. 08:00:00 instead
    const c = w.check(EXP1, official, '2026-12-05');
    expect(c.ruleConfirmed).toBe(false);
    expect(c.ticks.matched / c.ticks.compared).toBeLessThan(0.5);
    expect(c.ticks.impliedAverage).toBeCloseTo(official, 2); // Deribit's own samples still add up
    expect(c.best?.method).toBe('control: ticks shifted to end at expiry');
  });

  it('copes with an index that is published only when it changes (ETH, cent precision)', () => {
    const prints = window(3, { level: 1400, sigma: 0.01, changesOnly: true });
    expect(prints.filter((p) => p.ts >= START && p.ts <= EXP1).length).toBeLessThan(1500); // many seconds without a print
    const w = new SettlementWatcher();
    feed(w, prints);
    const c = w.check(EXP1, deribit(w, prints, ruleTicks()), '2026-12-05');
    expect(c.coverage).toBe(1);
    expect(c.ruleConfirmed).toBe(true);
    expect(c.ticks.matched).toBe(450);
  });

  it('takes the tick spacing from Deribit\'s total_ticks', () => {
    const prints = window(4);
    const w = new SettlementWatcher();
    feed(w, prints);
    const official = deribit(w, prints, ruleTicks(900)); // 900 ticks -> 2 s spacing
    w.onEstimate(EXP1 - 1000, 47_000, false); // outside the window's samples: ignored
    const c = w.check(EXP1, official, '2026-12-05');
    expect(c.tickSec).toBe(2);
    expect(c.totalTicks).toBe(900);
    expect(c.candidates[0]).toMatchObject({ method: RULE_METHOD, samples: 900 });
    expect(c.ruleConfirmed).toBe(true);
    expect(c.lastEstimate).toMatchObject({ leftTicks: 1, totalTicks: 900 });
  });

  it('does not score a window the recorder partly missed, and never invents samples', () => {
    // Recorder down from 07:40 to 07:45.
    const prints = window(5, { drop: (ts) => ts >= EXP1 - 20 * 60_000 && ts < EXP1 - 15 * 60_000 });
    const w = new SettlementWatcher();
    feed(w, prints);
    const c = w.check(EXP1, 48_000, '2026-12-05');
    expect(c.coverage).toBeLessThan(0.9);
    expect(c.best).toBeUndefined();
    expect(c.ruleConfirmed).toBe(false);
    // Sample reconstructions need every sample: with a 5-minute hole they are left out.
    expect(c.candidates.map((k) => k.method)).toEqual(['control: every index print in the window']);
  });

  it('does not carry an index value across a disconnect', () => {
    const outage = (ts: number) => ts > EXP1 - 16 * 60_000 + 500 && ts < EXP1 - 16 * 60_000 + 9000; // 07:44:00.5 - 07:44:09
    const prints = window(6, { drop: outage });
    const quiet = new SettlementWatcher();
    feed(quiet, prints);
    // Without a disconnect the gap reads as an unchanged index (under 10 s): every sample has a value.
    expect(quiet.check(EXP1, 48_000, '2026-12-05').coverage).toBe(1);
    const w = new SettlementWatcher();
    for (const p of prints) {
      w.onIndex(p.ts, p.price);
      if (p.ts > EXP1 - 16 * 60_000 && p.ts < EXP1 - 16 * 60_000 + 600) w.onBreak(EXP1 - 16 * 60_000 + 700);
    }
    const c = w.check(EXP1, 48_000, '2026-12-05');
    expect(c.coverage).toBeCloseTo(448 / 450, 9); // 07:44:04 and 07:44:08 are unknown
    expect(c.best).toBeUndefined();
  });
});

describe('KrakenFeed', () => {
  let server: MockWebSocketServer;
  afterEach(async () => server.stop());

  it('subscribes to trades and emits each print with Kraken\'s own timestamp', async () => {
    server = new MockWebSocketServer();
    const url = await server.start();
    const sent: unknown[] = [];
    server.setMessageHandler((ws, raw) => {
      sent.push(JSON.parse(raw));
      server.sendToClient(ws, { channel: 'status', type: 'update', data: [{ system: 'online' }] });
      server.sendToClient(ws, { channel: 'heartbeat' });
      server.sendToClient(ws, {
        channel: 'trade', type: 'update',
        data: [
          { symbol: 'BTC/USD', side: 'buy', price: 48131.5, qty: 0.001, ord_type: 'limit', trade_id: 1, timestamp: '2026-12-04T22:16:47.039509Z' },
          { symbol: 'ETH/USD', side: 'buy', price: 1500, qty: 1, ord_type: 'limit', trade_id: 2, timestamp: '2026-12-04T22:16:47.040000Z' },
        ],
      });
    });
    const events: DeribitEvent[] = [];
    const feed = new KrakenFeed(krakenSymbol('btc'), (e) => events.push(e), silentLog);
    // Point the feed at the mock instead of Kraken.
    (feed as unknown as { opts: { url: string } }).opts.url = url;
    feed.start();
    await vi.waitFor(() => expect(events.filter((e) => e.type === 'lead')).toHaveLength(1));
    feed.stop();
    expect(sent[0]).toEqual({ method: 'subscribe', params: { channel: 'trade', symbol: ['BTC/USD'], snapshot: false } });
    expect(events.find((e) => e.type === 'lead')).toMatchObject({ source: 'kraken', price: 48131.5, ts: Date.parse('2026-12-04T22:16:47.039Z') });
    expect(krakenSymbol('eth')).toBe('ETH/USD');
  });
});

describe('loadDeribitConfig', () => {
  it('has safe defaults and derives the index from the currency', () => {
    const c = loadDeribitConfig({});
    expect(c).toMatchObject({ currency: 'BTC', index: 'btc_usd', trackExpiries: 2, bookInterval: '100ms', heartbeatSec: 15, leads: ['coinbase', 'kraken', 'binance'] });
    expect(loadDeribitConfig({ DERIBIT_CURRENCY: 'eth', DERIBIT_LEADS: 'kraken,kraken' })).toMatchObject({ currency: 'ETH', index: 'eth_usd', leads: ['kraken'] });
    expect(loadDeribitConfig({ DERIBIT_LEADS: 'none' }).leads).toEqual([]);
  });

  it('rejects values Deribit or the recorder cannot use', () => {
    expect(() => loadDeribitConfig({ DERIBIT_CURRENCY: 'SOL' })).toThrow(/BTC or ETH/);
    expect(() => loadDeribitConfig({ DERIBIT_HEARTBEAT_SEC: '5' })).toThrow(/10 to 300/);
    expect(() => loadDeribitConfig({ DERIBIT_TRACK_EXPIRIES: '0' })).toThrow(/1 to 6/);
    expect(() => loadDeribitConfig({ DERIBIT_LEADS: 'coinbase,ftx' })).toThrow(/ftx/);
    expect(() => loadDeribitConfig({ DERIBIT_BOOK_INTERVAL: 'raw' })).toThrow();
  });
});

describe('recording round trip', () => {
  const dir = mkdtempSync(join(tmpdir(), 'deribit-rec-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  let now = 0;
  beforeEach(() => {
    now = Date.UTC(2026, 11, 5, 7, 59, 0);
  });

  it('reads back exactly what was recorded, with the Deribit event types and without audit lines', async () => {
    const written: DeribitEvent[] = [
      { type: 'index', recv: now, index: 'btc_usd', ts: now - 10, price: 48000 },
      { type: 'book', recv: now + 1, instrument: 'BTC-5DEC26-48000-C', ts: now, changeId: 1, snapshot: true, bids: [['new', 0.01, 5]], asks: [] },
      { type: 'book', recv: now + 2, instrument: 'BTC-5DEC26-48000-C', ts: now + 1, changeId: 2, prevChangeId: 1, snapshot: false, bids: [['delete', 0.01, 0]], asks: [] },
      { type: 'expiryEst', recv: now + 3, index: 'btc_usd', ts: now + 2, price: 48001, seconds: 58, estimated: true, leftTicks: 15, totalTicks: 450 },
      { type: 'delivery', recv: now + 90_000, index: 'btc_usd', date: '2026-12-05', price: 48002.12 },
    ];
    const rec = new Recorder(dir, 'deribit-btc');
    for (const ev of written) rec.write(ev);
    rec.audit('settlementCheck', { check: { official: 1 } }, now);
    await rec.close();
    const files = discoverRecordings([dir]).get('deribit-btc')!;
    const stats = newStreamStats();
    const read: DeribitEvent[] = [];
    for await (const batch of streamEvents<DeribitEvent>(files, { stats, inputTypes: DERIBIT_INPUT_TYPES })) read.push(...batch);
    expect(read).toEqual(written);
    expect(stats.lines).toBe(written.length + 1);
    expect(loadEvents<DeribitEvent>([dir], DERIBIT_INPUT_TYPES)).toEqual(written);
    // The Up/Down default filter would misread this stream, which is why replays must pass the Deribit types.
    expect(loadEvents([dir]).map((e) => e.type)).toEqual(['book', 'book']);
  });
});
