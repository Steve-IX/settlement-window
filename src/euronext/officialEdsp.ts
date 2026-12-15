import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The official settlement value of a day, as the daily collector
 * (scripts/euronext-collect.ts) stored it, or undefined when it has none yet.
 *   CAC 40: Euronext's published EDSP (data/euronext/edsp-checks.json).
 *   AEX: Euronext's "Options liquidation index" at 16:00 from the AEX download
 *        (data/euronext/aex-edsp-checks.json; 2026-12-11: 1092.79, equal to the
 *        EDSP rebuilt from the IBKR feed), else our 31-value rule when Euronext's
 *        minute prints are complete.
 */
export function officialEdsp(symbol: string, date: string, dir = join('data', 'euronext')): number | undefined {
  if (symbol === 'EOE' || symbol === 'AEX') {
    const all = read<{ liquidation?: number; liquidationTime?: string; rule?: number; minutesFound?: number }>(join(dir, 'aex-edsp-checks.json'));
    const d = all[date];
    if (!d) return undefined;
    if (d.liquidation !== undefined && d.liquidationTime === '16:00:00') return d.liquidation;
    return d.minutesFound === 31 && d.rule !== undefined ? Math.round(d.rule * 100) / 100 : undefined;
  }
  const d = read<{ official?: number }>(join(dir, 'edsp-checks.json'))[date];
  return d?.official;
}

function read<T>(path: string): Record<string, T> {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, T>) : {};
}
