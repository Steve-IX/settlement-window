import { describe, expect, it } from 'vitest';
import { paperDays, paperFillPnlEur } from '../../../src/euronext/paperScore.js';
import type { PaperRecord } from '../../../src/ibkr/paperExecutor.js';

const base = { date: '2026-12-14', stream: 'ibkr-aex' };
const order = (orderId: number, conId: number, limit: number, wall: number): PaperRecord => ({
  kind: 'order', wall, ...base, orderId, conId, localSymbol: `A14 P@${conId}`, right: 'P', strike: conId, limit, premiumEur: limit * 100 + 2, reason: 'model', decisionT: wall - 300, decisionWall: wall - 150, dry: false,
});

describe('paperDays', () => {
  it('pairs orders with fills and commissions, counts cancels, rejects and skips', () => {
    const recs: PaperRecord[] = [
      { kind: 'session', wall: 0, date: '2026-12-14', stream: 'session', event: 'connected' },
      order(100, 1100, 1.2, 1_000),
      { kind: 'status', wall: 1_100, ...base, orderId: 100, status: 'Filled', filled: 1, remaining: 0, avgFillPrice: 1.19 },
      { kind: 'fill', wall: 1_120, ...base, orderId: 100, execId: 'E1', price: 1.19, shares: 1, time: '' },
      { kind: 'commission', wall: 1_130, ...base, orderId: 100, execId: 'E1', commission: 2.31, currency: 'EUR' },
      order(101, 1102, 0.5, 2_000),
      { kind: 'cancel', wall: 12_000, ...base, orderId: 101, why: 'not filled within 10 s' },
      { kind: 'status', wall: 12_050, ...base, orderId: 101, status: 'Cancelled', filled: 0, remaining: 1, avgFillPrice: 0 },
      order(102, 1104, 0.7, 3_000),
      { kind: 'reject', wall: 3_050, ...base, orderId: 102, code: 201, message: 'No trading permissions' },
      { kind: 'skip', wall: 4_000, ...base, conId: 1, localSymbol: 'x', ask: 1, decisionT: 0, why: 'decision too old (4.0 s)' },
    ];
    const [d] = paperDays(recs);
    expect(d).toMatchObject({ date: '2026-12-14', stream: 'ibkr-aex', orders: 3, cancelled: 1, rejects: [{ code: 201, message: 'No trading permissions' }] });
    expect(d!.skips.get('decision too old (4.0 s)')).toBe(1);
    expect(d!.fills).toEqual([
      { orderId: 100, localSymbol: 'A14 P@1100', right: 'P', strike: 1100, reason: 'model', limit: 1.2, price: 1.19, commissionEur: 2.31, decisionToOrderMs: 150, orderToFillMs: 120 },
    ]);
    // Settled at 1098.5: the 1100 put pays 1.5 points.
    expect(paperFillPnlEur(d!.fills[0]!, 1098.5, 100, 2)).toBeCloseTo((1.5 - 1.19) * 100 - 2.31, 9);
  });
});
