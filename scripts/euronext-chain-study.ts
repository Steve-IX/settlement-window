/**
 * Expiry-day study on whole option chains from IBKR history, beyond the lines
 * the recorder streams. Inputs (scripts/ibkr-history.ts):
 *   options/<SYM>-<date>.jsonl   every option that expired that day, 5-second BID_ASK bars 15:05-16:05 Paris
 *   <SYM>-5s-windows.jsonl       the index at 5 s over the same hour (rebuilds the EDSP exactly for the CAC 40)
 *   <SYM>-1m.jsonl               the index at 1 minute for the session before it (volatility, session blend)
 *   <SYM>-fut-5s.jsonl           the front future's 5-second midpoints 14:05-16:05 (future-implied spot, as live)
 *
 * The bars become recorder events (index LAST ticks; each option's average bid
 * and ask delivered at the END of its 5-second bar, so nothing is seen early;
 * no bar, or no two-sided average, means no quote) and run through the same
 * WindowEngine as the live shadow, with the market's own defaults. Reported per day:
 *   - the engine's buy-only trades and P&L, and buy-only arbitrage;
 *   - every first buy and first sell signal per option, no limits (sells are
 *     not allowed in a cash account: for the margin decision only);
 *   - the at-the-money straddle at fixed times: sold at the bids, bought at the
 *     asks, against our fair value and the settlement.
 * Prices: by default the worst of each bar (buy at its highest ask, sell at its
 * lowest bid), since an average of a moving quote can sit below every ask that
 * was really on offer; --prices avg uses the averages. Sizes unknown (1 lot).
 *
 * Usage: tsx scripts/euronext-chain-study.ts [--symbol CAC40|EOE] [--date YYYY-MM-DD] [--prices worst|avg] [--detail] [--no-future] [--no-parity] [--profile strong]
 * IBKR market data: for this machine only, never publish the output.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AEX_SETTLEMENT, CAC40_DAILY_SETTLEMENT, settlementTicks } from '../src/deribit/model/settlementPricing.js';
import { parisFields, parisTime } from '../src/euronext/calendar.js';
import { officialEdsp } from '../src/euronext/officialEdsp.js';
import { AEX_ENGINE_DEFAULTS, AEX_STRONG_DEFAULTS, CAC40_ENGINE_DEFAULTS, CAC40_STRONG_DEFAULTS, WindowEngine, tradePnlEur, type EngineRecord, type EngineSample, type WindowEngineConfig } from '../src/euronext/windowEngine.js';
import type { IbContractSpec, IbkrEvent } from '../src/ibkr/types.js';

const argv = process.argv.slice(2);
const opt = (name: string, dflt: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};
const symbol = opt('symbol', 'CAC40');
const onlyDate = opt('date', '');
const worst = opt('prices', 'worst') !== 'avg';
const detail = argv.includes('--detail');
const dir = join('data', 'ibkr-history');
const INDEX_CONID = symbol === 'EOE' ? 1039246 : 946200;
// --profile strong: the near-certainty profile real money may act on (<stream>-strong in the live shadow).
const strong = opt('profile', '') === 'strong';
const cfg: WindowEngineConfig = {
  ...(symbol === 'EOE' ? (strong ? AEX_STRONG_DEFAULTS : AEX_ENGINE_DEFAULTS) : strong ? CAC40_STRONG_DEFAULTS : CAC40_ENGINE_DEFAULTS),
  rule: symbol === 'EOE' ? AEX_SETTLEMENT : CAC40_DAILY_SETTLEMENT,
  ...(argv.includes('--no-future') ? { futureSpot: false } : {}),
  ...(argv.includes('--no-parity') ? { parityFilter: undefined } : {}),
};
const FUT_TICK = symbol === 'EOE' ? 0.05 : 0.5;
const f2 = (x: number): string => (Number.isFinite(x) ? x.toFixed(2) : '-');
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

type Bar = [number, number, number, number, number];
interface OptionDay {
  conId: number;
  localSymbol: string;
  tradingClass: string;
  right: 'C' | 'P';
  strike: number;
  multiplier: number;
  bars: Bar[];
}

function readDays(file: string): Map<string, Bar[]> {
  const out = new Map<string, Bar[]>();
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const d = JSON.parse(line) as { date: string; bars: Bar[] };
    if (!out.has(d.date)) out.set(d.date, d.bars);
  }
  return out;
}


interface FutureDay {
  conId: number;
  localSymbol: string;
  expiry: string;
  bars: Bar[];
}
function readFutures(): Map<string, FutureDay> {
  const out = new Map<string, FutureDay>();
  const file = join(dir, `${symbol}-fut-5s.jsonl`);
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const d = JSON.parse(line) as FutureDay & { date: string };
    if (!out.has(d.date)) out.set(d.date, d);
  }
  return out;
}

interface DayResult {
  date: string;
  edsp: number;
  options: number;
  quoted: number;
  engine: number[];
  arbitrage: number;
  buys: number[];
  sells: number[];
  straddles: Array<{ label: string; sell: number; buy: number; richPts: number }>;
  futureEvals: number;
  /** Hypothetical credit spreads (engine shadowSells): P&L and capped risk, EUR. */
  spreads: Array<{ pnl: number; risk: number }>;
}

