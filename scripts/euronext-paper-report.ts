/**
 * Paper-trading scoreboard: per day and market, the shadow engine's buy
 * decisions against what the paper account got from them (orders, fills, fill
 * prices against the decided ask, how fast, IBKR's commissions), and both
 * settled at the official settlement value (else the engine's rebuilt one).
 *
 * Usage: tsx scripts/euronext-paper-report.ts [--paper-dir data/ibkr-paper] [--shadow-dir data/ibkr-shadow]
 * Contains IBKR prices: for this machine only, never publish the output.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { officialEdsp } from '../src/euronext/officialEdsp.js';
import { paperDays, paperFillPnlEur } from '../src/euronext/paperScore.js';
import { tradePnlEur, type EngineRecord } from '../src/euronext/windowEngine.js';
import { PAPER_MARKETS, type PaperRecord } from '../src/ibkr/paperExecutor.js';

const argv = process.argv.slice(2);
const opt = (name: string, dflt: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};
const paperDir = opt('paper-dir', join('data', 'ibkr-paper'));
const shadowDir = opt('shadow-dir', join('data', 'ibkr-shadow'));

function readJsonl<T>(path: string): T[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [JSON.parse(l) as T];
      } catch {
        return [];
      }
    });
}

const f2 = (x: number): string => (Number.isFinite(x) ? x.toFixed(2) : '-');
const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2 : NaN;
};

function main(): void {
  if (!existsSync(paperDir)) {
    console.log(`no paper records yet in ${paperDir}`);
    return;
  }
  const records: PaperRecord[] = [];
  for (const date of readdirSync(paperDir).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort())
    for (const f of readdirSync(join(paperDir, date)).filter((x) => x.endsWith('.jsonl'))) records.push(...readJsonl<PaperRecord>(join(paperDir, date, f)));
  const totals = new Map<string, { days: number; decisions: number; orders: number; fills: number; paper: number; shadow: number }>();
  for (const d of paperDays(records)) {
    const m = PAPER_MARKETS[d.stream];
    if (!m) continue;
    const shadow = readJsonl<EngineRecord>(join(shadowDir, d.date, `${d.stream}.jsonl`));
    const buys = shadow.filter((r): r is Extract<EngineRecord, { kind: 'trade' }> => r.kind === 'trade');
    const result = shadow.find((r): r is Extract<EngineRecord, { kind: 'result' }> => r.kind === 'result');
    const official = officialEdsp(d.stream === 'ibkr-aex' ? 'EOE' : 'CAC40', d.date);
    const edsp = official ?? result?.edsp;
    const paperPnl = d.fills.map((x) => (edsp === undefined ? NaN : paperFillPnlEur(x, edsp, m.multiplier, m.feePerLotEur)));
    const shadowPnl = buys.map((t) => (edsp === undefined ? NaN : tradePnlEur(t, edsp, m.multiplier, m.feePerLotEur)));
    const sum = (xs: number[]) => xs.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
    console.log(`\n${d.date} ${d.stream}: settlement ${f2(edsp ?? NaN)} (${official !== undefined ? 'official' : edsp !== undefined ? 'rebuilt' : 'pending'})`);
    console.log(`  shadow decisions ${buys.length} (EUR ${f2(sum(shadowPnl))}); paper orders ${d.orders}${d.dryOrders ? ` (+${d.dryOrders} dry)` : ''}, filled ${d.fills.length}, cancelled unfilled ${d.cancelled}, rejected ${d.rejects.length}`);
    for (const [k, x] of d.fills.entries())
      console.log(
        `    ${x.localSymbol} ${x.reason}: limit ${f2(x.limit)} filled ${f2(x.price)} (${x.price <= x.limit ? 'at or better' : 'WORSE'}), ` +
          `decision->order ${x.decisionToOrderMs} ms, order->fill ${x.orderToFillMs ?? '-'} ms, commission ${x.commissionEur !== undefined ? `EUR ${f2(x.commissionEur)}` : x.commissionOther ? `${f2(x.commissionOther.amount)} ${x.commissionOther.currency} (estimate EUR ${m.feePerLotEur} used)` : `- (estimate EUR ${m.feePerLotEur} used)`} -> P&L EUR ${f2(paperPnl[k]!)}`,
      );
    for (const r of d.rejects) console.log(`    rejected ${r.code}: ${r.message}`);
    if (d.skips.size) console.log(`  skipped: ${[...d.skips].map(([why, n]) => `${n} ${why}`).join('; ')}`);
    if (d.fills.length) console.log(`  paper P&L EUR ${f2(sum(paperPnl))}; median order->fill ${f2(median(d.fills.flatMap((x) => (x.orderToFillMs === undefined ? [] : [x.orderToFillMs]))))} ms`);
    const t = totals.get(d.stream) ?? { days: 0, decisions: 0, orders: 0, fills: 0, paper: 0, shadow: 0 };
    t.days++;
    t.decisions += buys.length;
    t.orders += d.orders;
    t.fills += d.fills.length;
    t.paper += sum(paperPnl);
    t.shadow += sum(shadowPnl);
    totals.set(d.stream, t);
  }
  console.log('');
  for (const [s, t] of totals)
    console.log(`${s}: ${t.days} days, ${t.decisions} shadow decisions (EUR ${f2(t.shadow)}), ${t.orders} paper orders, ${t.fills} fills (${t.orders ? f2((t.fills / t.orders) * 100) : '-'}%), paper P&L EUR ${f2(t.paper)}`);
}

main();
