import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { officialEdsp } from '../../../src/euronext/officialEdsp.js';

describe('officialEdsp', () => {
  const dir = mkdtempSync(join(tmpdir(), 'edsp-'));
  writeFileSync(join(dir, 'edsp-checks.json'), JSON.stringify({ '2026-12-11': { official: 8167.29, rule: 8167.290000000003 } }));
  writeFileSync(
    join(dir, 'aex-edsp-checks.json'),
    JSON.stringify({
      // A day with a minute print missing but Euronext's liquidation value present.
      '2026-12-11': { minutesFound: 30, liquidation: 1092.79, liquidationTime: '16:00:00' },
      // No liquidation value: our rule counts only with all 31 minutes.
      '2026-12-14': { minutesFound: 31, rule: 1100.12345 },
      '2026-12-15': { minutesFound: 30, rule: 1101 },
    }),
  );

  it("takes Euronext's published CAC 40 EDSP", () => {
    expect(officialEdsp('CAC40', '2026-12-11', dir)).toBe(8167.29);
    expect(officialEdsp('CAC40', '2026-12-12', dir)).toBeUndefined();
  });

  it("takes the AEX options liquidation index, else a complete 31-value rule", () => {
    expect(officialEdsp('EOE', '2026-12-11', dir)).toBe(1092.79);
    expect(officialEdsp('EOE', '2026-12-14', dir)).toBe(1100.12);
    expect(officialEdsp('EOE', '2026-12-15', dir)).toBeUndefined();
  });

  it('is undefined without the collector files', () => {
    expect(officialEdsp('EOE', '2026-12-11', join(dir, 'missing'))).toBeUndefined();
  });
});
