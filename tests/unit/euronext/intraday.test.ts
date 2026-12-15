import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { checkEdsp, parseIntradayCsv, slotOf, type IntradayDay } from '../../../src/euronext/intraday.js';

// A synthetic day in the exact layout of Euronext's public CAC 40 intraday download (15:37:45-16:00:15).
// The values are a seeded random walk, not market data; the rows copy a real download's quirks:
// two prints a second late, and no index print at 15:50:45. On the real 2026-12-10 file the same
// check reproduced the official EDSP (8339.66) to the cent.
const text = readFileSync(new URL('../../fixtures/euronext/cac40-synthetic-window.csv', import.meta.url), 'utf8');

describe('Euronext CAC 40 intraday download', () => {
  it('parses Paris times into UTC instants', () => {
    const day = parseIntradayCsv(text);
    expect(day.date).toBe('2026-12-07');
    const first = day.rows[0]!;
    expect(first).toMatchObject({ time: '15:37:45', type: 'Real-time index', price: 7964.32 });
    expect(new Date(first.utc).toISOString()).toBe('2026-12-07T14:37:45.000Z'); // winter: Paris = UTC+1
    expect(() => parseIntradayCsv('nonsense')).toThrow(/not a Euronext/);
  });

  it('puts prints that arrive a second or two late back on their 15-second slot', () => {
    expect(slotOf('15:43:45')).toBe('15:43:45');
    expect(slotOf('15:43:46')).toBe('15:43:45');
    expect(slotOf('15:59:47')).toBe('15:59:45');
    expect(slotOf('16:00:01')).toBe('16:00:00');
    expect(slotOf('15:43:50')).toBeUndefined();
    expect(slotOf('15:39:45')).toBeUndefined();
  });

  it('confirms the 81-value rule against the running mean Euronext publishes', () => {
    const c = checkEdsp(parseIntradayCsv(text));
    expect(c).toMatchObject({ date: '2026-12-07', official: 7961.34, samples: 81, matched: 79, compared: 79, filled: ['15:50:45'], verdict: 'confirmed' });
    expect(c.rule!).toBeCloseTo(7961.3412, 3);
    expect(c.latePrints).toEqual(['15:43:46 (index)', '15:43:46 (running mean)', '15:47:01 (index)', '15:47:01 (running mean)']);
  });

  it('flags a day the rule does not reproduce, and one with too little data', () => {
    const day = parseIntradayCsv(text);
    // Shift one published value by a whole point: the backed-out sample no longer matches it.
    const tampered: IntradayDay = { ...day, rows: day.rows.map((r) => (r.time === '15:45:00' && r.type === 'Real-time index' ? { ...r, price: r.price + 1 } : r)) };
    expect(checkEdsp(tampered).verdict).toBe('mismatch');
    const short: IntradayDay = { ...day, rows: day.rows.filter((r) => r.time < '15:50:00') };
    expect(checkEdsp(short).verdict).toBe('incomplete');
  });
});

describe('checkAexEdsp', () => {
  it('averages the 31 one-minute values 15:30:00-16:00:00 and reads the liquidation value if present', async () => {
    const { checkAexEdsp, parseIntradayCsv } = await import('../../../src/euronext/intraday.js');
    const lines = ['"Trade id";Time;Price;"Nb of shares";"Trade Type"'];
    for (let m = 25; m <= 65; m++) {
      for (const sec of ['00', '15', '30', '45']) {
        const hh = m >= 60 ? '16' : '15';
        // The minute marks carry 1000 + minute; prints in between are noise the rule must ignore.
        const price = sec === '00' ? 1000 + m : 5000;
        lines.push(`;"11/12/2026 ${hh}:${String(m % 60).padStart(2, '0')}:${sec}";${price};;"Real-time index"`);
      }
    }
    lines.push(';"11/12/2026 16:00:00";1045.12;;"Options liquidation index"');
    const check = checkAexEdsp(parseIntradayCsv(lines.join('\n')));
    expect(check.minutesFound).toBe(31);
    expect(check.rule).toBeCloseTo(1045, 9); // mean of 1030..1060
    expect(check.liquidation).toBe(1045.12);
  });
});
