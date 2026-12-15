/**
 * Research on Deribit's free trade history (history.deribit.com, ~2 years).
 *
 *   pnpm deribit:history fetch     [--from D] [--to D] [--currency btc|eth|all] [--what options,index]
 *   pnpm deribit:history sellers   [--from D] [--to D] [--currency ...] [--json FILE]
 *   pnpm deribit:history calibrate [--from D] [--to D] [--currency ...] [--tail normal|t4] [--json FILE]
 *
 * See `--help` and DERIBIT.md ("Free trade history").
 */
import { writeFileSync } from 'fs';
import { join } from 'path';
import { DeribitHistoryClient, type HistoryTrade } from '../src/deribit/history/client.js';
import { calibrateDay, calibrationTable, type DayCalibration } from '../src/deribit/research/calibration.js';
import { hoursBucket, moneynessBucket, quarterBucket, summarize, tradeOutcomes, windowBucket, type PnlRow, type TradeOutcome } from '../src/deribit/research/optionTradePnl.js';
import { DeribitRest } from '../src/deribit/rest.js';
import { edgeDeciles, selection, valueWindowTrades, type SelectionRow, type WindowTrade } from '../src/deribit/research/windowTrades.js';
import { DeribitHistoryMeta } from '../src/deribit/tardis/importer.js';
import type { Currency } from '../src/deribit/types.js';

const HELP = `usage: pnpm deribit:history <fetch|sellers|calibrate> [options]

  fetch       download (and cache) trades: options from 24 h before each expiry,
              futures from 07:00 to 08:00 UTC (their index prices are the index path)
  sellers     P&L of buying or selling at every traded price, held to settlement, after fees
  calibrate   the settlement model's forecasts against the official delivery price
  window      trades in the settlement window valued by the model: does it pick the winners?

  --from YYYY-MM-DD        first expiry day (default 2024-12-04, about where the free history starts)
  --to YYYY-MM-DD          last expiry day (default yesterday)
  --currency btc|eth|all   (default all)
  --what options,index     fetch: which data (default both)
  --cache DIR              (default data/deribit-history)
  --min-interval-ms N      fetch: gap between requests (default 80)
  --concurrency N          fetch: requests in flight (default 6)
  --max-hours N            sellers: trades up to N hours before expiry (default 24)
  --all-trades             sellers: include block and combo trades (default: screen trades only)
  --tail normal|t4         calibrate, window: distribution tail (default normal)
  --vol-step SEC           calibrate, window: return interval for volatility (default 10)
  --vol-scale X            calibrate, window: multiply the volatility estimate (default 1)
  --json FILE              write the tables as JSON
`;

interface Args {
  cmd: string;
  from: string;
  to: string;
  currencies: Currency[];
  what: Set<string>;
  cache: string;
  minIntervalMs: number;
  concurrency: number;
  maxHours: number;
  allTrades: boolean;
  tail: 'normal' | 't4';
  volStepSec: number;
  volScale: number;
  json?: string;
}

const DAY_MS = 86_400_000;

