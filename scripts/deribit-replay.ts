/**
 * Replay Deribit recordings through the settlement-average model and report
 * whether the option books leave anything after fees.
 *
 *   pnpm deribit:replay                          (all of data/deribit, BTC and ETH)
 *   pnpm deribit:replay data/deribit --currency btc --latency 0,50,250 --json out.json
 *
 * See `--help` and DERIBIT.md ("The replay").
 */
import { writeFileSync } from 'fs';
import { discoverRecordings, newStreamStats, streamEvents } from '../src/shared/backtest/eventStream.js';
import { DEFAULT_REPLAY_CONFIG, DeribitReplay, REPLAY_INPUT_TYPES, type ExpiryResult, type ReplayConfig } from '../src/deribit/replay/expiryReplay.js';
import { buildReport, formatReport, type ReplayReport } from '../src/deribit/replay/report.js';
import type { Currency, DeribitEvent } from '../src/deribit/types.js';

const HELP = `usage: pnpm deribit:replay [file-or-dir...] [options]      (default: data/deribit)

  --currency btc|eth|all   which recordings (default all)
  --from-min N             decide from N minutes before expiry (default ${DEFAULT_REPLAY_CONFIG.fromMin})
  --to-min N               ... until N minutes before (default ${DEFAULT_REPLAY_CONFIG.toMin}; makers pull quotes at 5)
  --step-ms N              decision grid (default ${DEFAULT_REPLAY_CONFIG.stepMs})
  --latency a,b,...        taker order latencies to simulate, ms (default ${DEFAULT_REPLAY_CONFIG.latenciesMs.join(',')})
  --maker-latency N        maker quote latency, ms; -1 turns the maker off (default ${DEFAULT_REPLAY_CONFIG.makerLatencyMs})
  --cooldown SEC           wait after each order on the same option and side (default ${DEFAULT_REPLAY_CONFIG.cooldownSec})
  --min-edge USD           edge required after fees, per contract (default ${DEFAULT_REPLAY_CONFIG.minEdgeUsd})
  --size N                 contracts per order (default ${DEFAULT_REPLAY_CONFIG.orderSize})
  --max-position N         most contracts held per option (default ${DEFAULT_REPLAY_CONFIG.maxPosition})
  --tail normal|t4         settlement distribution (default ${DEFAULT_REPLAY_CONFIG.tail})
  --vol-lookback MIN       realized-volatility lookback (default ${DEFAULT_REPLAY_CONFIG.volLookbackMin})
  --vol-step SEC           realized-volatility return interval (default ${DEFAULT_REPLAY_CONFIG.volStepSec})
  --vol-scale X            multiply the measured volatility (default ${DEFAULT_REPLAY_CONFIG.volScale}; see DERIBIT.md, calibration)
  --index-stale-sec N      the last index print holds this long (default ${DEFAULT_REPLAY_CONFIG.indexStaleSec}; Deribit prints only on change)
  --fee-rate X             trading fee per contract, fraction of the underlying, maker and taker (default ${DEFAULT_REPLAY_CONFIG.fees.takerRate})
  --delivery-rate X        delivery fee on in-the-money options, daily expiries included (default: Deribit's current 0 for daily, ${DEFAULT_REPLAY_CONFIG.fees.deliveryRate} otherwise)
  --json FILE              also write the reports and every expiry's trades and samples
`;


