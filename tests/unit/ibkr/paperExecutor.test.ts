import { EventEmitter } from 'events';
import { describe, expect, it } from 'vitest';
import { createLog } from '../../../src/shared/core/log.js';
import { DEFAULT_PAPER_CONFIG, PaperExecutor, isPaperAccount, type PaperApiLike, type PaperRecord } from '../../../src/ibkr/paperExecutor.js';
import type { Timers } from '../../../src/ibkr/recorder.js';
import type { EngineRecord } from '../../../src/euronext/windowEngine.js';

type Call = { fn: string; args: unknown[] };

/** A stand-in for the paper IB Gateway: records requests; the test plays IBKR's callbacks. */
class FakeIb extends EventEmitter implements PaperApiLike {
  calls: Call[] = [];
  isConnected = false;
  connect(clientId?: number): void {
    this.calls.push({ fn: 'connect', args: [clientId] });
    this.isConnected = true;
  }
  disconnect(): void {
    this.calls.push({ fn: 'disconnect', args: [] });
    this.isConnected = false;
  }
  placeOrder(id: number, contract: object, order: object): void {
    this.calls.push({ fn: 'placeOrder', args: [id, contract, order] });
  }
  cancelOrder(id: number): void {
    this.calls.push({ fn: 'cancelOrder', args: [id] });
  }
  reqOpenOrders(): void {
    this.calls.push({ fn: 'reqOpenOrders', args: [] });
  }
  reqManagedAccts(): void {
    this.calls.push({ fn: 'reqManagedAccts', args: [] });
  }
  count(fn: string): number {
    return this.calls.filter((c) => c.fn === fn).length;
  }
  orders(): Array<{ id: number; contract: Record<string, unknown>; order: Record<string, unknown> }> {
    return this.calls.filter((c) => c.fn === 'placeOrder').map((c) => ({ id: c.args[0] as number, contract: c.args[1] as Record<string, unknown>, order: c.args[2] as Record<string, unknown> }));
  }
}

class FakeTimers implements Timers {
  next = 1;
  pending = new Map<number, { fn: () => void; at: number }>();
  constructor(private readonly clock: { now: number }) {}
  setTimeout(fn: () => void, ms: number): number {
    const id = this.next++;
    this.pending.set(id, { fn, at: this.clock.now + ms });
    return id;
  }
  clearTimeout(h: unknown): void {
    this.pending.delete(h as number);
  }
  /** Move the clock forward, firing due timers in order. */
  advance(ms: number): void {
    const end = this.clock.now + ms;
    for (;;) {
      const due = [...this.pending].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.pending.delete(due[0]);
      this.clock.now = due[1].at;
      due[1].fn();
    }
    this.clock.now = end;
  }
}

// Monday 2026-12-14, winter: Paris = UTC + 1. 15:10 Paris = 14:10 UTC.
const AT = (hhmmss: string) => Date.parse(`2026-12-14T${hhmmss}Z`);
const PAPER = 'DU1234567';

type TradeRec = Extract<EngineRecord, { kind: 'trade' }> & { wall?: number };
function trade(clock: { now: number }, over: Partial<TradeRec> = {}): TradeRec {
  return {
    kind: 'trade',
    date: '2026-12-14',
    t: clock.now - 500,
    conId: 501,
    localSymbol: 'A14 P@1100',
    right: 'P',
    strike: 1100,
    ask: 1.2,
    askSize: 10,
    bid: 1.1,
    fair: 1.5,
    probItm: 0.5,
    edgePts: 0.3,
    knownFraction: 0,
    spot: 1100,
    index: 1100,
    spotSource: 'future',
    mean: 1100,
    sd: 2,
    reason: 'model',
    quoteAgeSec: 5,
    indexMoveSinceQuote: 0,
    wall: clock.now - 200,
    ...over,
  };
}

function setup(opts: { at?: string; accounts?: string; dry?: boolean; stop?: () => boolean; restore?: PaperRecord[] } = {}) {
  const clock = { now: AT(opts.at ?? '14:10:00') };
  const timers = new FakeTimers(clock);
  const ib = opts.dry ? undefined : new FakeIb();
  const recs: PaperRecord[] = [];
  const ex = new PaperExecutor(ib, (r) => recs.push(r), () => clock.now, createLog('silent'), { ...DEFAULT_PAPER_CONFIG, dry: opts.dry ?? false }, opts.stop, timers);
  if (opts.restore) ex.restore(opts.restore);
  ex.start();
  if (ib) {
    ib.emit('managedAccounts', opts.accounts ?? PAPER);
    ib.emit('nextValidId', 100);
  }
  const skips = () => recs.filter((r): r is Extract<PaperRecord, { kind: 'skip' }> => r.kind === 'skip');
  return { clock, timers, ib, recs, ex, skips };
}

