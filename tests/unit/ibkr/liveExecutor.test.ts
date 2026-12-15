import { EventEmitter } from 'events';
import { describe, expect, it } from 'vitest';
import { createLog } from '../../../src/shared/core/log.js';
import {
  DEFAULT_LIVE_CONFIG,
  DEFAULT_REHEARSAL_CONFIG,
  LIVE_MARKETS,
  LIVE_PHRASE,
  LiveExecutor,
  LiveLedger,
  REHEARSAL_PHRASE,
  accountPin,
  isLiveAccount,
  mondayOf,
  parseArming,
  type LiveArming,
  type LiveMode,
} from '../../../src/ibkr/liveExecutor.js';
import { staleFirst, type ExecRecord, type ExecutorApiLike, type Trade } from '../../../src/ibkr/orderExecutor.js';
import type { Timers } from '../../../src/ibkr/recorder.js';

type Call = { fn: string; args: unknown[] };

/** A stand-in for an IB Gateway: records requests; the test plays IBKR's callbacks. */
class FakeIb extends EventEmitter implements ExecutorApiLike {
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
  /** IBKR's answer to an order that traded in full. */
  fill(orderId: number, price: number, execId = `E${orderId}`): void {
    this.emit('execDetails', -1, {}, { orderId, execId, price, shares: 1, time: '20270104 15:44:17' });
    this.emit('orderStatus', orderId, 'Filled', 1, 0, price);
    this.emit('commissionReport', { execId, commission: 1.5, currency: 'EUR' });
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

// Monday 2027-01-04, winter: Paris = UTC + 1. The CAC 40 window is 14:40-15:00 UTC.
const DAY = '2027-01-04';
const AT = (hhmmss: string, date = DAY) => Date.parse(`${date}T${hhmmss}Z`);
const LIVE = 'U7654321';
const PAPER = 'DUR123456';
const CAC = 'ibkr-cac40-strong';

function arming(over: Partial<LiveArming> = {}, mode: LiveMode = 'live'): LiveArming {
  return {
    version: 1,
    mode,
    phrase: mode === 'live' ? LIVE_PHRASE : REHEARSAL_PHRASE,
    armedAt: '2027-01-04T07:00:00Z',
    validFrom: '2027-01-04',
    validTo: '2027-01-08',
    streams: [CAC, 'ibkr-aex-strong'],
    reasons: ['arbitrage', 'model'],
    maxPremiumEurPerTrade: 300,
    maxPremiumEurPerDay: 300,
    maxLossEurPerWeek: 200,
    maxLossEurTotal: 300,
    accountPin: accountPin(mode === 'live' ? LIVE : PAPER),
    ...over,
  };
}

function trade(clock: { now: number }, over: Partial<Trade> = {}): Trade {
  return {
    kind: 'trade',
    date: DAY,
    t: clock.now - 100,
    conId: 901,
    localSymbol: 'P4 JAN27 8350 C',
    right: 'C',
    strike: 8350,
    ask: 9.3,
    askSize: 5,
    bid: 2.3,
    fair: 19.4,
    probItm: 0.99,
    edgePts: 10,
    knownFraction: 0.2,
    spot: 8371,
    index: 8371,
    spotSource: 'future',
    mean: 8369,
    sd: 4,
    reason: 'model',
    quoteAgeSec: 300,
    indexMoveSinceQuote: 17,
    winProb: 0.97,
    wall: clock.now - 50,
    ...over,
  };
}

/** The 2026-12-09 pair: the 8350 call left at 9.30 (worth 19.4) and the fresh 8375 put at 8.00 (worth 5.8). */
function pair(clock: { now: number }, t = clock.now - 100): [Trade, Trade] {
  return [
    trade(clock, { t, conId: 902, localSymbol: 'P4 JAN27 8375 P', right: 'P', strike: 8375, ask: 8.0, reason: 'arbitrage', value: 5.83, pairWith: 901, quoteAgeSec: 1 }),
    trade(clock, { t, conId: 901, reason: 'arbitrage', value: 19.42, pairWith: 902 }),
  ];
}

function setup(opts: { at?: string; mode?: LiveMode; accounts?: string; arm?: LiveArming | undefined | 'none'; restore?: ExecRecord[]; stop?: () => boolean; cfg?: Partial<typeof DEFAULT_LIVE_CONFIG> } = {}) {
  const mode = opts.mode ?? 'live';
  const clock = { now: AT(opts.at ?? '14:44:16') };
  const timers = new FakeTimers(clock);
  const ib = new FakeIb();
  const recs: ExecRecord[] = [];
  const state: { arm: LiveArming | undefined } = { arm: opts.arm === 'none' ? undefined : (opts.arm ?? arming({}, mode)) };
  const ex = new LiveExecutor(
    mode,
    ib,
    (r) => recs.push(r),
    () => clock.now,
    createLog('silent'),
    { ...(mode === 'live' ? DEFAULT_LIVE_CONFIG : DEFAULT_REHEARSAL_CONFIG), ...opts.cfg },
    () => (state.arm ? { ok: true, arming: state.arm } : { ok: false, why: 'no arming file' }),
    opts.stop,
    timers,
  );
  if (opts.restore) ex.restoreAll(opts.restore);
  ex.start();
  ib.emit('managedAccounts', opts.accounts ?? (mode === 'live' ? LIVE : PAPER));
  ib.emit('nextValidId', 100);
  const skips = () => recs.filter((r): r is Extract<ExecRecord, { kind: 'skip' }> => r.kind === 'skip');
  return { clock, timers, ib, recs, ex, skips, state };
}

describe('the arming file', () => {
  const text = (a: unknown) => JSON.stringify(a);
  it('is accepted when complete, for its own mode only', () => {
    expect(parseArming(text(arming()), 'live')).toMatchObject({ ok: true });
    expect(parseArming(text(arming({}, 'rehearsal')), 'rehearsal')).toMatchObject({ ok: true });
    // A rehearsal file can never arm real money, and the other way round.
    expect(parseArming(text(arming({}, 'rehearsal')), 'live')).toMatchObject({ ok: false });
    expect(parseArming(text(arming()), 'rehearsal')).toMatchObject({ ok: false });
    expect(parseArming(text({ ...arming(), phrase: REHEARSAL_PHRASE }), 'live')).toMatchObject({ ok: false, why: expect.stringMatching(/phrase/) });
  });

  it('is refused when anything is missing, out of range or too long-lived', () => {
    const bad = (over: Record<string, unknown>) => parseArming(text({ ...arming(), ...over }), 'live');
    expect(parseArming('not json', 'live')).toMatchObject({ ok: false });
    expect(bad({ version: 2 })).toMatchObject({ ok: false });
    expect(bad({ validTo: '2027-01-03' })).toMatchObject({ ok: false, why: expect.stringMatching(/before/) });
    expect(bad({ validTo: '2027-03-01' })).toMatchObject({ ok: false, why: expect.stringMatching(/more than 31 days/) });
    expect(bad({ streams: [] })).toMatchObject({ ok: false });
    expect(bad({ reasons: ['sell'] })).toMatchObject({ ok: false });
    expect(bad({ maxLossEurTotal: 0 })).toMatchObject({ ok: false });
    expect(bad({ maxPremiumEurPerTrade: 'lots' })).toMatchObject({ ok: false });
    expect(bad({ accountPin: 'U7654321' })).toMatchObject({ ok: false });
  });

  it('keeps a hash of the account, never its number', () => {
    expect(accountPin(LIVE)).toMatch(/^[0-9a-f]{64}$/);
    expect(accountPin(LIVE)).not.toBe(accountPin('U7654322'));
    expect(JSON.stringify(arming())).not.toContain('7654321');
    expect(isLiveAccount('U7654321')).toBe(true);
    expect(isLiveAccount('DU1234567')).toBe(false);
    expect(isLiveAccount('F1234567')).toBe(false);
  });
});

describe('LiveExecutor', () => {
  it('refuses a paper port in live mode and a live port in rehearsal', () => {
    const mk = (mode: LiveMode, port: number) => () =>
      new LiveExecutor(mode, new FakeIb(), () => {}, () => 0, createLog('silent'), { ...DEFAULT_LIVE_CONFIG, port }, () => ({ ok: false, why: 'none' }));
    expect(mk('live', 4002)).toThrow(/not a live-trading port/);
    expect(mk('rehearsal', 4001)).toThrow(/not a paper-trading port/);
    expect(mk('live', 4001)).not.toThrow();
  });

  it('trades only the account the arming file was written for', () => {
    // Another live account than the pinned one.
    const other = setup({ accounts: 'U1111111' });
    expect(other.ex.isRefused).toBe(true);
    other.ex.onDecision(CAC, trade(other.clock));
    expect(other.ib.count('placeOrder')).toBe(0);
    expect(JSON.stringify(other.recs)).not.toContain('1111111');
    // A paper account on the live executor, several accounts, and a live account in rehearsal.
    expect(setup({ accounts: PAPER }).ex.isRefused).toBe(true);
    expect(setup({ accounts: `${LIVE},U1111111` }).ex.isRefused).toBe(true);
    expect(setup({ mode: 'rehearsal', accounts: LIVE }).ex.isRefused).toBe(true);
    // The pinned accounts are accepted.
    expect(setup().ex.ready).toBe(true);
    expect(setup({ mode: 'rehearsal' }).ex.ready).toBe(true);
  });

  it('sends nothing without an arming file, before its first day or after its last', () => {
    const none = setup({ arm: 'none' });
    // No arming file: the account cannot even be verified.
    expect(none.ex.isRefused).toBe(true);
    const armedThenRemoved = setup();
    armedThenRemoved.state.arm = undefined;
    armedThenRemoved.ex.onDecision(CAC, trade(armedThenRemoved.clock));
    expect(armedThenRemoved.skips()[0]!.why).toMatch(/^not armed/);
    const early = setup({ arm: arming({ validFrom: '2027-01-05' }) });
    early.ex.onDecision(CAC, trade(early.clock));
    expect(early.skips()[0]!.why).toBe('not armed before 2027-01-05');
    const late = setup({ arm: arming({ validFrom: '2026-12-28', validTo: '2027-01-03' }) });
    late.ex.onDecision(CAC, trade(late.clock));
    expect(late.skips()[0]!.why).toBe('the arming ran out on 2027-01-03');
    expect(armedThenRemoved.ib.count('placeOrder') + early.ib.count('placeOrder') + late.ib.count('placeOrder')).toBe(0);
    expect(late.ex.statusLine()).toMatch(/the arming ran out/);
  });

  it('buys 1 lot, immediate-or-cancel, at the decided ask, on the armed account', () => {
    const { ib, ex, clock, recs } = setup();
    ex.onDecision(CAC, trade(clock));
    expect(ib.orders()).toEqual([
      {
        id: 100,
        contract: { conId: 901, exchange: 'MONEP' },
        order: { action: 'BUY', orderType: 'LMT', totalQuantity: 1, lmtPrice: 9.3, tif: 'IOC', transmit: true, account: LIVE, orderRef: `window-live ${CAC}` },
      },
    ]);
    // The records never hold the account number.
    expect(JSON.stringify(recs)).not.toContain('7654321');
    expect(ex.statusLine()).toMatch(/^live connected \| account live \(verified\) \| ARMED to 2027-01-08/);
  });

  it('keeps to the markets, kinds of decision and premium limits of the arming file', () => {
    const s = setup({ arm: arming({ streams: [CAC], reasons: ['arbitrage'], maxPremiumEurPerTrade: 150, maxPremiumEurPerDay: 200 }) });
    s.ex.onDecision('ibkr-aex-strong', trade(s.clock, { conId: 700, ask: 1 }));
    s.ex.onDecision(CAC, trade(s.clock));
    expect(s.skips().map((r) => r.why)).toEqual(['ibkr-aex-strong is not in the arming file', "'model' decisions are not in the arming file"]);
    const t = setup({ arm: arming({ maxPremiumEurPerTrade: 150, maxPremiumEurPerDay: 200 }) });
    t.ex.onDecision(CAC, trade(t.clock, { ask: 16.2 })); // EUR 164 > 150 per trade
    t.ex.onDecision(CAC, trade(t.clock, { conId: 903, ask: 12 })); // EUR 122: fine
    t.ex.onDecision(CAC, trade(t.clock, { conId: 904, ask: 9 })); // 122 + 92 > 200 a day
    expect(t.skips().map((r) => r.why)).toEqual(['over the per-trade limit (EUR 164 > 150)', 'over the daily limit (EUR 200)']);
    expect(t.ib.orders().map((o) => o.contract['conId'])).toEqual([903]);
  });

  describe('an arbitrage pair, stale leg first', () => {
    it('orders the legs by how far each is under its value', () => {
      const clock = { now: AT('14:44:16') };
      const [put, call] = pair(clock);
      expect(staleFirst(put, call).map((l) => l.conId)).toEqual([901, 902]);
      expect(staleFirst(call, put).map((l) => l.conId)).toEqual([901, 902]);
      // Without model values, the older quote goes first.
      const bare = (l: Trade): Trade => {
        const { value: _v, ...rest } = l;
        return rest;
      };
      expect(staleFirst(bare(put), bare(call)).map((l) => l.conId)).toEqual([901, 902]);
    });

    it('sends the hedge only once the stale leg has filled', () => {
      const { ib, ex, clock, timers, recs } = setup();
      for (const leg of pair(clock)) ex.onDecision(CAC, leg);
      timers.advance(50);
      // Only the stale call so far.
      expect(ib.orders().map((o) => o.contract['conId'])).toEqual([901]);
      ib.emit('execDetails', -1, {}, { orderId: 100, execId: 'E1', price: 9.3, shares: 1, time: '20270104 15:44:17' });
      // The execution alone releases the hedge; the status that follows does not send it twice.
      expect(ib.orders().map((o) => o.contract['conId'])).toEqual([901, 902]);
      ib.emit('orderStatus', 100, 'Filled', 1, 0, 9.3);
      expect(ib.count('placeOrder')).toBe(2);
      expect(ib.orders()[1]!.order).toMatchObject({ lmtPrice: 8.0, tif: 'IOC', totalQuantity: 1 });
      expect(recs.filter((r) => r.kind === 'order').map((r) => (r as { conId: number }).conId)).toEqual([901, 902]);
    });

    it('buys nothing at all when the stale quote is not there', () => {
      const { ib, ex, clock, timers, skips } = setup();
      for (const leg of pair(clock)) ex.onDecision(CAC, leg);
      timers.advance(50);
      // Immediate-or-cancel: the exchange cancels the unfilled order.
      ib.emit('orderStatus', 100, 'Cancelled', 0, 1, 0);
      expect(ib.orders().map((o) => o.contract['conId'])).toEqual([901]);
      expect(skips().map((r) => [r.conId, r.why])).toEqual([[902, 'hedge not sent: first leg not filled']]);
      // The room both legs held is free again: a later pair of the same size can go.
      const [put2, call2] = pair(clock, clock.now - 10);
      ex.onDecision(CAC, { ...put2, conId: 912, pairWith: 911 });
      ex.onDecision(CAC, { ...call2, conId: 911, pairWith: 912 });
      timers.advance(50);
      expect(ib.orders().map((o) => o.contract['conId'])).toEqual([901, 911]);
    });

    it('holds the hedge back when the stop file appears between the legs', () => {
      let stop = false;
      const { ib, ex, clock, timers, skips } = setup({ stop: () => stop });
      for (const leg of pair(clock)) ex.onDecision(CAC, leg);
      timers.advance(50);
      stop = true;
      ib.fill(100, 9.3);
      expect(ib.count('placeOrder')).toBe(1);
      expect(skips()[0]!.why).toBe('hedge not sent: stop file present');
    });

    it('sends a lone leg only when its own order for the other leg filled today', () => {
      const s = setup();
      // The engine says "this put completes the pair with call 901", but this executor never bought 901.
      s.ex.onDecision(CAC, pair(s.clock)[0]);
      s.timers.advance(50);
      expect(s.skips()[0]!.why).toBe("the pair's other leg is not held");
      // After it bought the call as a strong single buy, the put may complete the pair.
      const t = setup();
      t.ex.onDecision(CAC, trade(t.clock));
      t.ib.fill(100, 9.3);
      t.ex.onDecision(CAC, pair(t.clock, t.clock.now - 10)[0]);
      t.timers.advance(50);
      expect(t.ib.orders().map((o) => o.contract['conId'])).toEqual([901, 902]);
    });
  });

  describe('loss limits', () => {
    it('counts a bought option as lost until it is settled, then by its real result', () => {
      const { ib, ex, clock } = setup();
      expect(ex.lossRoom()).toEqual({ week: 200, total: 300 });
      ex.onDecision(CAC, trade(clock)); // 9.3 x 10 + 2 = EUR 95
      ib.fill(100, 9.3);
      expect(ex.lossRoom()!.week).toBeCloseTo(105, 6);
      // Settled at 8374.16: (24.16 - 9.3) x 10 - 1.50 commission = +147.10.
      ex.onResult(CAC, DAY, 8374.16);
      clock.now = AT('14:44:00', '2027-01-05');
      expect(ex.lossRoom()!.week).toBeCloseTo(200 + 147.1, 6);
      expect(ex.ledger.realizedEur(DAY)).toBeCloseTo(147.1, 6);
    });

    it('stops for the week once the limit is reached, and for good at the total', () => {
      // Monday: a call bought for 16.2 expires worthless: -163.50.
      const monday: ExecRecord[] = [
        { kind: 'order', wall: AT('14:44:16'), date: DAY, stream: CAC, orderId: 100, conId: 901, localSymbol: 'C', right: 'C', strike: 8350, limit: 16.2, premiumEur: 164, reason: 'model', decisionT: 0, decisionWall: 0, dry: false },
        { kind: 'fill', wall: AT('14:44:17'), date: DAY, stream: CAC, orderId: 100, execId: 'E1', price: 16.2, shares: 1, time: '' },
        { kind: 'commission', wall: AT('14:44:17'), date: DAY, stream: CAC, orderId: 100, execId: 'E1', commission: 1.5, currency: 'EUR' },
        { kind: 'settle', wall: AT('15:00:05'), date: DAY, stream: CAC, edsp: 8300, fills: 1, premiumEur: 162, payoffEur: 0, commissionEur: 1.5, pnlEur: -163.5 },
      ];
      const tue = setup({ at: '14:44:16', restore: monday });
      tue.clock.now = AT('14:44:16', '2027-01-05');
      expect(tue.ex.lossRoom()!.week).toBeCloseTo(36.5, 6);
      tue.ex.onDecision(CAC, trade(tue.clock, { date: '2027-01-05', ask: 5 })); // EUR 52 at risk > 36.50 of room
      expect(tue.skips()[0]!.why).toBe('weekly loss limit: EUR 37 of room left, this risks 52');
      tue.ex.onDecision(CAC, trade(tue.clock, { date: '2027-01-05', conId: 905, ask: 3 })); // EUR 32: fits
      expect(tue.ib.orders().map((o) => o.contract['conId'])).toEqual([905]);
      // The next Monday the week starts afresh, but the total (EUR 300) still remembers.
      const next = setup({ arm: arming({ validTo: '2027-01-15' }), restore: monday });
      next.clock.now = AT('14:44:16', '2027-01-11');
      expect(next.ex.lossRoom()).toEqual({ week: 200, total: 300 - 163.5 });
      next.ex.onDecision(CAC, trade(next.clock, { date: '2027-01-11', ask: 15 })); // EUR 152 > 136.50 of total room
      expect(next.skips()[0]!.why).toBe('total loss limit: EUR 137 of room left, this risks 152');
    });

    it('counts a completed pair only beyond what it is certain to pay', () => {
      const { ib, ex, clock, timers } = setup();
      for (const leg of pair(clock)) ex.onDecision(CAC, leg);
      timers.advance(50);
      // The call alone: EUR 95 at risk (its hedge, reserved, counts too until it is sent and filled).
      ib.fill(100, 9.3);
      ib.fill(101, 8.0);
      // 9.3 + 8.0 = 17.3 points paid for a certain 25: nothing at risk beyond the fees held back.
      const room = ex.lossRoom()!;
      expect(room.week).toBeCloseTo(200 - 4, 6);
      // A second pair of the same size still fits the EUR 300 a day? No: the cash limit is separate.
      const [put2, call2] = pair(clock, clock.now - 10);
      ex.onDecision(CAC, { ...put2, conId: 912, pairWith: 911 });
      ex.onDecision(CAC, { ...call2, conId: 911, pairWith: 912 });
      timers.advance(50);
      expect(ib.count('placeOrder')).toBe(2);
    });

    it('lets a pair through on the risk of its first leg, not on its whole cost', () => {
      // Weekly room EUR 120: the pair costs EUR 177 but can lose at most the call's EUR 95.
      const { ib, ex, clock, timers } = setup({ arm: arming({ maxLossEurPerWeek: 120 }) });
      for (const leg of pair(clock)) ex.onDecision(CAC, leg);
      timers.advance(50);
      expect(ib.orders().map((o) => o.contract['conId'])).toEqual([901]);
      // A single option of EUR 177 would not pass.
      const s = setup({ arm: arming({ maxLossEurPerWeek: 120 }) });
      s.ex.onDecision(CAC, trade(s.clock, { ask: 17.5 }));
      expect(s.skips()[0]!.why).toMatch(/^weekly loss limit/);
    });
  });

  it('stops sending once the gateway says its API is read-only', () => {
    const { ib, ex, clock, skips, recs } = setup();
    ex.onDecision(CAC, trade(clock));
    ib.emit('error', new Error('API interface is currently in Read-Only mode.'), 321, 100);
    expect(recs.some((r) => r.kind === 'reject')).toBe(true);
    ex.onDecision(CAC, trade(clock, { conId: 903 }));
    expect(skips()[0]!.why).toBe("the gateway's API is read-only");
    expect(ib.count('placeOrder')).toBe(1);
    expect(ex.statusLine()).toMatch(/^live READ-ONLY/);
  });

  it('a restart keeps the day and the ledger', () => {
    const first = setup();
    first.ex.onDecision(CAC, trade(first.clock));
    first.ib.fill(100, 9.3);
    const again = setup({ restore: first.recs });
    expect(again.ex.lossRoom()!.week).toBeCloseTo(105, 6);
    again.ex.onDecision(CAC, trade(again.clock));
    expect(again.skips()[0]!.why).toBe('already ordered today');
  });

  it('rehearses the same rules on the paper account, under its own name', () => {
    const { ib, ex, clock } = setup({ mode: 'rehearsal' });
    ex.onDecision(CAC, trade(clock));
    expect(ib.orders()[0]!.order).toMatchObject({ account: PAPER, tif: 'IOC', orderRef: `window-rehearsal ${CAC}` });
    expect(ex.statusLine()).toMatch(/^rehearsal connected/);
  });
});

describe('more than one contract per order', () => {
  const qty = (ib: FakeIb): number[] => ib.orders().map((o) => o.order['totalQuantity'] as number);
  const today = (ex: LiveExecutor): string => /today ([^|]+) \|/.exec(ex.statusLine())![1]!;
  // Room for a two-contract pair (EUR 354) under the executor's own daily caps.
  const wide = { markets: { ...LIVE_MARKETS, [CAC]: { ...LIVE_MARKETS[CAC]!, maxPremiumEurPerDay: 1000 } }, maxPremiumEurPerDayTotal: 1000 };

  it('needs the arming file to say so: a whole number from 1 to 10', () => {
    expect(parseArming(JSON.stringify(arming({ maxLots: 3 })), 'live').ok).toBe(true);
    for (const maxLots of [0, 2.5, 11, -1]) expect(parseArming(JSON.stringify(arming({ maxLots })), 'live')).toMatchObject({ ok: false, why: 'arming file: maxLots must be a whole number from 1 to 10' });
    // Without it, 5 on offer still means 1 bought.
    const s = setup();
    s.ex.onDecision(CAC, trade(s.clock, { askSize: 5 }));
    expect(qty(s.ib)).toEqual([1]);
    expect(s.recs.find((r) => r.kind === 'order')).not.toHaveProperty('lots');
  });

  it('buys as many as allowed, on offer and within every limit', () => {
    // EUR 95 a contract (9.30 x 10 + fee 2). Allowed 3, 5 on offer, room for all three.
    const a = setup({ arm: arming({ maxLots: 3, maxLossEurPerWeek: 300 }) });
    a.ex.onDecision(CAC, trade(a.clock));
    expect(qty(a.ib)).toEqual([3]);
    expect(a.recs.find((r) => r.kind === 'order')).toMatchObject({ lots: 3, premiumEur: 285 });
    // Only 2 on offer.
    const b = setup({ arm: arming({ maxLots: 3, maxLossEurPerWeek: 300 }) });
    b.ex.onDecision(CAC, trade(b.clock, { askSize: 2 }));
    expect(qty(b.ib)).toEqual([2]);
    // The weekly loss room (EUR 200) holds two, not three.
    const c = setup({ arm: arming({ maxLots: 3 }) });
    c.ex.onDecision(CAC, trade(c.clock));
    expect(qty(c.ib)).toEqual([2]);
    // The per-trade limit holds one.
    const d = setup({ arm: arming({ maxLots: 3, maxPremiumEurPerTrade: 100 }) });
    d.ex.onDecision(CAC, trade(d.clock));
    expect(qty(d.ib)).toEqual([1]);
    // Not even one fits: skipped for the reason that stops one contract.
    const e = setup({ arm: arming({ maxLots: 3, maxPremiumEurPerTrade: 90 }) });
    e.ex.onDecision(CAC, trade(e.clock));
    expect(qty(e.ib)).toEqual([]);
    expect(e.skips().map((r) => r.why)).toEqual(['over the per-trade limit (EUR 95 > 90)']);
  });

  it('counts only what a part-filled order bought', () => {
    const { ib, ex, clock } = setup({ arm: arming({ maxLots: 3, maxLossEurPerWeek: 300 }) });
    ex.onDecision(CAC, trade(clock));
    expect(today(ex)).toContain('cac40-strong 1 orders EUR 285');
    ib.emit('execDetails', -1, {}, { orderId: 100, execId: 'E1', price: 9.3, shares: 2, time: '20270104 15:44:17' });
    // Immediate-or-cancel: the exchange cancels the third contract.
    ib.emit('orderStatus', 100, 'Cancelled', 2, 1, 9.3);
    expect(today(ex)).toContain('cac40-strong 1 orders EUR 190');
    expect(ex.ledger.allDays()[0]!.fills).toEqual([{ orderId: 100, right: 'C', strike: 8350, price: 9.3, shares: 2 }]);
    // EUR 110 of the day (300) and of the loss room are left: one more contract, not three.
    ex.onDecision(CAC, trade(clock, { conId: 903 }));
    expect(qty(ib)).toEqual([3, 1]);
  });

  it("hedges a pair for as many contracts as its stale leg bought", () => {
    // Call 95 + put 82 a contract. Two of each: EUR 354.
    const arm = arming({ maxLots: 2, maxPremiumEurPerTrade: 400, maxPremiumEurPerDay: 400 });
    const a = setup({ arm, cfg: wide });
    for (const leg of pair(a.clock)) a.ex.onDecision(CAC, leg);
    a.timers.advance(50);
    expect(a.ib.orders().map((o) => [o.contract['conId'], o.order['totalQuantity']])).toEqual([[901, 2]]);
    expect(today(a.ex)).toContain('cac40-strong 2 orders EUR 354');
    // One of the two trades, the other is cancelled: the hedge waits for the order to end, then goes for one.
    a.ib.emit('execDetails', -1, {}, { orderId: 100, execId: 'E1', price: 9.3, shares: 1, time: '20270104 15:44:17' });
    expect(a.ib.count('placeOrder')).toBe(1);
    a.ib.emit('orderStatus', 100, 'Cancelled', 1, 1, 9.3);
    expect(a.ib.orders().map((o) => [o.contract['conId'], o.order['totalQuantity']])).toEqual([
      [901, 2],
      [902, 1],
    ]);
    expect(today(a.ex)).toContain('cac40-strong 2 orders EUR 177');

    // Both trade, in two executions: the hedge goes for two at the second, once.
    const b = setup({ arm, cfg: wide });
    for (const leg of pair(b.clock)) b.ex.onDecision(CAC, leg);
    b.timers.advance(50);
    b.ib.emit('execDetails', -1, {}, { orderId: 100, execId: 'E1', price: 9.3, shares: 1, time: '20270104 15:44:17' });
    expect(b.ib.count('placeOrder')).toBe(1);
    b.ib.emit('execDetails', -1, {}, { orderId: 100, execId: 'E2', price: 9.3, shares: 1, time: '20270104 15:44:17' });
    b.ib.emit('orderStatus', 100, 'Filled', 2, 0, 9.3);
    expect(b.ib.orders().map((o) => [o.contract['conId'], o.order['totalQuantity']])).toEqual([
      [901, 2],
      [902, 2],
    ]);

    // The stale quote is not there at all: nothing is bought and all the room is free again.
    const c = setup({ arm, cfg: wide });
    for (const leg of pair(c.clock)) c.ex.onDecision(CAC, leg);
    c.timers.advance(50);
    c.ib.emit('orderStatus', 100, 'Cancelled', 0, 2, 0);
    expect(c.ib.count('placeOrder')).toBe(1);
    expect(today(c.ex)).toContain('cac40-strong 1 orders EUR 0');
  });

  it('limits a pair by what it can lose: the stale leg unhedged, for every contract', () => {
    // Two stale calls unhedged would lose EUR 190: over a EUR 150 week, so one pair only.
    const s = setup({ arm: arming({ maxLots: 2, maxPremiumEurPerTrade: 400, maxPremiumEurPerDay: 400, maxLossEurPerWeek: 150 }), cfg: wide });
    for (const leg of pair(s.clock)) s.ex.onDecision(CAC, leg);
    s.timers.advance(50);
    expect(qty(s.ib)).toEqual([1]);
  });

  it('a restart keeps what a part-filled order bought', () => {
    const first = setup({ arm: arming({ maxLots: 3, maxLossEurPerWeek: 300 }) });
    first.ex.onDecision(CAC, trade(first.clock));
    first.ib.emit('execDetails', -1, {}, { orderId: 100, execId: 'E1', price: 9.3, shares: 2, time: '20270104 15:44:17' });
    first.ib.emit('orderStatus', 100, 'Cancelled', 2, 1, 9.3);
    const again = setup({ arm: arming({ maxLots: 3, maxLossEurPerWeek: 300 }), restore: first.recs });
    expect(today(again.ex)).toContain('cac40-strong 1 orders EUR 190');
    expect(again.ex.lossRoom()).toEqual({ week: 110, total: 110 });
  });
});

describe('LiveLedger', () => {
  it('settles calls and puts at the EDSP, net of commission, once', () => {
    const l = new LiveLedger(() => 10);
    const order = (orderId: number, right: 'C' | 'P', strike: number): ExecRecord => ({ kind: 'order', wall: 0, date: DAY, stream: CAC, orderId, conId: orderId, localSymbol: '', right, strike, limit: 0, premiumEur: 0, reason: 'arbitrage', decisionT: 0, decisionWall: 0, dry: false });
    const fill = (orderId: number, price: number): ExecRecord => ({ kind: 'fill', wall: 0, date: DAY, stream: CAC, orderId, execId: `E${orderId}`, price, shares: 1, time: '' });
    for (const r of [order(1, 'C', 8350), order(2, 'P', 8375), fill(1, 9.3), fill(2, 8.0)]) l.onRecord(r);
    l.onRecord({ kind: 'commission', wall: 0, date: DAY, stream: CAC, orderId: 1, execId: 'E1', commission: 1.5, currency: 'EUR' });
    l.onRecord({ kind: 'commission', wall: 0, date: DAY, stream: CAC, orderId: 2, execId: 'E2', commission: 1.5, currency: 'EUR' });
    expect(l.pairFloorEur(DAY, CAC)).toBeCloseTo(173, 6); // 25 points certain, capped at the 17.3 paid
    const s = l.settle(DAY, CAC, 8374.16, 1)!;
    // Call pays 24.16, put 0.84: 250 - 173 - 3 = +74.
    expect(s).toMatchObject({ fills: 2, premiumEur: 173, commissionEur: 3 });
    expect(s.payoffEur).toBeCloseTo(250, 6);
    expect(s.pnlEur).toBeCloseTo(74, 6);
    l.onRecord(s);
    expect(l.settle(DAY, CAC, 8374.16, 2)).toBeUndefined();
    expect(l.unsettled()).toHaveLength(0);
    expect(l.realizedEur(DAY)).toBeCloseTo(74, 6);
  });

  it('knows the Monday of a week', () => {
    expect(mondayOf('2027-01-04')).toBe('2027-01-04');
    expect(mondayOf('2027-01-08')).toBe('2027-01-04');
    expect(mondayOf('2027-01-10')).toBe('2027-01-04');
    expect(mondayOf('2027-01-11')).toBe('2027-01-11');
  });
});
