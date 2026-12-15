import { describe, expect, it } from 'vitest';
import { compareShadow } from '../../../src/euronext/shadowCompare.js';
import type { EngineRecord } from '../../../src/euronext/windowEngine.js';

const buy = (t: number, localSymbol: string, ask: number): EngineRecord =>
  ({ kind: 'trade', date: '2026-12-14', t, conId: 1, localSymbol, right: 'C', strike: 1100, ask, askSize: 5, bid: ask - 0.1, fair: ask + 0.5, probItm: 0.5, edgePts: 0.4, knownFraction: 0.5, spot: 1100, mean: 1100, sd: 1, reason: 'model' }) as EngineRecord;
const result = (edsp: number): EngineRecord =>
  ({ kind: 'result', t: 9e9, date: '2026-12-14', symbol: 'EOE', edsp, ticksMissing: 0, samples: 10, trades: [], pnlEur: 0, multiplier: 100 }) as EngineRecord;

describe('compareShadow', () => {
  it('pairs the same decision at the nearest step and reports the rest on each side', () => {
    const live = [buy(1_000, 'C1100', 2.3), buy(50_000, 'P1095', 0.4), buy(400_000, 'C1105', 1.1), result(1101.2)];
    const replay = [buy(1_000, 'C1100', 2.3), buy(55_000, 'P1095', 0.45), buy(90_000, 'C1110', 0.2), result(1101.2)];
    const c = compareShadow(live, replay);
    expect(c.matched.map((m) => [m.key, m.liveT, m.replayT, m.livePrice, m.replayPrice])).toEqual([
      ['buy C1100', 1_000, 1_000, 2.3, 2.3],
      ['buy P1095', 50_000, 55_000, 0.4, 0.45],
    ]);
    expect(c.liveOnly.map((d) => d.key)).toEqual(['buy C1105']);
    expect(c.replayOnly.map((d) => d.key)).toEqual(['buy C1110']);
    expect(c.edsp).toEqual({ live: 1101.2, replay: 1101.2 });
  });

  it('does not pair the same option decided far apart (e.g. again after a restart)', () => {
    const c = compareShadow([buy(0, 'C1100', 2), buy(600_000, 'C1100', 2)], [buy(0, 'C1100', 2)]);
    expect(c.matched).toHaveLength(1);
    expect(c.liveOnly.map((d) => d.t)).toEqual([600_000]);
  });
});
