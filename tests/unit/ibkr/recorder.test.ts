import { EventEmitter } from 'events';
import { describe, expect, it } from 'vitest';
import { createLog } from '../../../src/shared/core/log.js';
import { centreLevel, DEFAULT_IBKR_CONFIG, IbkrRecorder, type IbApiLike, type Timers } from '../../../src/ibkr/recorder.js';
import type { IbkrEvent } from '../../../src/ibkr/types.js';

type Call = { fn: string; args: unknown[] };

/** A stand-in for IB Gateway: records requests; the test plays IBKR's callbacks. */
class FakeIb extends EventEmitter implements IbApiLike {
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
  reqMarketDataType(t: number): void {
    this.calls.push({ fn: 'reqMarketDataType', args: [t] });
  }
  reqContractDetails(reqId: number, contract: object): void {
    this.calls.push({ fn: 'reqContractDetails', args: [reqId, contract] });
  }
  reqSecDefOptParams(reqId: number, sym: string, ex: string, secType: string, conId: number): void {
    this.calls.push({ fn: 'reqSecDefOptParams', args: [reqId, sym, ex, secType, conId] });
  }
  reqMktData(reqId: number, contract: object): void {
    this.calls.push({ fn: 'reqMktData', args: [reqId, contract] });
  }
  cancelMktData(reqId: number): void {
    this.calls.push({ fn: 'cancelMktData', args: [reqId] });
  }
  reqCurrentTime(): void {
    this.calls.push({ fn: 'reqCurrentTime', args: [] });
  }
  last(fn: string): Call {
    const c = [...this.calls].reverse().find((x) => x.fn === fn);
    if (!c) throw new Error(`no ${fn} call`);
    return c;
  }
  count(fn: string): number {
    return this.calls.filter((c) => c.fn === fn).length;
  }
}

class FakeTimers implements Timers {
  next = 1;
  pending = new Map<number, { fn: () => void; ms: number }>();
  setTimeout(fn: () => void, ms: number): number {
    const id = this.next++;
    this.pending.set(id, { fn, ms });
    return id;
  }
  clearTimeout(h: unknown): void {
    this.pending.delete(h as number);
  }
  /** Fire the pending timer with the shortest delay. */
  fireNext(): number {
    const [id, t] = [...this.pending].sort((a, b) => a[1].ms - b[1].ms)[0] ?? [];
    if (id === undefined || !t) throw new Error('no timer');
    this.pending.delete(id);
    t.fn();
    return t.ms;
  }
}

const flush = () => new Promise((r) => setImmediate(r));

const INDEX = 946200;
const FUT = 500;
const detailsOf = (conId: number, secType: string, extra: Record<string, unknown> = {}) => ({
  contract: { conId, secType, symbol: 'CAC40', exchange: 'MONEP', currency: 'EUR', localSymbol: `L${conId}`, tradingClass: 'PXD', multiplier: secType === 'IND' ? undefined : '10', ...extra },
  minTick: 0.1,
});

function setup(startIso = '2026-12-10T13:00:00Z') {
  const ib = new FakeIb();
  const timers = new FakeTimers();
  const events: IbkrEvent[] = [];
  let now = Date.parse(startIso);
  const rec = new IbkrRecorder(ib, (e) => events.push(e), () => now, createLog('silent'), { ...DEFAULT_IBKR_CONFIG, maxOptionLines: 4 }, timers);
  return { ib, timers, events, rec, setNow: (iso: string) => (now = Date.parse(iso)) };
}