function parseArgs(argv: string[]): { paths: string[]; currencies: Currency[]; cfg: Partial<ReplayConfig>; json?: string } {
  const paths: string[] = [];
  const cfg: Partial<ReplayConfig> = {};
  let currencies: Currency[] = ['BTC', 'ETH'];
  let json: string | undefined;
  const num = (v: string | undefined, name: string): number => {
    const x = Number(v);
    if (v === undefined || !Number.isFinite(x)) throw new Error(`${name} needs a number`);
    return x;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const next = () => argv[++i];
    switch (a) {
      case '--help':
      case '-h':
        console.log(HELP);
        process.exit(0);
      case '--currency': {
        const v = (next() ?? '').toUpperCase();
        if (v === 'ALL') currencies = ['BTC', 'ETH'];
        else if (v === 'BTC' || v === 'ETH') currencies = [v];
        else throw new Error('--currency must be btc, eth or all');
        break;
      }
      case '--from-min':
        cfg.fromMin = num(next(), a);
        break;
      case '--to-min':
        cfg.toMin = num(next(), a);
        break;
      case '--step-ms':
        cfg.stepMs = num(next(), a);
        break;
      case '--latency':
        cfg.latenciesMs = (next() ?? '').split(',').map((x) => num(x, a));
        break;
      case '--maker-latency':
        cfg.makerLatencyMs = num(next(), a);
        break;
      case '--cooldown':
        cfg.cooldownSec = num(next(), a);
        break;
      case '--min-edge':
        cfg.minEdgeUsd = num(next(), a);
        break;
      case '--size':
        cfg.orderSize = num(next(), a);
        break;
      case '--max-position':
        cfg.maxPosition = num(next(), a);
        break;
      case '--tail': {
        const v = next();
        if (v !== 'normal' && v !== 't4') throw new Error('--tail must be normal or t4');
        cfg.tail = v;
        break;
      }
      case '--vol-lookback':
        cfg.volLookbackMin = num(next(), a);
        break;
      case '--vol-step':
        cfg.volStepSec = num(next(), a);
        break;
      case '--vol-scale':
        cfg.volScale = num(next(), a);
        break;
      case '--index-stale-sec':
        cfg.indexStaleSec = num(next(), a);
        break;
      case '--fee-rate': {
        const x = num(next(), a);
        cfg.fees = { ...(cfg.fees ?? DEFAULT_REPLAY_CONFIG.fees), takerRate: x, makerRate: x };
        break;
      }
      case '--delivery-rate': {
        const x = num(next(), a);
        cfg.fees = { ...(cfg.fees ?? DEFAULT_REPLAY_CONFIG.fees), deliveryRate: x, dailyDeliveryRate: x };
        break;
      }
      case '--json':
        json = next();
        break;
      default:
        if (a.startsWith('-')) throw new Error(`unknown option ${a} (see --help)`);
        paths.push(a);
    }
  }
  if (cfg.fromMin !== undefined && cfg.toMin !== undefined && !(cfg.fromMin > cfg.toMin)) throw new Error('--from-min must be above --to-min');
  return { paths: paths.length > 0 ? paths : ['data/deribit'], currencies, cfg, ...(json ? { json } : {}) };
}

async function replayCurrency(currency: Currency, files: string[], cfg: Partial<ReplayConfig>): Promise<ExpiryResult[]> {
  const replay = new DeribitReplay(currency, cfg);
  const stats = newStreamStats();
  const started = Date.now();
  let lastLog = started;
  for await (const batch of streamEvents<DeribitEvent>(files, { inputTypes: REPLAY_INPUT_TYPES, stats })) {
    for (const ev of batch) replay.onEvent(ev);
    if (Date.now() - lastLog > 10_000) {
      lastLog = Date.now();
      const at = stats.lastRecv ? new Date(stats.lastRecv).toISOString().slice(0, 16) : '?';
      process.stderr.write(`  ${currency}: ${stats.events.toLocaleString()} events, at ${at}\n`);
    }
  }
  const results = replay.finish();
  const damage = stats.damagedMembers + stats.badLines + stats.outOfOrder;
  process.stderr.write(
    `  ${currency}: ${stats.events.toLocaleString()} events from ${files.length} file(s) in ${((Date.now() - started) / 1000).toFixed(0)} s` +
      (damage > 0 ? ` (${stats.damagedMembers} cut-off segments, ${stats.badLines} unreadable lines, ${stats.outOfOrder} out of order)` : '') +
      '\n',
  );
  return results;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const streams = discoverRecordings(args.paths);
  const reports: ReplayReport[] = [];
  const detail: Record<string, ExpiryResult[]> = {};
  for (const currency of args.currencies) {
    const files = streams.get(`deribit-${currency.toLowerCase()}`);
    if (!files || files.length === 0) {
      console.log(`No ${currency} recordings under ${args.paths.join(', ')}.\n`);
      continue;
    }
    const results = await replayCurrency(currency, files, args.cfg);
    const report = buildReport(currency, results, { inPlayNaiveSd: args.cfg.inPlayNaiveSd ?? DEFAULT_REPLAY_CONFIG.inPlayNaiveSd });
    reports.push(report);
    detail[currency] = results;
    console.log(formatReport(report));
    console.log('');
  }
  if (args.json) {
    writeFileSync(args.json, JSON.stringify({ config: { ...DEFAULT_REPLAY_CONFIG, ...args.cfg }, reports, expiries: detail }, null, 1));
    console.log(`Wrote ${args.json}`);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