function studyDay(date: string, options: OptionDay[], idx5s: Bar[], idx1m: Bar[], fut: FutureDay | undefined): DayResult | undefined {
  const yyyymmdd = date.replace(/-/g, '');
  const expiry = parisTime(date, 16, 0);
  const specs: IbContractSpec[] = [
    { conId: INDEX_CONID, secType: 'IND', symbol, localSymbol: symbol, tradingClass: '', exchange: '', currency: 'EUR', multiplier: 1, minTick: 0.01 },
    ...options.map(
      (o): IbContractSpec => ({
        conId: o.conId,
        secType: 'OPT',
        symbol,
        localSymbol: o.localSymbol,
        tradingClass: o.tradingClass,
        exchange: '',
        currency: 'EUR',
        multiplier: o.multiplier,
        expiry: yyyymmdd,
        strike: o.strike,
        right: o.right,
        minTick: 0.01,
      }),
    ),
  ];
  if (fut) specs.push({ ...specs[0]!, conId: fut.conId, secType: 'FUT', localSymbol: fut.localSymbol, multiplier: 1, expiry: fut.expiry, minTick: FUT_TICK });
  const events: IbkrEvent[] = [];
  const first5s = idx5s[0]![0] * 1000;
  const start = parisTime(date, 9, 0);
  events.push({ type: 'contracts', recv: start, specs });
  events.push({ type: 'tracking', recv: start, expiry: yyyymmdd, conIds: specs.map((s) => s.conId) });
  for (const b of idx1m) {
    const t = b[0] * 1000;
    if (t >= start && t < first5s && parisFields(t).date === date) events.push({ type: 'tick', recv: t, conId: INDEX_CONID, f: 'LAST', v: b[1] });
  }
  for (const b of idx5s) events.push({ type: 'tick', recv: b[0] * 1000, conId: INDEX_CONID, f: 'LAST', v: b[1] });
  // The future's midpoint at the end of each 5-second bar, as a one-tick-wide quote.
  for (const b of fut?.bars ?? []) {
    events.push({ type: 'tick', recv: b[0] * 1000 + 5_000, conId: fut!.conId, f: 'BID', v: b[4] - FUT_TICK / 2 });
    events.push({ type: 'tick', recv: b[0] * 1000 + 5_000, conId: fut!.conId, f: 'ASK', v: b[4] + FUT_TICK / 2 });
  }
  let quoted = 0;
  for (const o of options) {
    if (o.bars.length) quoted++;
    let prevEnd = -1;
    for (const b of o.bars) {
      const t0 = b[0] * 1000;
      const end = t0 + 5_000;
      if (prevEnd > 0 && t0 > prevEnd) {
        // No bar for a while: no quote.
        events.push({ type: 'tick', recv: prevEnd, conId: o.conId, f: 'BID', v: -1 });
        events.push({ type: 'tick', recv: prevEnd, conId: o.conId, f: 'ASK', v: -1 });
      }
      // BID_ASK bar: open = average bid, high = highest ask, low = lowest bid, close = average ask.
      const bid = worst ? b[3] : b[1];
      const ask = worst ? b[2] : b[4];
      const ok = b[1] > 0 && b[4] > b[1] && bid > 0 && ask > bid;
      events.push({ type: 'tick', recv: end, conId: o.conId, f: 'BID', v: ok ? bid : -1 });
      events.push({ type: 'tick', recv: end, conId: o.conId, f: 'ASK', v: ok ? ask : -1 });
      if (ok) {
        events.push({ type: 'tick', recv: end, conId: o.conId, f: 'BID_SIZE', v: 1 });
        events.push({ type: 'tick', recv: end, conId: o.conId, f: 'ASK_SIZE', v: 1 });
      }
      prevEnd = end;
    }
    if (prevEnd > 0) {
      events.push({ type: 'tick', recv: prevEnd, conId: o.conId, f: 'BID', v: -1 });
      events.push({ type: 'tick', recv: prevEnd, conId: o.conId, f: 'ASK', v: -1 });
    }
  }
  events.sort((a, b) => a.recv - b.recv);

  const records: EngineRecord[] = [];
  const samples: EngineSample[] = [];
  const engine = new WindowEngine(symbol, cfg, (r) => records.push(r), (s) => samples.push(s));
  for (const ev of events) engine.onEvent(ev);
  engine.advance(expiry + 60_000);

  // The EDSP: official where collected, else rebuilt from the 5-second index (exact for the CAC 40).
  const byT = new Map(idx5s.map((b) => [b[0] * 1000, b[1]]));
  const vals = settlementTicks(expiry, cfg.rule.windowSec, cfg.rule.tickSec, cfg.rule.align).map((t) => byT.get(t));
  const rebuilt = vals.every((v) => v !== undefined) ? Math.round((sum(vals as number[]) / vals.length) * 100) / 100 : undefined;
  const edsp = officialEdsp(symbol, date) ?? rebuilt;
  if (edsp === undefined) return undefined;
  const mult = options[0]?.multiplier || (symbol === 'EOE' ? 100 : 10);
  const fee = cfg.feePerLotEur;
  const feePts = fee / mult;
  const pay = (right: string, k: number) => (right === 'C' ? Math.max(edsp - k, 0) : Math.max(k - edsp, 0));

  const trades = records.filter((r): r is Extract<EngineRecord, { kind: 'trade' }> => r.kind === 'trade');
  if (detail) {
    const hm = (t: number) => {
      const f = parisFields(t);
      return `${String(f.hour).padStart(2, '0')}:${String(f.minute).padStart(2, '0')}:${String(f.second).padStart(2, '0')}`;
    };
    for (const tr of trades)
      console.log(`  trade ${hm(tr.t)} ${tr.localSymbol} ask ${f2(tr.ask)} bid ${f2(tr.bid)} fair ${f2(tr.fair)} spot ${f2(tr.spot)} fixed ${(tr.knownFraction * 100).toFixed(0)}%, quote unchanged ${tr.quoteAgeSec.toFixed(0)} s while the index moved ${f2(tr.indexMoveSinceQuote)}${tr.winProb !== undefined ? `, win ${(tr.winProb * 100).toFixed(1)}% stressed` : ''}${tr.value !== undefined ? `, leg value ${f2(tr.value)}` : ''} -> EUR ${f2(tradePnlEur(tr, edsp, mult, fee))}`);
    for (const a of records.filter((r) => r.kind === 'arbitrage')) console.log(`  arbitrage ${JSON.stringify(a).slice(0, 300)}`);
  }
  const firstBuy = new Map<number, EngineSample>();
  const firstSell = new Map<number, EngineSample>();
  for (const x of samples) {
    const eb = x.fair - x.q.ask - feePts;
    if (!firstBuy.has(x.conId) && eb > cfg.edgeMinPts && eb > cfg.edgeMinFrac * x.q.ask) firstBuy.set(x.conId, x);
    const es = x.q.bid - x.fair - feePts;
    if (!firstSell.has(x.conId) && es > cfg.edgeMinPts && es > cfg.edgeMinFrac * x.q.bid) firstSell.set(x.conId, x);
  }

  // At-the-money straddle at fixed Paris times.
  const straddles: DayResult['straddles'] = [];
  const winStartMin = 16 * 60 - cfg.rule.windowSec / 60;
  const marks = [-20, -10, -5, 0, 5, 10].map((m) => winStartMin + m).filter((m) => m < 16 * 60);
  for (const m of marks) {
    const t = parisTime(date, Math.floor(m / 60), m % 60);
    const at = samples.filter((x) => x.t === t);
    if (!at.length) continue;
    const spot = at[0]!.spot;
    const strikes = [...new Set(at.map((x) => x.strike))].sort((a, b) => Math.abs(a - spot) - Math.abs(b - spot));
    for (const k of strikes.slice(0, 3)) {
      const c = at.find((x) => x.strike === k && x.right === 'C');
      const p = at.find((x) => x.strike === k && x.right === 'P');
      if (!c || !p) continue;
      const payoff = pay('C', k) + pay('P', k);
      straddles.push({
        label: `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`,
        sell: (c.q.bid + p.q.bid - payoff) * mult - 2 * fee,
        buy: (payoff - c.q.ask - p.q.ask) * mult - 2 * fee,
        richPts: (c.q.bid + c.q.ask + p.q.bid + p.q.ask) / 2 - c.fair - p.fair,
      });
      break;
    }
  }
  return {
    date,
    edsp,
    options: options.length,
    quoted,
    engine: trades.map((tr) => tradePnlEur(tr, edsp, mult, fee)),
    arbitrage: records.filter((r) => r.kind === 'arbitrage').length,
    buys: [...firstBuy.values()].map((x) => (pay(x.right, x.strike) - x.q.ask) * mult - fee),
    sells: [...firstSell.values()].map((x) => (x.q.bid - pay(x.right, x.strike)) * mult - fee),
    straddles,
    futureEvals: engine.stats.futureEvals,
    spreads: records
      .filter((r): r is Extract<EngineRecord, { kind: 'sellSpread' }> => r.kind === 'sellSpread')
      .map((sp) => {
        const pnl = (sp.credit - (pay(sp.right, sp.short.strike) - pay(sp.right, sp.long.strike))) * mult - 2 * fee;
        if (detail) console.log(`  sell spread ${sp.short.localSymbol} ${f2(sp.short.bid)} / ${sp.long.localSymbol} ${f2(sp.long.ask)}: credit ${f2(sp.credit)} fair ${f2(sp.fair)} max loss EUR ${f2(sp.maxLossEur)} -> EUR ${f2(pnl)}`);
        return { pnl, risk: sp.maxLossEur };
      }),
  };
}