/** Play IBKR's answers to one discovery round. */
async function answerDiscovery(ib: FakeIb, expirations: string[], optionStrikes: number[], optionExpiry: string, firstOptConId = 1000) {
  await flush();
  const idxReq = ib.last('reqContractDetails').args[0] as number;
  expect(ib.last('reqContractDetails').args[1]).toMatchObject({ secType: 'IND', symbol: 'CAC40', exchange: 'MONEP' });
  ib.emit('contractDetails', idxReq, detailsOf(INDEX, 'IND'));
  ib.emit('contractDetailsEnd', idxReq);
  await flush();
  const futReq = ib.last('reqContractDetails').args[0] as number;
  ib.emit('contractDetails', futReq, detailsOf(FUT, 'FUT', { lastTradeDateOrContractMonth: '20261218' }));
  ib.emit('contractDetails', futReq, detailsOf(FUT + 1, 'FUT', { lastTradeDateOrContractMonth: '20270115' }));
  ib.emit('contractDetailsEnd', futReq);
  await flush();
  const p = ib.last('reqSecDefOptParams');
  expect(p.args.slice(1)).toEqual(['CAC40', '', 'IND', INDEX]);
  ib.emit('securityDefinitionOptionParameter', p.args[0], 'MONEP', INDEX, 'PXD', '10', expirations, optionStrikes);
  ib.emit('securityDefinitionOptionParameterEnd', p.args[0]);
  await flush();
  const optReq = ib.last('reqContractDetails');
  expect(optReq.args[1]).toMatchObject({ secType: 'OPT', lastTradeDateOrContractMonth: optionExpiry });
  let id = firstOptConId;
  for (const k of optionStrikes) {
    for (const right of ['C', 'P']) {
      ib.emit('contractDetails', optReq.args[0], detailsOf(id++, 'OPT', { strike: k, right, lastTradeDateOrContractMonth: optionExpiry }));
    }
  }
  ib.emit('contractDetailsEnd', optReq.args[0]);
  await flush();
}

const subscribedConIds = (ib: FakeIb, from = 0) =>
  ib.calls.slice(from).filter((c) => c.fn === 'reqMktData').map((c) => (c.args[1] as { conId: number }).conId);
const reqIdOf = (ib: FakeIb, conId: number) =>
  [...ib.calls].reverse().find((c) => c.fn === 'reqMktData' && (c.args[1] as { conId: number }).conId === conId)!.args[0] as number;

