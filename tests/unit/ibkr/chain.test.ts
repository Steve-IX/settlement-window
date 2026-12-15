import { describe, expect, it } from 'vitest';
import { expiryMs, frontFuture, isoDate, nextExpiry, selectOptions, toSpec, trackedFutures } from '../../../src/ibkr/chain.js';
import type { IbContractSpec, IbOptionClass } from '../../../src/ibkr/types.js';

const opt = (conId: number, strike: number, right: 'C' | 'P', expiry = '20261211'): IbContractSpec => ({
  conId,
  secType: 'OPT',
  symbol: 'CAC40',
  localSymbol: `X${conId}`,
  tradingClass: 'PXD',
  exchange: 'MONEP',
  currency: 'EUR',
  multiplier: 10,
  expiry,
  strike,
  right,
  minTick: 0.1,
});

describe('CAC 40 chain selection', () => {
  it('converts dates and puts the expiry at 16:00 Paris', () => {
    expect(isoDate('20261211')).toBe('2026-12-11');
    expect(new Date(expiryMs('20261211')).toISOString()).toBe('2026-12-11T15:00:00.000Z');
    expect(new Date(expiryMs('20260615')).toISOString()).toBe('2026-06-15T14:00:00.000Z');
    expect(() => isoDate('2026-12-11')).toThrow();
  });

  it('picks the earliest expiry not yet passed on the exchange', () => {
    const classes: IbOptionClass[] = [
      { exchange: 'MONEP', underlyingConId: 1, tradingClass: 'PXA', multiplier: '10', expirations: ['20261218', '20270115'], strikes: [] },
      { exchange: 'MONEP', underlyingConId: 1, tradingClass: 'PXD', multiplier: '10', expirations: ['20261210', '20261211'], strikes: [] },
      { exchange: 'OTHER', underlyingConId: 1, tradingClass: 'ZZZ', multiplier: '10', expirations: ['20261209'], strikes: [] },
    ];
    expect(nextExpiry(classes, Date.parse('2026-12-10T14:59:59Z'))).toBe('20261210');
    expect(nextExpiry(classes, Date.parse('2026-12-10T15:00:00Z'))).toBe('20261211');
    expect(nextExpiry(classes, Date.parse('2026-12-20T12:00:00Z'))).toBe('20270115');
    expect(nextExpiry(classes, Date.parse('2027-02-01T12:00:00Z'))).toBeNull();
  });

  it('maps contract details, including CALL/PUT spellings and string multipliers', () => {
    const s = toSpec({
      contract: { conId: 5, secType: 'OPT', symbol: 'CAC40', localSymbol: 'PXD 8300C', tradingClass: 'PXD', exchange: 'MONEP', currency: 'EUR', multiplier: '10', lastTradeDateOrContractMonth: '20261211', strike: 8300, right: 'CALL' },
      minTick: 0.1,
      lastTradeTime: '16:00:00',
      timeZoneId: 'MET',
    });
    expect(s).toMatchObject({ conId: 5, secType: 'OPT', multiplier: 10, expiry: '20261211', strike: 8300, right: 'C', minTick: 0.1, lastTradeTime: '16:00:00' });
    const idx = toSpec({ contract: { conId: 946200, secType: 'IND', symbol: 'CAC40', exchange: 'MONEP', currency: 'EUR' } });
    expect(idx).toMatchObject({ conId: 946200, secType: 'IND', multiplier: 1 });
    expect(idx?.expiry).toBeUndefined();
    expect(toSpec({ contract: { conId: 1, secType: 'STK' } })).toBeNull();
    expect(toSpec({ contract: { secType: 'OPT' } })).toBeNull();
  });

  it('keeps the whole expiry when it fits, else the strikes nearest the index', () => {
    const specs = [opt(1, 8200, 'P'), opt(2, 8200, 'C'), opt(3, 8300, 'C'), opt(4, 8300, 'P'), opt(5, 8400, 'C'), opt(6, 8400, 'P'), opt(7, 8300, 'C', '20261218')];
    expect(selectOptions(specs, '20261211', 90).map((s) => s.conId)).toEqual([2, 1, 3, 4, 5, 6]);
    expect(selectOptions(specs, '20261211', 4, 8380).map((s) => `${s.strike}${s.right}`)).toEqual(['8300C', '8300P', '8400C', '8400P']);
    expect(selectOptions(specs, '20261211', 3, 8210).map((s) => `${s.strike}${s.right}`)).toEqual(['8200C', '8200P']);
    expect(selectOptions(specs, '20261219', 90)).toEqual([]);
  });

  it('keeps both classes when a daily and a weekly expire the same day (Fridays)', () => {
    const cls = (s: IbContractSpec, tradingClass: string): IbContractSpec => ({ ...s, tradingClass });
    const specs = [
      cls(opt(11, 8200, 'C'), '2PX'), cls(opt(12, 8200, 'P'), '2PX'),
      cls(opt(13, 8300, 'C'), '2PX'), cls(opt(14, 8300, 'P'), '2PX'),
      cls(opt(21, 8300, 'C'), 'P10'), cls(opt(22, 8300, 'P'), 'P10'),
      cls(opt(23, 8310, 'C'), 'P10'), cls(opt(24, 8310, 'P'), 'P10'),
    ];
    expect(selectOptions(specs, '20261211', 6, 8305).map((s) => `${s.tradingClass} ${s.strike}${s.right}`)).toEqual([
      '2PX 8300C', 'P10 8300C', '2PX 8300P', 'P10 8300P', 'P10 8310C', 'P10 8310P',
    ]);
  });

  it('chooses the front future that has not expired', () => {
    const fut = (conId: number, expiry: string): IbContractSpec => ({ ...opt(conId, 0, 'C', expiry), secType: 'FUT' });
    const specs = [fut(10, '20270115'), fut(11, '20261218'), fut(12, '20261120')];
    expect(frontFuture(specs, Date.parse('2026-12-10T12:00:00Z'))?.conId).toBe(11);
    expect(frontFuture(specs, Date.parse('2026-12-18T15:00:01Z'))?.conId).toBe(10);
    expect(frontFuture([], Date.parse('2026-12-10T12:00:00Z'))).toBeNull();
  });

  it('records the next future as well on the day the front one expires (Paris date)', () => {
    const fut = (conId: number, expiry: string): IbContractSpec => ({ ...opt(conId, 0, 'C', expiry), secType: 'FUT' });
    const specs = [fut(10, '20270115'), fut(11, '20261218'), fut(12, '20261120'), fut(13, '20270219')];
    const ids = (iso: string) => trackedFutures(specs, Date.parse(iso)).map((s) => s.conId);
    expect(ids('2026-12-17T14:00:00Z')).toEqual([11]);
    // 00:30 Paris on the 18th is already the front's expiry day.
    expect(ids('2026-12-17T23:30:00Z')).toEqual([11, 10]);
    expect(ids('2026-12-18T14:59:59Z')).toEqual([11, 10]);
    // After 16:00 Paris the January future is the front, and it does not expire today.
    expect(ids('2026-12-18T15:00:01Z')).toEqual([10]);
    expect(trackedFutures([fut(11, '20261218')], Date.parse('2026-12-18T09:00:00Z')).map((s) => s.conId)).toEqual([11]);
    expect(trackedFutures([], Date.parse('2026-12-18T09:00:00Z'))).toEqual([]);
  });
});
