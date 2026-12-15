/**
 * Replay an expiry day from an IBKR recording through the window engine
 * (src/euronext/windowEngine.ts): the same code the recorder runs live in
 * shadow mode. Read-only analysis: no orders, nothing sent anywhere.
 *
 * Shows how IBKR's quotes compare with the settlement model's fair value
 * before and during the averaging window, the buy-only trades the engine
 * would have made (1 lot each, at the displayed ask, held to the EDSP), any
 * buy-only arbitrage, and what selling would have done (information only:
 * the account cannot sell options yet). When the live shadow wrote records
 * for the day (data/ibkr-shadow/<date>/), it ends with live against replay:
 * same code, same events, so every decision should be in both.
 *
 * Usage: tsx scripts/euronext-window-quotes.ts [--date YYYY-MM-DD] [--symbol CAC40|EOE] [--no-future] [--no-parity] [--no-session]
 *        [--vol-scale 1.5] [--edge 1] [--edge-frac 0.1] [--step 5] [--tail t4|normal] [--edsp X]
 *        [--max-trades 3] [--budget 300] [--max-ask 30] [--shadow-dir data/ibkr-shadow]
 * IBKR market data: for this machine only, never publish the output.
 */
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { constants as zlibConstants, createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { AEX_SETTLEMENT, CAC40_DAILY_SETTLEMENT, type Tail } from '../src/deribit/model/settlementPricing.js';
import { parisTime } from '../src/euronext/calendar.js';
import { officialEdsp as officialSettlement } from '../src/euronext/officialEdsp.js';
import { compareShadow } from '../src/euronext/shadowCompare.js';
import { AEX_ENGINE_DEFAULTS, CAC40_ENGINE_DEFAULTS, WindowEngine, tradePnlEur, type EngineRecord, type EngineSample, type WindowEngineConfig } from '../src/euronext/windowEngine.js';
import type { IbkrEvent } from '../src/ibkr/types.js';

const argv = process.argv.slice(2);
const opt = (name: string, dflt: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};
const date = opt('date', new Date().toISOString().slice(0, 10));
const symbol = opt('symbol', 'CAC40');
const file = opt('file', join('data', 'ibkr', date, symbol === 'EOE' ? 'ibkr-aex.jsonl.gz' : 'ibkr-cac40.jsonl.gz'));
// Each market's own engine defaults: the replay must decide exactly as the live shadow does.
const D = symbol === 'EOE' ? AEX_ENGINE_DEFAULTS : CAC40_ENGINE_DEFAULTS;
const cfg: WindowEngineConfig = {
  ...D,
  rule: symbol === 'EOE' ? AEX_SETTLEMENT : CAC40_DAILY_SETTLEMENT,
  volScale: Number(opt('vol-scale', String(D.volScale))),
  edgeMinPts: Number(opt('edge', String(D.edgeMinPts))),
  edgeMinFrac: Number(opt('edge-frac', String(D.edgeMinFrac))),
  stepMs: Number(opt('step', '5')) * 1000,
  tail: opt('tail', D.tail) as Tail,
  maxTradesPerDay: Number(opt('max-trades', String(D.maxTradesPerDay))),
  maxPremiumEurPerDay: Number(opt('budget', String(D.maxPremiumEurPerDay))),
  maxAskPts: Number(opt('max-ask', String(D.maxAskPts))),
  ...(argv.includes('--no-session') ? { sessionProfile: undefined } : {}),
  ...(argv.includes('--no-future') ? { futureSpot: false } : {}),
  ...(argv.includes('--no-parity') ? { parityFilter: undefined } : {}),
};

function officialEdsp(): number | undefined {
  const given = opt('edsp', '');
  return given ? Number(given) : officialSettlement(symbol, date);
}

const f2 = (x: number): string => (Number.isFinite(x) ? x.toFixed(2) : '-');
const med = (xs: number[]): number => [...xs].sort((p, q) => p - q)[xs.length >> 1] ?? NaN;

async function main(): Promise<void> {
  if (!existsSync(file)) throw new Error(`no recording ${file}`);
  const records: EngineRecord[] = [];
  const samples: EngineSample[] = [];
  const blend: number[] = [];
  const engine: WindowEngine = new WindowEngine(symbol, cfg, (r) => records.push(r), (s) => {
    samples.push(s);
    if (blend.at(-1) !== engine.stats.sessionBlend || samples.length % 200 === 0) blend.push(engine.stats.sessionBlend);
  });
  let last = 0;
  // The recorder keeps today's file open: read up to the last flushed block instead of failing at the missing end.
  const rl = createInterface({ input: createReadStream(file).pipe(createGunzip({ finishFlush: zlibConstants.Z_SYNC_FLUSH })) });
  for await (const line of rl) {
    let ev: IbkrEvent;
    try {
      ev = JSON.parse(line) as IbkrEvent;
    } catch {
      continue;
    }
    engine.onEvent(ev);
    last = ev.recv;
  }
  engine.advance(last);
  const expiry = parisTime(date, 16, 0);
  const result = records.find((r): r is Extract<EngineRecord, { kind: 'result' }> => r.kind === 'result' && r.date === date);
  const official = officialEdsp();
  const edsp = official ?? result?.edsp;
  const mult = result?.multiplier ?? 10;
  const feePts = cfg.feePerLotEur / mult;
  console.log(`${symbol} ${date}: ${samples.length} two-sided quote samples every ${cfg.stepMs / 1000} s (recording to ${new Date(last).toISOString().slice(11, 19)} UTC)`);
  console.log(
    `EDSP: rebuilt from the recorded index ${f2(result?.edsp ?? NaN)}${official !== undefined ? `, official ${f2(official)}` : ' (official not collected yet)'}${result ? `, ${result.ticksMissing} samples missing` : ' (expiry not reached in the recording)'}`,
  );
  console.log(`Spot: ${cfg.futureSpot ? `future-implied in ${engine.stats.futureEvals} of ${engine.stats.evaluations} evaluations, else the index` : 'the index'}`);
  console.log(`Model: vol = realized ${cfg.volLookbackMin} min x ${cfg.volScale}, tail ${cfg.tail}; fee ${f2(feePts)} pt/lot; buy when fair - ask - fee > max(${cfg.edgeMinPts} pt, ${cfg.edgeMinFrac * 100}% of ask)`);
  console.log(
    cfg.sessionProfile
      ? `Session blend (variance x, ${cfg.sessionWeightRecent} recent): ${blend.length ? `${f2(Math.min(...blend))}..${f2(Math.max(...blend))}, last ${f2(blend.at(-1)!)}` : 'not applied (under an hour of session recorded)'}\n`
      : 'Session blend: off for this market\n',
  );

  const windowStart = expiry - cfg.rule.windowSec * 1000;
  const phases: Array<[string, number, number]> = [
    ['before window', 0, windowStart],
    ['window 1st half', windowStart, expiry - (cfg.rule.windowSec / 2) * 1000],
    ['window 2nd half', expiry - (cfg.rule.windowSec / 2) * 1000, expiry],
  ];
  console.log('phase              samples  med |mid-fair|  med spread  ask<fair-fee  bid>fair+fee   (points)');
  for (const [label, a, b] of phases) {
    const r = samples.filter((x) => x.t >= a && x.t < b);
    if (!r.length) continue;
    console.log(
      `${label.padEnd(18)} ${String(r.length).padStart(7)}  ${f2(med(r.map((x) => Math.abs((x.q.bid + x.q.ask) / 2 - x.fair)))).padStart(14)}  ${f2(med(r.map((x) => x.q.ask - x.q.bid))).padStart(10)}  ${String(r.filter((x) => x.q.ask < x.fair - feePts).length).padStart(12)}  ${String(r.filter((x) => x.q.bid > x.fair + feePts).length).padStart(12)}`,
    );
  }

  // Near-the-money detail at a few moments: what the market and the model said.
  const marks = [windowStart - 10 * 60_000, windowStart, windowStart + (cfg.rule.windowSec / 2) * 1000, expiry - 120_000, expiry - 30_000];
  for (const m of marks) {
    const at = samples.filter((x) => Math.abs(x.t - m) < cfg.stepMs / 2);
    if (!at.length) continue;
    const spot = at[0]!.spot;
    const near = at.filter((x) => Math.abs(x.strike - spot) <= 3 * (symbol === 'EOE' ? 2.5 : 10)).sort((a, b) => a.strike - b.strike || a.right.localeCompare(b.right));
    console.log(`\n${new Date(m).toISOString().slice(11, 19)} UTC  index ${f2(at[0]!.index)}  spot ${f2(spot)}  model EDSP ${f2(at[0]!.mean)} +/- ${f2(at[0]!.sd)}  (${(at[0]!.knownFraction * 100).toFixed(0)}% of the average fixed)`);
    for (const x of near) console.log(`   ${x.right}${x.strike}  bid ${f2(x.q.bid)} / ask ${f2(x.q.ask)}  (${x.q.bidSize}x${x.q.askSize})  fair ${f2(x.fair)}  mid-fair ${f2((x.q.bid + x.q.ask) / 2 - x.fair)}`);
  }

  const trades = records.filter((r): r is Extract<EngineRecord, { kind: 'trade' }> => r.kind === 'trade');
  console.log(`\nBuy-only engine: ${trades.length} trades (1 lot each, at the ask; limits ${cfg.maxTradesPerDay}/day, EUR ${cfg.maxPremiumEurPerDay}, ask <= ${cfg.maxAskPts} pt)`);
  let tot = 0;
  for (const tr of trades) {
    const pnl = edsp === undefined ? NaN : tradePnlEur(tr, edsp, mult, cfg.feePerLotEur);
    tot += pnl;
    console.log(
      `  ${new Date(tr.t).toISOString().slice(11, 19)} UTC  ${tr.reason.padEnd(9)} ${tr.right}${tr.strike}  ask ${f2(tr.ask)} (bid ${f2(tr.bid)})  fair ${f2(tr.fair)}  P(ITM) ${f2(tr.probItm)}  fixed ${(tr.knownFraction * 100).toFixed(0)}%  -> P&L EUR ${f2(pnl)}`,
    );
  }
  console.log(`  total EUR ${f2(tot)}`);
  const arbs = records.filter((r) => r.kind === 'arbitrage');
  console.log(`Buy-only arbitrage seen: ${arbs.length}`);
  const spreads = records.filter((r): r is Extract<EngineRecord, { kind: 'sellSpread' }> => r.kind === 'sellSpread');
  if (spreads.length) {
    const pay = (right: 'C' | 'P', k: number) => (edsp === undefined ? NaN : right === 'C' ? Math.max(edsp - k, 0) : Math.max(k - edsp, 0));
    let st = 0;
    console.log(`Hypothetical sell spreads (not allowed in a cash account): ${spreads.length}`);
    for (const sp of spreads) {
      const pnl = (sp.credit - (pay(sp.right, sp.short.strike) - pay(sp.right, sp.long.strike))) * mult - 2 * cfg.feePerLotEur;
      st += pnl;
      console.log(
        `  ${new Date(sp.t).toISOString().slice(11, 19)} UTC  sell ${sp.short.localSymbol} at ${f2(sp.short.bid)}, buy ${sp.long.localSymbol} at ${f2(sp.long.ask)}: credit ${f2(sp.credit)} vs fair ${f2(sp.fair)}, max loss EUR ${f2(sp.maxLossEur)}, fixed ${(sp.knownFraction * 100).toFixed(0)}% -> P&L EUR ${f2(pnl)}`,
      );
    }
    console.log(`  total EUR ${f2(st)}`);
  }

  // Unlimited version and the sell side, for information: every first signal per option.
  if (edsp !== undefined) {
    const firstBuy = new Map<number, EngineSample>();
    const firstSell = new Map<number, EngineSample>();
    for (const x of samples) {
      const eb = x.fair - x.q.ask - feePts;
      if (!firstBuy.has(x.conId) && x.q.askSize >= 1 && eb > cfg.edgeMinPts && eb > cfg.edgeMinFrac * x.q.ask) firstBuy.set(x.conId, x);
      const es = x.q.bid - x.fair - feePts;
      if (!firstSell.has(x.conId) && x.q.bidSize >= 1 && es > cfg.edgeMinPts && es > cfg.edgeMinFrac * x.q.bid) firstSell.set(x.conId, x);
    }
    const pay = (x: EngineSample) => (x.right === 'C' ? Math.max(edsp - x.strike, 0) : Math.max(x.strike - edsp, 0));
    const buyAll = [...firstBuy.values()].map((x) => (pay(x) - x.q.ask) * mult - cfg.feePerLotEur);
    const sellAll = [...firstSell.values()].map((x) => (x.q.bid - pay(x)) * mult - cfg.feePerLotEur);
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    console.log(`\nNo limits, first signal per option: buys ${buyAll.length} -> EUR ${f2(sum(buyAll))}; sells (not allowed yet) ${sellAll.length} -> EUR ${f2(sum(sellAll))}`);
  }

  // Live shadow against this replay: the same engine on the same events, so the decisions should agree.
  const liveFile = join(opt('shadow-dir', join('data', 'ibkr-shadow')), date, `${symbol === 'EOE' ? 'ibkr-aex' : 'ibkr-cac40'}.jsonl`);
  if (existsSync(liveFile)) {
    const live = readFileSync(liveFile, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as EngineRecord);
    const c = compareShadow(live, records);
    const hms = (t: number) => new Date(t).toISOString().slice(11, 19);
    console.log(
      `\nLive shadow vs this replay: ${c.matched.length} decisions in both, ${c.liveOnly.length} live only, ${c.replayOnly.length} replay only; EDSP live ${f2(c.edsp.live ?? NaN)}, replay ${f2(c.edsp.replay ?? NaN)}`,
    );
    for (const m of c.matched)
      if (m.liveT !== m.replayT || m.livePrice !== m.replayPrice)
        console.log(`  differs:     ${m.key}: live ${hms(m.liveT)} UTC at ${f2(m.livePrice)}, replay ${hms(m.replayT)} UTC at ${f2(m.replayPrice)}`);
    for (const d of c.liveOnly) console.log(`  live only:   ${hms(d.t)} UTC  ${d.key} at ${f2(d.price)}`);
    for (const d of c.replayOnly) console.log(`  replay only: ${hms(d.t)} UTC  ${d.key} at ${f2(d.price)}`);
  }
}

main().catch((err) => {
  console.error(String(err));
  process.exit(1);
});
