import { describe, expect, it } from 'vitest';
import { BookStates, DayCheckpointer } from '../../../src/deribit/bookState.js';
import { DeribitReplay, type ReplayConfig } from '../../../src/deribit/replay/expiryReplay.js';
import type { DeribitEvent } from '../../../src/deribit/types.js';
import { syntheticDeribit } from './syntheticDeribit.js';

const FEED = 'deribit-btc';
type Book = Extract<DeribitEvent, { type: 'book' }>;
const book = (instrument: string, changeId: number, prevChangeId: number | undefined, bids: Book['bids'], asks: Book['asks'] = []): Book => ({
  type: 'book',
  recv: changeId,
  instrument,
  ts: changeId,
  changeId,
  ...(prevChangeId !== undefined ? { prevChangeId } : {}),
  snapshot: prevChangeId === undefined,
  bids,
  asks,
});

describe('BookStates', () => {
  it('rebuilds books from snapshots and changes and writes them back as snapshots', () => {
    const s = new BookStates();
    s.onEvent(book('A', 1, undefined, [['new', 0.01, 1], ['new', 0.009, 2]], [['new', 0.012, 3]]), FEED);
    s.onEvent(book('A', 2, 1, [['change', 0.01, 0.5], ['delete', 0.009, 0]], [['new', 0.011, 1]]), FEED);
    s.onEvent(book('B', 5, 4, [['new', 0.02, 1]]), FEED); // a change before any snapshot: not a book
    expect(s.snapshots(99)).toEqual([
      { type: 'book', recv: 99, instrument: 'A', ts: 2, changeId: 2, snapshot: true, bids: [['new', 0.01, 0.5]], asks: [['new', 0.011, 1], ['new', 0.012, 3]] },
    ]);
  });

  it('drops a book on a broken sequence, a gap, a disconnect of its feed, or when it is no longer tracked', () => {
    const s = new BookStates();
    const fresh = () => {
      for (const n of ['A', 'B', 'C']) s.onEvent(book(n, 1, undefined, [['new', 0.01, 1]]), FEED);
    };
    fresh();
    s.onEvent(book('A', 3, 2, [['change', 0.01, 2]]), FEED); // 2 missed
    s.onEvent({ type: 'bookGap', recv: 1, instrument: 'B', expectedPrev: 1, gotPrev: 3 }, FEED);
    expect(s.snapshots(0).map((b) => b.instrument)).toEqual(['C']);
    s.onEvent({ type: 'feedStatus', recv: 2, feed: 'kraken', connected: false }, FEED); // another feed: no effect
    expect(s.size).toBe(1);
    s.onEvent({ type: 'feedStatus', recv: 2, feed: FEED, connected: false }, FEED);
    expect(s.size).toBe(0);
    fresh();
    s.onEvent({ type: 'tracking', recv: 3, expiries: [], instruments: ['B'] }, FEED);
    expect(s.snapshots(0).map((b) => b.instrument)).toEqual(['B']);
  });
});

describe('DayCheckpointer', () => {
  it('fires once at each UTC day change, not when it first starts', () => {
    const at: number[] = [];
    const c = new DayCheckpointer((now) => at.push(now));
    const d = Date.UTC(2026, 11, 6);
    for (const t of [d - 5000, d - 1, d + 3, d + 4000, d + 86_400_000 + 10, d + 86_400_000 + 20]) c.tick(t);
    expect(at).toEqual([d + 3, d + 86_400_000 + 10]);
  });
});

describe('a day file that starts with a checkpoint', () => {
  it('replays exactly like the recording it was cut from', () => {
    const expiry = Date.UTC(2026, 11, 7, 8);
    const events = syntheticDeribit({ days: 1, seed: 21, sigma: 3, strikeOffsets: [-100, 0, 100], quoting: 'naive', halfSpread: (v) => 0.0001 + 0.03 * v, quoteEveryMs: 5000, firstExpiry: expiry });
    const cut = expiry - 60 * 60_000; // the new "file" starts at 07:00
    const books = new BookStates();
    for (const e of events) if (e.recv < cut) books.onEvent(e, FEED);
    const instruments = events.find((e) => e.type === 'instruments')!;
    const checkpoint: DeribitEvent[] = [{ ...instruments, recv: cut }, ...books.snapshots(cut)];
    expect(checkpoint.length).toBeGreaterThan(1);
    const cfg: Partial<ReplayConfig> = { volStepSec: 10, volScale: 1, tail: 'normal', stepMs: 2000, sampleEverySec: 150, latenciesMs: [0, 250], makerLatencyMs: -1, volLookbackMin: 25 };
    const replay = (evs: DeribitEvent[]) => {
      const r = new DeribitReplay('BTC', cfg);
      for (const e of evs) r.onEvent(e);
      return r.finish();
    };
    const whole = replay(events);
    expect(whole[0]!.trades.length).toBeGreaterThan(0);
    expect(replay([...checkpoint, ...events.filter((e) => e.recv >= cut)])).toEqual(whole);
    // Without the checkpoint the books never come back: nothing is decided.
    expect(replay(events.filter((e) => e.recv >= cut && e.type !== 'instruments'))[0]?.trades ?? []).toEqual([]);
  });
});