describe('IbkrRecorder', () => {
  it('connects, discovers the chain and subscribes the index, front future and nearest strikes', async () => {
    const { ib, events, rec } = setup();
    rec.start();
    expect(ib.last('connect').args).toEqual([17]);
    ib.emit('nextValidId', 1);
    expect(ib.last('reqMarketDataType').args).toEqual([3]);
    await answerDiscovery(ib, ['20261210', '20261211'], [8200, 8300, 8400], '20261210');
    // Budget 4 option lines: two strikes around the middle one (no index price yet; ties go to the lower strike).
    expect(subscribedConIds(ib)).toEqual([INDEX, FUT, 1000, 1001, 1002, 1003]);
    expect(rec.trackedExpiry).toBe('20261210');
    const types = events.map((e) => e.type);
    expect(types).toEqual(['feedStatus', 'optionParams', 'contracts', 'tracking']);
    const tracking = events.at(-1) as Extract<IbkrEvent, { type: 'tracking' }>;
    expect(tracking.conIds).toEqual([INDEX, FUT, 1000, 1001, 1002, 1003]);
  });

  it("subscribes to the next future too on the front future's expiry day", async () => {
    // Thursday 2026-12-17: the December future (FUT, 20261218) alone.
    const thu = setup('2026-12-17T09:00:00Z');
    thu.rec.start();
    thu.ib.emit('nextValidId', 1);
    await answerDiscovery(thu.ib, ['20261218'], [8200, 8300], '20261218');
    expect(subscribedConIds(thu.ib)).toEqual([INDEX, FUT, 1000, 1001, 1002, 1003]);
    // Friday 2026-12-18 (monthly expiry): December and January, so the engine can price off January.
    const fri = setup('2026-12-18T09:00:00Z');
    fri.rec.start();
    fri.ib.emit('nextValidId', 1);
    await answerDiscovery(fri.ib, ['20261218'], [8200, 8300], '20261218');
    expect(subscribedConIds(fri.ib)).toEqual([INDEX, FUT, FUT + 1, 1000, 1001, 1002, 1003]);
    const contracts = fri.events.find((e) => e.type === 'contracts') as Extract<IbkrEvent, { type: 'contracts' }>;
    expect(contracts.specs.filter((s) => s.secType === 'FUT').map((s) => s.expiry)).toEqual(['20261218', '20270115']);
  });

  it('records ticks with names, drops unknown requests and IBKR sentinels', async () => {
    const { ib, events, rec } = setup();
    rec.start();
    ib.emit('nextValidId', 1);
    await answerDiscovery(ib, ['20261210'], [8300], '20261210');
    events.length = 0;
    ib.emit('tickPrice', reqIdOf(ib, INDEX), 4, 8339.66);
    ib.emit('tickPrice', reqIdOf(ib, 1000), 66, 12.5);
    ib.emit('tickSize', reqIdOf(ib, 1000), 0, undefined);
    ib.emit('tickPrice', 999999, 1, 1);
    ib.emit('tickString', reqIdOf(ib, 1000), 45, '1765378800');
    ib.emit('tickOptionComputation', reqIdOf(ib, 1000), 13, 0, -1, -2, 12.4, 0, 0, 0, 0, Number.MAX_VALUE);
    ib.emit('tickOptionComputation', reqIdOf(ib, 1000), 10, 0, 0.18, 0.51, 12.3, 0, 0, 0, 0, 8339.7);
    ib.emit('marketDataType', reqIdOf(ib, 1000), 3);
    expect(events).toEqual([
      { type: 'tick', recv: expect.any(Number), conId: INDEX, f: 'LAST', v: 8339.66 },
      { type: 'tick', recv: expect.any(Number), conId: 1000, f: 'DELAYED_BID', v: 12.5 },
      { type: 'tickStr', recv: expect.any(Number), conId: 1000, f: 'LAST_TIMESTAMP', v: '1765378800' },
      { type: 'optComp', recv: expect.any(Number), conId: 1000, f: 'MODEL_OPTION', optPrice: 12.4 },
      { type: 'optComp', recv: expect.any(Number), conId: 1000, f: 'BID_OPTION', iv: 0.18, delta: 0.51, optPrice: 12.3, undPrice: 8339.7 },
      { type: 'mdType', recv: expect.any(Number), conId: 1000, mdt: 3 },
    ]);
    expect(rec.statusLine()).toContain('CAC40 8339.66');
  });

  it('treats "no security definition" as an empty answer and still records the index', async () => {
    const { ib, rec } = setup();
    rec.start();
    ib.emit('nextValidId', 1);
    await flush();
    const idxReq = ib.last('reqContractDetails').args[0] as number;
    ib.emit('contractDetails', idxReq, detailsOf(INDEX, 'IND'));
    ib.emit('contractDetailsEnd', idxReq);
    await flush();
    const futReq = ib.last('reqContractDetails').args[0] as number;
    ib.emit('error', new Error('No security definition has been found'), 200, futReq);
    await flush();
    const p = ib.last('reqSecDefOptParams');
    ib.emit('securityDefinitionOptionParameterEnd', p.args[0]);
    await flush();
    expect(subscribedConIds(ib)).toEqual([INDEX]);
    expect(rec.trackedExpiry).toBeNull();
  });

  it('reconnects with backoff after a disconnect and subscribes again', async () => {
    const { ib, events, timers, rec } = setup();
    rec.start();
    ib.emit('nextValidId', 1);
    await answerDiscovery(ib, ['20261210'], [8300], '20261210');
    const before = ib.calls.length;
    ib.emit('connectionClosed');
    expect(events.at(-1)).toMatchObject({ type: 'feedStatus', connected: false });
    expect(rec.subscriptions).toBe(0);
    expect(timers.fireNext()).toBe(5_000);
    expect(ib.count('connect')).toBe(2);
    ib.emit('nextValidId', 2);
    await answerDiscovery(ib, ['20261210'], [8300], '20261210');
    expect(subscribedConIds(ib, before)).toEqual([INDEX, FUT, 1000, 1001]);
    expect(events.filter((e) => e.type === 'feedStatus').map((e) => (e as { connected: boolean }).connected)).toEqual([true, false, true]);
  });

  it('backs off up to a minute while the gateway is down', () => {
    const { ib, timers, rec } = setup();
    rec.start();
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) {
      ib.emit('disconnected');
      waits.push(timers.fireNext());
    }
    expect(waits).toEqual([5_000, 10_000, 20_000, 40_000, 60_000, 60_000]);
  });

  it('resubscribes when IBKR reports connectivity restored with data lost (1101)', async () => {
    const { ib, rec } = setup();
    rec.start();
    ib.emit('nextValidId', 1);
    await answerDiscovery(ib, ['20261210'], [8300], '20261210');
    const before = ib.calls.length;
    ib.emit('error', new Error('Connectivity between IB and TWS has been restored - data lost.'), 1101, -1);
    expect(ib.calls.slice(before).filter((c) => c.fn === 'cancelMktData')).toHaveLength(4);
    expect(subscribedConIds(ib, before)).toEqual([INDEX, FUT, 1000, 1001]);
  });

  it('moves to the next expiry five minutes after 16:00 Paris', async () => {
    const { ib, events, timers, rec, setNow } = setup('2026-12-10T14:30:00Z');
    rec.start();
    ib.emit('nextValidId', 1);
    await answerDiscovery(ib, ['20261210', '20261211'], [8300], '20261210');
    expect([...timers.pending.values()].map((t) => t.ms)).toEqual([Date.parse('2026-12-10T15:05:00Z') - Date.parse('2026-12-10T14:30:00Z')]);
    setNow('2026-12-10T15:05:00Z');
    const before = ib.calls.length;
    timers.fireNext();
    await answerDiscovery(ib, ['20261210', '20261211'], [8300], '20261211', 2000);
    const after = ib.calls.slice(before);
    expect(after.filter((c) => c.fn === 'cancelMktData').map((c) => c.args[0])).toHaveLength(2);
    expect(subscribedConIds(ib, before)).toEqual([2000, 2001]);
    expect(rec.trackedExpiry).toBe('20261211');
    expect(events.at(-1)).toMatchObject({ type: 'tracking', expiry: '20261211', conIds: [INDEX, FUT, 2000, 2001] });
  });

  it('rediscovers the chain every hour when the expiry is further away', async () => {
    const { ib, timers, rec } = setup('2026-12-10T09:00:00Z');
    rec.start();
    ib.emit('nextValidId', 1);
    await answerDiscovery(ib, ['20261210'], [8300], '20261210');
    expect([...timers.pending.values()].map((t) => t.ms)).toEqual([3600_000]);
  });

  it('recentres once as the quiet period starts, then leaves the subscriptions alone until the roll', async () => {
    const { ib, timers, rec, setNow } = setup('2026-12-10T13:30:00Z');
    rec.start();
    ib.emit('nextValidId', 1);
    await answerDiscovery(ib, ['20261210', '20261211'], [8300], '20261210');
    // The hourly refresh would land at 14:30 UTC, inside the window: it moves to 14:25 (15:25 Paris) instead.
    expect([...timers.pending.values()].map((t) => t.ms)).toEqual([55 * 60_000]);
    setNow('2026-12-10T14:25:00Z');
    timers.fireNext();
    await answerDiscovery(ib, ['20261210', '20261211'], [8300], '20261210');
    // Next: the roll five minutes after 16:00 Paris, nothing in between.
    expect([...timers.pending.values()].map((t) => t.ms)).toEqual([40 * 60_000]);
  });

  it('recentres around the index once it answers when the first discovery had no index value', async () => {
    const { ib, timers, rec } = setup('2026-12-10T10:00:00Z');
    rec.start();
    ib.emit('nextValidId', 1);
    // No index tick yet: strikes 8100..8500, 4 lines -> the middle of the list.
    await answerDiscovery(ib, ['20261210'], [8100, 8200, 8300, 8400, 8500], '20261210');
    expect([...timers.pending.values()].map((t) => t.ms).sort((a, b) => a - b)).toEqual([15_000, 3600_000]);
    ib.emit('tickPrice', reqIdOf(ib, INDEX), 4, 8110);
    const before = ib.calls.length;
    expect(timers.fireNext()).toBe(15_000);
    await answerDiscovery(ib, ['20261210'], [8100, 8200, 8300, 8400, 8500], '20261210', 2000);
    // Now centred on 8110: the 8100 and 8200 strikes (calls and puts).
    const strikes = ib.calls.slice(before).filter((c) => c.fn === 'reqMktData').map((c) => (c.args[1] as { conId: number }).conId);
    expect(strikes.length).toBeGreaterThan(0);
    expect(rec.subscriptions).toBe(2 + 4);
  });

  it('centres on the previous close when the market is shut and the index sends no last value', async () => {
    // Monday 00:22 UK: a fresh connection; IBKR sends the index's CLOSE (tick 9) and a -1 bid, no LAST.
    const { ib, timers, rec } = setup('2026-12-14T00:22:00Z');
    rec.start();
    ib.emit('nextValidId', 1);
    await answerDiscovery(ib, ['20261214'], [8100, 8200, 8300, 8400, 8500], '20261214');
    ib.emit('tickPrice', reqIdOf(ib, INDEX), 1, -1);
    ib.emit('tickPrice', reqIdOf(ib, INDEX), 9, 8110);
    expect(timers.fireNext()).toBe(15_000);
    await answerDiscovery(ib, ['20261214'], [8100, 8200, 8300, 8400, 8500], '20261214', 2000);
    // Centred now: no further 15-second recentring, only the hourly refresh and the 09:02 open one.
    expect([...timers.pending.values()].map((t) => t.ms)).not.toContain(15_000);
    expect(rec.subscriptions).toBe(2 + 4);
  });

  it('centreLevel prefers the last value and ignores non-positive placeholders', () => {
    expect(centreLevel({ LAST: 8120, CLOSE: 8110 })).toBe(8120);
    expect(centreLevel({ CLOSE: 8110 })).toBe(8110);
    expect(centreLevel({ DELAYED_CLOSE: 8105, BID: -1 })).toBe(8105);
    expect(centreLevel({ LAST: -1, CLOSE: 0 })).toBeUndefined();
    expect(centreLevel(undefined)).toBeUndefined();
  });

  it('recentres just after the open, when the index has its first value of the day', async () => {
    const { ib, timers, rec } = setup('2026-12-10T07:30:00Z');
    rec.start();
    ib.emit('nextValidId', 1);
    await answerDiscovery(ib, ['20261210'], [8300], '20261210');
    // 09:02 Paris = 08:02 UTC, sooner than the hourly refresh.
    expect([...timers.pending.values()].map((t) => t.ms)).toEqual([32 * 60_000]);
  });

  it('writes a self-contained checkpoint at the start of each UTC day', async () => {
    const { ib, events, rec, setNow } = setup('2026-12-10T23:59:00Z');
    rec.start();
    ib.emit('nextValidId', 1);
    await answerDiscovery(ib, ['20261211'], [8300], '20261211');
    ib.emit('tickPrice', reqIdOf(ib, INDEX), 4, 8339.66);
    events.length = 0;
    setNow('2026-12-11T00:00:01Z');
    ib.emit('tickPrice', reqIdOf(ib, 1000), 1, 20.1);
    expect(events.map((e) => e.type)).toEqual(['optionParams', 'contracts', 'tracking', 'snapshot', 'tick']);
    expect(events[3]).toMatchObject({ type: 'snapshot', conId: INDEX, fields: { LAST: 8339.66 } });
  });

  it('never sends orders and cancels its subscriptions on stop', async () => {
    const { ib, rec } = setup();
    rec.start();
    ib.emit('nextValidId', 1);
    await answerDiscovery(ib, ['20261210'], [8300], '20261210');
    rec.stop();
    expect(ib.count('cancelMktData')).toBe(4);
    expect(ib.count('disconnect')).toBe(1);
    const allowed = new Set(['connect', 'disconnect', 'reqMarketDataType', 'reqContractDetails', 'reqSecDefOptParams', 'reqMktData', 'cancelMktData', 'reqCurrentTime']);
    expect(ib.calls.every((c) => allowed.has(c.fn))).toBe(true);
  });
});
