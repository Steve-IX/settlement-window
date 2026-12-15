/**
 * Scoreboard of the live shadow engine (no orders were ever sent): every day's
 * buy-only trades from data/ibkr-shadow/<date>/<stream>.jsonl, settled at the
 * official settlement where the collector has it (src/euronext/officialEdsp.ts),
 * else at the EDSP the engine rebuilt from the index it saw.
 *
 * Usage: tsx scripts/euronext-shadow-report.ts [--dir data/ibkr-shadow]
 * Contains IBKR prices: for this machine only, never publish the output.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { officialEdsp } from '../src/euronext/officialEdsp.js';
import { tradePnlEur, type EngineRecord } from '../src/euronext/windowEngine.js';

const argv = process.argv.slice(2);
const i = argv.indexOf('--dir');
const dir = i >= 0 && argv[i + 1] ? argv[i + 1]! : join('data', 'ibkr-shadow');
const FEE: Record<string, number> = { 'ibkr-cac40': 1.23, 'ibkr-aex': 2 };


const f2 = (x: number): string => (Number.isFinite(x) ? x.toFixed(2) : '-');

function main(): void {
  if (!existsSync(dir)) {
    console.log(`no shadow records yet in ${dir}`);
    return;
  }
  const totals = new Map<string, { days: number; trades: number; wins: number; pnl: number; premium: number; spreads: number; spreadPnl: number; spreadRisk: number }>();
  console.log('date        market             EDSP (source)        trades  premium EUR  P&L EUR  detail');
  for (const date of readdirSync(dir).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()) {
    for (const f of readdirSync(join(dir, date)).filter((x) => x.endsWith('.jsonl')).sort()) {
      const stream = f.replace(/\.jsonl$/, '');
      // <market>-strong is the same market's strong (near-certainty) profile.
      const market = stream.replace(/-strong$/, '');
      const recs = readFileSync(join(dir, date, f), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as EngineRecord);
      const trades = recs.filter((r): r is Extract<EngineRecord, { kind: 'trade' }> => r.kind === 'trade');
      const result = recs.find((r): r is Extract<EngineRecord, { kind: 'result' }> => r.kind === 'result');
      const off = officialEdsp(market === 'ibkr-aex' ? 'EOE' : 'CAC40', date);
      const edsp = off ?? result?.edsp;
      const mult = result?.multiplier ?? (market === 'ibkr-aex' ? 100 : 10);
      const fee = FEE[market] ?? 1.5;
      const pnls = trades.map((t) => (edsp === undefined ? NaN : tradePnlEur(t, edsp, mult, fee)));
      const pnl = pnls.reduce((a, b) => a + b, 0);
      const premium = trades.reduce((a, t) => a + t.ask * mult + fee, 0);
      // Hypothetical credit spreads, settled at the same EDSP (never allowed in the cash account).
      const spreads = recs.filter((r): r is Extract<EngineRecord, { kind: 'sellSpread' }> => r.kind === 'sellSpread');
      const pay = (right: 'C' | 'P', k: number) => (edsp === undefined ? NaN : right === 'C' ? Math.max(edsp - k, 0) : Math.max(k - edsp, 0));
      const spreadPnl = spreads.map((sp) => (sp.credit - (pay(sp.right, sp.short.strike) - pay(sp.right, sp.long.strike))) * mult - 2 * fee);
      const tot = totals.get(stream) ?? { days: 0, trades: 0, wins: 0, pnl: 0, premium: 0, spreads: 0, spreadPnl: 0, spreadRisk: 0 };
      tot.spreads += spreads.length;
      tot.spreadPnl += spreadPnl.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
      tot.spreadRisk += spreads.reduce((a, sp) => a + sp.maxLossEur, 0);
      tot.days++;
      tot.trades += trades.length;
      tot.wins += pnls.filter((x) => x > 0).length;
      tot.pnl += Number.isFinite(pnl) ? pnl : 0;
      tot.premium += premium;
      totals.set(stream, tot);
      const src = off !== undefined ? 'official' : result?.edsp !== undefined ? 'rebuilt' : 'pending';
      const detail = trades.map((t, k) => `${t.right}${t.strike}@${f2(t.ask)}${Number.isFinite(pnls[k]!) ? ` ${pnls[k]! >= 0 ? '+' : ''}${f2(pnls[k]!)}` : ''}`).join(', ');
      console.log(`${date}  ${stream.padEnd(17)}  ${f2(edsp ?? NaN).padStart(9)} (${src.padEnd(8)})  ${String(trades.length).padStart(6)}  ${f2(premium).padStart(11)}  ${f2(pnl).padStart(7)}  ${detail}`);
      if (spreads.length)
        console.log(`            hypothetical sell spreads: ${spreads.map((sp, k) => `${sp.short.localSymbol}/${sp.long.localSymbol} credit ${f2(sp.credit)} ${spreadPnl[k]! >= 0 ? '+' : ''}${f2(spreadPnl[k]!)}`).join(', ')}`);
    }
  }
  console.log('');
  for (const [stream, t] of totals) {
    console.log(`${stream}: ${t.days} days, ${t.trades} trades, ${t.wins} winners, premium EUR ${f2(t.premium)}, P&L EUR ${f2(t.pnl)} (${t.premium > 0 ? f2((t.pnl / t.premium) * 100) : '-'}% of premium)`);
    if (t.spreads) console.log(`  hypothetical sell spreads (not allowed in a cash account): ${t.spreads}, P&L EUR ${f2(t.spreadPnl)}, capped risk taken EUR ${f2(t.spreadRisk)}`);
  }
}

main();