function main(): void {
  const optDir = join(dir, 'options');
  const files = existsSync(optDir) ? readdirSync(optDir).filter((f) => f.startsWith(`${symbol}-`) && f.endsWith('.jsonl')) : [];
  const dates = files.map((f) => f.slice(symbol.length + 1, -6)).filter((d) => !onlyDate || d === onlyDate).sort();
  const idx5s = readDays(join(dir, `${symbol}-5s-windows.jsonl`));
  const idx1m = readDays(join(dir, `${symbol}-1m.jsonl`));
  const futs = readFutures();
  console.log(`${symbol}: chain study on ${dates.length} expiry days; ${strong ? `STRONG profile (win >= ${(cfg.winProb!.min * 100).toFixed(0)}% at ${cfg.winProb!.sdStress} x sd)` : 'engine defaults of the live shadow'} (vol x${cfg.volScale}, fee EUR ${cfg.feePerLotEur}, edge ${cfg.edgeMinPts} pt); prices: ${worst ? 'worst of each 5 s bar' : '5 s averages'}`);
  const results: DayResult[] = [];
  for (const date of dates) {
    const options: OptionDay[] = [];
    for (const line of readFileSync(join(optDir, `${symbol}-${date}.jsonl`), 'utf8').split('\n')) {
      if (line.trim()) options.push(JSON.parse(line) as OptionDay);
    }
    const w = idx5s.get(date);
    if (!w?.length) {
      console.log(`  ${date}: no 5-second index window yet (scripts/ibkr-history.ts windows --from ${date} --to ${date})`);
      continue;
    }
    const r = studyDay(date, options, w, idx1m.get(date) ?? [], futs.get(date));
    if (!r) {
      console.log(`  ${date}: no EDSP`);
      continue;
    }
    results.push(r);
    console.log(`\n${date}  EDSP ${f2(r.edsp)}  options ${r.options}, ${r.quoted} with quotes in 15:05-16:05; spot from ${r.futureEvals ? `the future (${r.futureEvals} evaluations)` : 'the index'}`);
    console.log(`  engine (buy-only, limits): ${r.engine.length} trades, EUR ${f2(sum(r.engine))}; arbitrage seen ${r.arbitrage}`);
    console.log(`  first signals, no limits: buys ${r.buys.length} -> EUR ${f2(sum(r.buys))}; sells ${r.sells.length} -> EUR ${f2(sum(r.sells))}`);
    if (r.spreads.length) console.log(`  hypothetical sell spreads (engine limits): ${r.spreads.length}, EUR ${f2(sum(r.spreads.map((x) => x.pnl)))}, capped risk EUR ${f2(sum(r.spreads.map((x) => x.risk)))}`);
    for (const s of r.straddles) console.log(`  ATM straddle ${s.label}: mid - fair ${f2(s.richPts)} pt; sold at the bids EUR ${f2(s.sell)}, bought at the asks EUR ${f2(s.buy)}`);
  }
  if (results.length > 1) {
    console.log(`\nall ${results.length} days:`);
    console.log(`  engine: ${sum(results.map((r) => r.engine.length))} trades, EUR ${f2(sum(results.flatMap((r) => r.engine)))}`);
    const sp = results.flatMap((r) => r.spreads);
    console.log(`  hypothetical sell spreads: ${sp.length}, EUR ${f2(sum(sp.map((x) => x.pnl)))}, capped risk EUR ${f2(sum(sp.map((x) => x.risk)))}`);
    console.log(`  first signals: buys EUR ${f2(sum(results.flatMap((r) => r.buys)))} (${sum(results.map((r) => r.buys.length))}), sells EUR ${f2(sum(results.flatMap((r) => r.sells)))} (${sum(results.map((r) => r.sells.length))})`);
    const labels = [...new Set(results.flatMap((r) => r.straddles.map((s) => s.label)))].sort();
    for (const l of labels) {
      const xs = results.flatMap((r) => r.straddles.filter((s) => s.label === l));
      console.log(`  ATM straddle ${l}: ${xs.length} days, mid - fair ${f2(sum(xs.map((s) => s.richPts)) / xs.length)} pt, sold EUR ${f2(sum(xs.map((s) => s.sell)))}, bought EUR ${f2(sum(xs.map((s) => s.buy)))}`);
    }
  }
}

main();