function parseArgs(argv: string[]): Args {
  const a: Args = {
    cmd: argv[0] ?? '',
    from: '2024-12-04',
    to: new Date(Date.now() - DAY_MS).toISOString().slice(0, 10),
    currencies: ['BTC', 'ETH'],
    what: new Set(['options', 'index']),
    cache: 'data/deribit-history',
    minIntervalMs: 80,
    concurrency: 6,
    maxHours: 24,
    allTrades: false,
    tail: 'normal',
    volStepSec: 10,
    volScale: 1,
  };
  if (a.cmd === '--help' || a.cmd === '-h' || !['fetch', 'sellers', 'calibrate', 'window'].includes(a.cmd)) {
    console.log(HELP);
    process.exit(a.cmd === '--help' || a.cmd === '-h' ? 0 : 1);
  }
  const day = (v: string | undefined, k: string) => {
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`${k} needs YYYY-MM-DD`);
    return v;
  };
  for (let i = 1; i < argv.length; i++) {
    const k = argv[i]!;
    const next = () => argv[++i];
    switch (k) {
      case '--from':
        a.from = day(next(), k);
        break;
      case '--to':
        a.to = day(next(), k);
        break;
      case '--currency': {
        const v = (next() ?? '').toUpperCase();
        a.currencies = v === 'ALL' ? ['BTC', 'ETH'] : v === 'BTC' || v === 'ETH' ? [v] : (() => { throw new Error('--currency must be btc, eth or all'); })();
        break;
      }
      case '--what':
        a.what = new Set((next() ?? '').split(','));
        break;
      case '--cache':
        a.cache = next() ?? a.cache;
        break;
      case '--min-interval-ms':
        a.minIntervalMs = Number(next());
        break;
      case '--concurrency':
        a.concurrency = Number(next());
        break;
      case '--max-hours':
        a.maxHours = Number(next());
        break;
      case '--all-trades':
        a.allTrades = true;
        break;
      case '--tail': {
        const v = next();
        if (v !== 'normal' && v !== 't4') throw new Error('--tail must be normal or t4');
        a.tail = v;
        break;
      }
      case '--vol-step':
        a.volStepSec = Number(next());
        if (!(a.volStepSec > 0)) throw new Error('--vol-step needs seconds');
        break;
      case '--vol-scale':
        a.volScale = Number(next());
        if (!(a.volScale > 0)) throw new Error('--vol-scale needs a positive number');
        break;
      case '--json': {
        const v = next();
        if (!v) throw new Error('--json needs a file');
        a.json = v;
        break;
      }
      default:
        throw new Error(`unknown option ${k} (see --help)`);
    }
  }
  return a;
}