describe('PaperExecutor', () => {
  it('knows paper accounts from live ones', () => {
    expect(isPaperAccount('DU1234567')).toBe(true);
    expect(isPaperAccount('DUR123456')).toBe(true);
    expect(isPaperAccount('DURX123456')).toBe(false);
    expect(isPaperAccount('UR123456')).toBe(false);
    expect(isPaperAccount('U1234567')).toBe(false);
    expect(isPaperAccount('DF123')).toBe(false);
    expect(isPaperAccount('')).toBe(false);
  });

  it('refuses a port that is not a paper port', () => {
    expect(() => new PaperExecutor(new FakeIb(), () => {}, () => 0, createLog('silent'), { ...DEFAULT_PAPER_CONFIG, port: 4001 })).toThrow(/not a paper-trading port/);
  });

  it('never sends anything on a live account, and says so without the account number', () => {
    const { ib, ex, recs, clock, skips } = setup({ accounts: 'U7654321' });
    expect(ex.isRefused).toBe(true);
    expect(ib!.count('disconnect')).toBe(1);
    ex.onDecision('ibkr-aex', trade(clock));
    expect(ib!.count('placeOrder')).toBe(0);
    expect(skips()[0]!.why).toMatch(/not a paper account/);
    expect(JSON.stringify(recs)).not.toContain('7654321');
    expect(JSON.stringify(recs)).toContain('U#######');
    // No reconnect attempts after a refusal.
    ib!.emit('disconnected');
    expect(ib!.count('connect')).toBe(1);
  });

  it('refuses a session that manages several accounts', () => {
    const { ex } = setup({ accounts: `${PAPER},DU7654321` });
    expect(ex.isRefused).toBe(true);
  });

  it('buys 1 lot at the decided ask on the paper account, then records status, fill and commission', () => {
    const { ib, recs, clock, ex } = setup();
    expect(ex.ready).toBe(true);
    ex.onDecision('ibkr-aex', trade(clock));
    const [o] = ib!.orders();
    expect(o).toEqual({
      id: 100,
      contract: { conId: 501, exchange: 'FTA' },
      order: { action: 'BUY', orderType: 'LMT', totalQuantity: 1, lmtPrice: 1.2, tif: 'DAY', transmit: true, account: PAPER, orderRef: 'window-engine ibkr-aex' },
    });
    expect(recs.find((r) => r.kind === 'order')).toMatchObject({ orderId: 100, limit: 1.2, premiumEur: 122, dry: false, stream: 'ibkr-aex' });
    ib!.emit('orderStatus', 100, 'Submitted', 0, 1, 0);
    ib!.emit('orderStatus', 100, 'Submitted', 0, 1, 0); // IBKR repeats itself: written once
    ib!.emit('orderStatus', 100, 'Filled', 1, 0, 1.19);
    ib!.emit('execDetails', -1, {}, { orderId: 100, execId: 'E1', price: 1.19, shares: 1, time: '20261214 15:10:01' });
    ib!.emit('commissionReport', { execId: 'E1', commission: 2.31, currency: 'EUR' });
    expect(recs.filter((r) => r.kind === 'status').map((r) => (r as { status: string }).status)).toEqual(['Submitted', 'Filled']);
    expect(recs.find((r) => r.kind === 'fill')).toMatchObject({ orderId: 100, price: 1.19, execId: 'E1' });
    expect(recs.find((r) => r.kind === 'commission')).toMatchObject({ orderId: 100, commission: 2.31, currency: 'EUR' });
  });

  it('cancels an order not filled in time and frees its premium', () => {
    const { ib, recs, clock, timers, ex } = setup();
    // EUR 2.9 x 100 + 2 = 292 of the AEX's EUR 300.
    ex.onDecision('ibkr-aex', trade(clock, { ask: 2.9 }));
    timers.advance(10_000);
    expect(ib!.calls.filter((c) => c.fn === 'cancelOrder').map((c) => c.args[0])).toEqual([100]);
    expect(recs.find((r) => r.kind === 'cancel')).toMatchObject({ orderId: 100 });
    // Until the cancel is confirmed the premium stays held back.
    ex.onDecision('ibkr-aex', trade(clock, { conId: 502, localSymbol: 'A14 P@1102', ask: 0.5 }));
    expect(ib!.count('placeOrder')).toBe(1);
    ib!.emit('orderStatus', 100, 'Cancelled', 0, 1, 0);
    ex.onDecision('ibkr-aex', trade(clock, { conId: 503, localSymbol: 'A14 P@1104', ask: 0.5 }));
    expect(ib!.count('placeOrder')).toBe(2);
  });

  it('skips stale decisions, decisions outside the order window and asks over the cap', () => {
    const s = setup();
    s.ex.onDecision('ibkr-aex', trade(s.clock, { wall: s.clock.now - 4_000 }));
    s.ex.onDecision('ibkr-aex', trade(s.clock, { ask: 3.5 }));
    s.ex.onDecision('ibkr-aex', trade(s.clock, { date: '2026-12-11' }));
    expect(s.skips().map((r) => r.why)).toEqual(['decision too old (4.0 s)', 'ask outside 0..3 points', 'decision for 2026-12-11, today is 2026-12-14']);
    const early = setup({ at: '13:58:00' });
    early.ex.onDecision('ibkr-aex', trade(early.clock));
    expect(early.skips()[0]!.why).toBe('before the order window');
    const late = setup({ at: '14:59:45' });
    late.ex.onDecision('ibkr-aex', trade(late.clock));
    expect(late.skips()[0]!.why).toMatch(/too close to the 16:00 Paris expiry/);
    expect([s.ib, early.ib, late.ib].reduce((a, ib) => a + ib!.count('placeOrder'), 0)).toBe(0);
  });

  it('orders each option once a day, within the premium caps', () => {
    const { ib, clock, ex, skips } = setup();
    ex.onDecision('ibkr-aex', trade(clock, { ask: 1.5 })); // EUR 152
    ex.onDecision('ibkr-aex', trade(clock, { ask: 1.0 })); // same option again
    ex.onDecision('ibkr-aex', trade(clock, { conId: 502, ask: 1.5 })); // EUR 304 in all > 300
    ex.onDecision('ibkr-cac40', trade(clock, { conId: 901, localSymbol: 'P14 C@8300', ask: 12 })); // EUR 121.23 on the CAC's own budget
    expect(ib!.orders().map((o) => o.contract)).toEqual([
      { conId: 501, exchange: 'FTA' },
      { conId: 901, exchange: 'MONEP' },
    ]);
    expect(skips().map((r) => r.why)).toEqual(['already ordered today', 'daily premium limit EUR 300']);
  });

  it('sends both legs of an arbitrage pair or neither', () => {
    const { ib, clock, timers, ex, skips } = setup();
    const t = clock.now - 500;
    ex.onDecision('ibkr-cac40', trade(clock, { t, conId: 901, localSymbol: 'P14 C@8300', right: 'C', strike: 8300, ask: 9.3, reason: 'arbitrage' }));
    expect(ib!.count('placeOrder')).toBe(0);
    ex.onDecision('ibkr-cac40', trade(clock, { t, conId: 902, localSymbol: 'P14 P@8325', strike: 8325, ask: 8.0, reason: 'arbitrage' }));
    timers.advance(300);
    expect(ib!.orders().map((o) => o.contract['conId'])).toEqual([901, 902]);
    // A second pair that would break the CAC's EUR 300 (EUR 175.46 used): neither leg goes.
    const t2 = clock.now - 100;
    ex.onDecision('ibkr-cac40', trade(clock, { t: t2, conId: 903, right: 'C', ask: 9.0, reason: 'arbitrage' }));
    ex.onDecision('ibkr-cac40', trade(clock, { t: t2, conId: 904, ask: 7.0, reason: 'arbitrage' }));
    timers.advance(300);
    expect(ib!.count('placeOrder')).toBe(2);
    expect(skips().map((r) => r.conId)).toEqual([903, 904]);
  });

  it('stops on the stop file and when the gateway is gone', () => {
    let stop = true;
    const s = setup({ stop: () => stop });
    s.ex.onDecision('ibkr-aex', trade(s.clock));
    expect(s.skips()[0]!.why).toBe('stop file present');
    stop = false;
    s.ib!.emit('disconnected');
    s.ex.onDecision('ibkr-aex', trade(s.clock, { conId: 502 }));
    expect(s.skips()[1]!.why).toBe('paper gateway not connected');
    expect(s.ib!.count('placeOrder')).toBe(0);
    // The stop file also cancels what is open.
    const t = setup({ stop: () => stop });
    t.ex.onDecision('ibkr-aex', trade(t.clock));
    stop = true;
    t.ex.tick();
    t.ex.tick();
    expect(t.ib!.calls.filter((c) => c.fn === 'cancelOrder').map((c) => c.args[0])).toEqual([100]);
    stop = false;
    // It reconnects by itself.
    s.timers.advance(10_000);
    expect(s.ib!.count('connect')).toBe(2);
  });

  it('after a reconnect, sends nothing until the new session is shown to be a paper account again', () => {
    const { ib, clock, timers, ex, skips } = setup();
    ib!.emit('disconnected');
    timers.advance(10_000);
    ib!.emit('nextValidId', 200);
    expect(ex.ready).toBe(false);
    ex.onDecision('ibkr-aex', trade(clock));
    expect(skips()[0]!.why).toBe('paper gateway not connected');
    ib!.emit('managedAccounts', 'U7654321');
    expect(ex.isRefused).toBe(true);
    ex.onDecision('ibkr-aex', trade(clock, { conId: 502 }));
    expect(ib!.count('placeOrder')).toBe(0);
  });

  it('a restart keeps the day: earlier orders count against the caps', () => {
    const earlier: PaperRecord[] = [
      { kind: 'order', wall: AT('14:05:00'), date: '2026-12-14', stream: 'ibkr-aex', orderId: 7, conId: 501, localSymbol: 'A14 P@1100', right: 'P', strike: 1100, limit: 2.5, premiumEur: 252, reason: 'model', decisionT: AT('14:05:00'), decisionWall: AT('14:05:00'), dry: false },
      { kind: 'order', wall: AT('14:06:00'), date: '2026-12-14', stream: 'ibkr-aex', orderId: 8, conId: 502, localSymbol: 'A14 P@1102', right: 'P', strike: 1102, limit: 2.0, premiumEur: 202, reason: 'model', decisionT: AT('14:06:00'), decisionWall: AT('14:06:00'), dry: false },
      { kind: 'status', wall: AT('14:06:10'), date: '2026-12-14', stream: 'ibkr-aex', orderId: 8, status: 'Cancelled', filled: 0, remaining: 1, avgFillPrice: 0 },
    ];
    const { ib, clock, ex, skips } = setup({ restore: earlier });
    ex.onDecision('ibkr-aex', trade(clock, { conId: 501, ask: 0.1 }));
    ex.onDecision('ibkr-aex', trade(clock, { conId: 503, ask: 0.6 })); // 252 + 62 > 300
    ex.onDecision('ibkr-aex', trade(clock, { conId: 504, ask: 0.4 })); // 252 + 42 fits (the cancelled order freed its 202)
    expect(skips().map((r) => r.why)).toEqual(['already ordered today', 'daily premium limit EUR 300']);
    expect(ib!.orders().map((o) => o.contract['conId'])).toEqual([504]);
  });

  it('records a rejection and frees the premium', () => {
    const { ib, recs, clock, ex } = setup();
    ex.onDecision('ibkr-aex', trade(clock, { ask: 2.9 }));
    ib!.emit('error', new Error('No trading permissions'), 201, 100);
    expect(recs.find((r) => r.kind === 'reject')).toMatchObject({ orderId: 100, code: 201 });
    ex.onDecision('ibkr-aex', trade(clock, { conId: 502, ask: 2.9 }));
    expect(ib!.count('placeOrder')).toBe(2);
  });

  it('cancels our orders left open by an earlier run, and nobody else\'s', () => {
    const { ib } = setup();
    ib!.emit('openOrder', 55, {}, { orderRef: 'window-engine ibkr-aex' }, { status: 'Submitted' });
    ib!.emit('openOrder', 56, {}, { orderRef: 'manual' }, { status: 'Submitted' });
    ib!.emit('openOrder', 57, {}, { orderRef: 'window-engine ibkr-aex' }, { status: 'Filled' });
    expect(ib!.calls.filter((c) => c.fn === 'cancelOrder').map((c) => c.args[0])).toEqual([55]);
  });

  it('dry run writes the orders without any connection', () => {
    const { recs, clock, ex } = setup({ dry: true });
    ex.onDecision('ibkr-aex', trade(clock));
    expect(recs.find((r) => r.kind === 'order')).toMatchObject({ dry: true, limit: 1.2 });
    expect(ex.statusLine()).toMatch(/^paper DRY/);
  });
});