function days(a: Args): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${a.from}T00:00:00Z`); t <= Date.parse(`${a.to}T00:00:00Z`); t += DAY_MS) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
const expiryOf = (d: string) => Date.parse(`${d}T08:00:00Z`);
const log = (m: string) => process.stderr.write(`${m}\n`);

async function fetchAll(a: Args, client: DeribitHistoryClient): Promise<void> {
  const list = days(a);
  const started = Date.now();
  let done = 0;
  for (const d of list) {
    const e = expiryOf(d);
    for (const c of a.currencies) {
      const jobs: Promise<unknown>[] = [];
      if (a.what.has('options')) jobs.push(client.trades(c, 'option', e - DAY_MS, e));
      if (a.what.has('index')) jobs.push(client.trades(c, 'future', e - 3_600_000, e));
      await Promise.all(jobs);
    }
    done++;
    if (done % 10 === 0 || done === list.length) {
      const s = client.stats;
      log(`${d}: ${done}/${list.length} days, ${s.requests} requests, ${s.fetchedBlocks} blocks fetched, ${s.cachedBlocks} cached, ${s.trades.toLocaleString()} trades, ${((Date.now() - started) / 60_000).toFixed(1)} min`);
    }
  }
}

function money(x: number): string {
  return `${x < 0 ? '-' : '+'}$${Math.abs(x).toFixed(2)}`;
}

function printPnl(title: string, rows: PnlRow[], order: string[]): void {
  console.log(`\n${title}`);
  console.log('  group                        strategy     trades  days   mean/ctr   95% interval (days)      flow/ctr  per $ prem  win%  worst day/ctr');
  const sorted = [...rows].sort((x, y) => order.indexOf(x.label) - order.indexOf(y.label) || x.strategy.localeCompare(y.strategy));
  for (const r of sorted) {
    console.log(
      `  ${r.label.padEnd(28)} ${r.strategy.padEnd(11)} ${String(r.trades).padStart(7)} ${String(r.days).padStart(5)}  ${money(r.meanUsd).padStart(9)}   ${`${money(r.interval.lo)} to ${money(r.interval.hi)}`.padEnd(22)} ${money(r.flowMeanUsd).padStart(9)}  ${(r.perPremium * 100).toFixed(1).padStart(7)}%  ${(r.winRate * 100).toFixed(0).padStart(3)}%  ${money(r.worstDayMeanUsd).padStart(12)}`,
    );
  }
}

async function sellers(a: Args, client: DeribitHistoryClient, meta: DeribitHistoryMeta): Promise<void> {
  const out: Record<string, Record<string, PnlRow[]>> = {};
  for (const c of a.currencies) {
    const index = `${c.toLowerCase()}_usd`;
    const outcomes: TradeOutcome[] = [];
    let missing = 0;
    for (const d of days(a)) {
      const e = expiryOf(d);
      const delivery = await meta.deliveryPrice(index, d);
      if (delivery === undefined) {
        missing++;
        continue;
      }
      const trades: HistoryTrade[] = await client.trades(c, 'option', e - a.maxHours * 3_600_000, e);
      for (const x of tradeOutcomes(trades, e, delivery, { maxHours: a.maxHours })) if (a.allTrades || (!x.block && !x.combo)) outcomes.push(x);
    }
    const nDays = new Set(outcomes.map((x) => x.date)).size;
    console.log(`\n=== ${c}: ${outcomes.length.toLocaleString()} ${a.allTrades ? '' : 'screen '}trades in options expiring within ${a.maxHours} h, ${nDays} expiries (${a.from} to ${a.to}${missing ? `; ${missing} days without a delivery price` : ''})`);
    console.log('    P&L per contract held to settlement, after Deribit fees (0.03% capped at 12.5% of the price; delivery 0.015% on Friday expiries).');
    const all = summarize(outcomes, () => 'all');
    const byHours = summarize(outcomes, hoursBucket);
    const byMoney = summarize(outcomes, moneynessBucket);
    const byQuarter = summarize(outcomes, quarterBucket, { strategies: ['taker sell', 'maker sell'] });
    const byWindow = summarize(outcomes, windowBucket);
    const windowByMoney = summarize(outcomes, (x) => (windowBucket(x) ? `window | ${moneynessBucket(x) ?? '?'}` : undefined), { strategies: ['taker sell', 'taker buy'] });
    const windowByQuarter = summarize(outcomes, (x) => (windowBucket(x) ? quarterBucket(x) : undefined), { strategies: ['taker sell', 'taker buy'] });
    const sellsByHourMoney = summarize(outcomes, (x) => `${hoursBucket(x)} | ${moneynessBucket(x) ?? '?'}`, { strategies: ['taker sell'] });
    printPnl('All', all, ['all']);
    printPnl('By time to expiry', byHours, ['12-24 h', '6-12 h', '2-6 h', '30 min-2 h', '0-30 min']);
    printPnl('By moneyness (implied sds out of the money)', byMoney, ['in the money (> 1 sd)', 'at the money (within 1 sd)', 'out 1-2 sd', 'out 2-3 sd', 'out > 3 sd']);
    printPnl('Sellers by quarter (stability)', byQuarter, [...new Set(byQuarter.map((r) => r.label))].sort());
    printPnl('Inside the settlement window (07:30-08:00)', byWindow, ['window 30-25 min', 'window 25-15 min', 'window 15-5 min', 'window 5-0 min']);
    printPnl('Settlement window, takers by moneyness', windowByMoney, [...new Set(windowByMoney.map((r) => r.label))].sort());
    printPnl('Settlement window, takers by quarter (stability)', windowByQuarter, [...new Set(windowByQuarter.map((r) => r.label))].sort());
    printPnl(
      'Taker sells by time and moneyness (groups with >= 200 trades)',
      sellsByHourMoney.filter((r) => r.trades >= 200),
      [...new Set(sellsByHourMoney.map((r) => r.label))].sort(),
    );
    out[c] = { all, byHours, byMoney, byQuarter, byWindow, windowByMoney, windowByQuarter, sellsByHourMoney };
  }
  if (a.json) {
    writeFileSync(a.json, JSON.stringify(out, null, 1));
    console.log(`\nWrote ${a.json}`);
  }
}

async function calibrate(a: Args, client: DeribitHistoryClient, meta: DeribitHistoryMeta): Promise<void> {
  const out: Record<string, unknown> = {};
  for (const c of a.currencies) {
    const index = `${c.toLowerCase()}_usd`;
    const results: DayCalibration[] = [];
    for (const d of days(a)) {
      const e = expiryOf(d);
      const delivery = await meta.deliveryPrice(index, d);
      if (delivery === undefined) continue;
      const trades = await client.trades(c, 'future', e - 60 * 60_000, e);
      if (trades.length < 100) continue;
      const prints = trades.filter((t) => t.index_price > 0).map((t) => ({ ts: t.timestamp, price: t.index_price }));
      // An hour of index (07:00-08:00): volatility from the 30 minutes before each forecast.
      results.push(calibrateDay(d, e, prints, delivery, { tail: a.tail, volLookbackMin: 30, volStepSec: a.volStepSec, volScale: a.volScale }));
    }
    const errs = results.map((r) => r.ruleErrUsd).filter((x): x is number => x !== undefined);
    const rel = results.filter((r) => r.ruleErrUsd !== undefined).map((r) => Math.abs(r.ruleErrUsd! / r.delivery) * 1e4);
    const sortedAbs = errs.map(Math.abs).sort((x, y) => x - y);
    const q = (p: number) => sortedAbs[Math.min(sortedAbs.length - 1, Math.floor(p * sortedAbs.length))] ?? NaN;
    console.log(`\n=== ${c}: ${results.length} expiries with an index path (${a.from} to ${a.to}), tail ${a.tail}, volatility from ${a.volStepSec} s returns x ${a.volScale}`);
    console.log(`  Rule from our path vs official price: ${errs.length} days; |error| median $${q(0.5).toFixed(2)}, 90% $${q(0.9).toFixed(2)}, max $${q(1).toFixed(2)} (median ${(rel.sort((x, y) => x - y)[Math.floor(rel.length / 2)] ?? NaN).toFixed(3)} bps)`);
    const table = calibrationTable(results);
    console.log('  window             days   model: mean z   sd z   |z|<=1  |z|<=1.645    naive: sd z  |z|<=1.645    log score gain (model - naive), 95%');
    for (const r of table) {
      console.log(
        `  ${r.label.padEnd(18)} ${String(r.days).padStart(4)}   ${r.meanZ.toFixed(2).padStart(13)} ${r.sdZ.toFixed(2).padStart(6)} ${(r.within1 * 100).toFixed(0).padStart(7)}% ${(r.within90 * 100).toFixed(0).padStart(10)}%   ${r.sdZNaive.toFixed(2).padStart(12)} ${(r.within90Naive * 100).toFixed(0).padStart(10)}%    ${r.logScoreGain.mean.toFixed(3)} [${r.logScoreGain.lo.toFixed(3)}, ${r.logScoreGain.hi.toFixed(3)}]`,
      );
    }
    console.log('  (a right model: mean z 0, sd z 1, 68% within 1 sd, 90% within 1.645; log score gain > 0 means the model forecast the price better than the naive one)');
    out[c] = { days: results.length, ruleErr: { n: errs.length, median: q(0.5), p90: q(0.9), max: q(1) }, table };
  }
  if (a.json) {
    writeFileSync(a.json, JSON.stringify(out, null, 1));
    console.log(`\nWrote ${a.json}`);
  }
}

function printSelection(title: string, rows: (SelectionRow | undefined)[]): void {
  console.log(`\n${title}`);
  console.log('  trades taken                         trades  days   predicted   realised/ctr   95% interval (days)       win%   contracts   all of them');
  for (const r of rows) {
    if (!r) continue;
    console.log(
      `  ${r.label.padEnd(36)} ${String(r.trades).padStart(6)} ${String(r.days).padStart(5)}   ${money(r.predictedUsd).padStart(9)}   ${money(r.realizedUsd).padStart(11)}   ${`${money(r.interval.lo)} to ${money(r.interval.hi)}`.padEnd(24)} ${(r.winRate * 100).toFixed(0).padStart(4)}%  ${r.contracts.toFixed(0).padStart(9)}   ${money(r.totalUsd).padStart(12)}`,
    );
  }
}

async function windowStudy(a: Args, client: DeribitHistoryClient, meta: DeribitHistoryMeta): Promise<void> {
  const out: Record<string, unknown> = {};
  for (const c of a.currencies) {
    const index = `${c.toLowerCase()}_usd`;
    const valued: WindowTrade[] = [];
    let covered = 0;
    for (const d of days(a)) {
      const e = expiryOf(d);
      const delivery = await meta.deliveryPrice(index, d);
      if (delivery === undefined) continue;
      const futures = await client.trades(c, 'future', e - 60 * 60_000, e);
      if (futures.length < 100) continue;
      const options = await client.trades(c, 'option', e - 30 * 60_000, e);
      const outcomes = tradeOutcomes(options, e, delivery, { maxHours: 0.5 }).filter((x) => a.allTrades || (!x.block && !x.combo));
      const prints = futures.filter((t) => t.index_price > 0).map((t) => ({ ts: t.timestamp, price: t.index_price }));
      valued.push(...valueWindowTrades(outcomes, prints, e, { tail: a.tail, volStepSec: a.volStepSec, volScale: a.volScale }));
      covered++;
    }
    console.log(`\n=== ${c}: ${valued.length.toLocaleString()} ${a.allTrades ? '' : 'screen '}trades in the settlement window (07:30-08:00) of ${covered} expiries with an index path (${a.from} to ${a.to})`);
    console.log("    Each row takes the taker's side of the trades it keeps, held to settlement, after fees. 'predicted' is the edge the model saw.");
    const m = (t: WindowTrade) => t.modelEdgeUsd;
    const n = (t: WindowTrade) => t.naiveEdgeUsd;
    const sel = [
      selection('every trade', valued, () => true, m),
      selection('model edge > $0', valued, (t) => m(t) > 0, m),
      selection('model edge > $5', valued, (t) => m(t) > 5, m),
      selection('model edge > $20', valued, (t) => m(t) > 20, m),
      selection('model edge <= $0', valued, (t) => m(t) <= 0, m),
      selection('naive edge > $0 (control)', valued, (t) => n(t) > 0, n),
      selection('naive edge > $5 (control)', valued, (t) => n(t) > 5, n),
      selection('model > $0, naive <= $0', valued, (t) => m(t) > 0 && n(t) <= 0, m),
      selection('naive > $0, model <= $0', valued, (t) => n(t) > 0 && m(t) <= 0, n),
      selection('model > $5, sells only', valued, (t) => m(t) > 5 && t.outcome.direction === 'sell', m),
      selection('model > $5, buys only', valued, (t) => m(t) > 5 && t.outcome.direction === 'buy', m),
    ];
    printSelection('Selection by predicted edge', sel);
    const deciles = edgeDeciles(valued, m);
    printSelection('Model edge deciles (predicted vs realised: a right model gives realised ~ predicted)', deciles);
    const naiveDeciles = edgeDeciles(valued, n);
    printSelection('Naive edge deciles (control)', naiveDeciles);
    out[c] = { trades: valued.length, days: covered, selection: sel, deciles, naiveDeciles };
  }
  if (a.json) {
    writeFileSync(a.json, JSON.stringify(out, null, 1));
    console.log(`\nWrote ${a.json}`);
  }
}

async function main(): Promise<void> {
  const a = parseArgs(process.argv.slice(2));
  const client = new DeribitHistoryClient({ cacheDir: a.cache, concurrency: a.concurrency, minIntervalMs: a.minIntervalMs, log });
  const meta = new DeribitHistoryMeta(new DeribitRest('https://www.deribit.com/api/v2', 20_000), join(a.cache, 'meta'));
  if (a.cmd === 'fetch') await fetchAll(a, client);
  else if (a.cmd === 'sellers') await sellers(a, client, meta);
  else if (a.cmd === 'window') await windowStudy(a, client, meta);
  else await calibrate(a, client, meta);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
