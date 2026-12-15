import dotenv from 'dotenv';
import { IBApi } from '@stoqey/ib';
import { createLog, type LogLevel } from '../shared/core/log.js';
import { Recorder } from '../shared/engine/recorder.js';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AEX_SETTLEMENT, CAC40_DAILY_SETTLEMENT } from '../deribit/model/settlementPricing.js';
import { AEX_ENGINE_DEFAULTS, AEX_STRONG_DEFAULTS, CAC40_ENGINE_DEFAULTS, CAC40_STRONG_DEFAULTS, WindowEngine, type EngineRecord } from '../euronext/windowEngine.js';
import { DEFAULT_IBKR_CONFIG, IBKR_MARKETS, IbkrRecorder, type IbApiLike, type IbkrMarket, type IbkrRecorderConfig } from './recorder.js';
import type { IbkrEvent } from './types.js';

/**
 * Index-options market-data recorder through IB Gateway (Interactive Brokers):
 * the CAC 40 (default) or the AEX (`--market aex`), both settled on an average.
 * Market data only: no orders. Run IB Gateway with the API enabled
 * (and "Read-Only API" ticked); you log in to the gateway yourself.
 *
 *   pnpm ibkr:record                  record (gateway on 127.0.0.1:4001; live where subscribed, else delayed)
 *   pnpm ibkr:record --check          connect, show the index and future for 30 s, exit
 *   pnpm ibkr:record --port 4002      the paper-trading gateway
 *   pnpm ibkr:record --delayed        same as the default (market data type 3)
 *   pnpm ibkr:record --market-data-type 1   live only, no delayed fallback
 *   pnpm ibkr:record --market aex     the AEX instead (client id 21, 44 option lines)
 *
 * Writes <IBKR_DATA_DIR>/<YYYY-MM-DD>/ibkr-cac40.jsonl.gz (ibkr-aex.jsonl.gz for the AEX; default data/ibkr).
 * IBKR allows 100 market-data lines for the whole account: CAC 40 48 options + 2, AEX 44 + 2.
 *
 * Env: IBKR_MARKET (cac40), IBKR_HOST (127.0.0.1), IBKR_PORT (4001), IBKR_CLIENT_ID (market's: 17 / 21),
 *      IBKR_MARKET_DATA_TYPE (3 default: live where subscribed, else delayed; 1 live only; 4 delayed-frozen),
 *      IBKR_MAX_OPTION_LINES (market's: 48 / 44), IBKR_DATA_DIR, IBKR_RUN_SECONDS, LOG_LEVEL,
 *      IBKR_SHADOW (1: run the expiry-day window engine in shadow mode, no orders; 0 off),
 *      IBKR_SHADOW_STRONG (1: also run the strong, near-certainty profile as <stream>-strong; 0 off),
 *      IBKR_SHADOW_DIR (data/ibkr-shadow: <date>/<stream>.jsonl).
 */

interface Cli {
  check: boolean;
}

function applyCli(args: string[]): Cli {
  const cli: Cli = { check: false };
  const valued: Record<string, string> = {
    '--market': 'IBKR_MARKET',
    '--port': 'IBKR_PORT',
    '--host': 'IBKR_HOST',
    '--client-id': 'IBKR_CLIENT_ID',
    '--data-dir': 'IBKR_DATA_DIR',
    '--run-seconds': 'IBKR_RUN_SECONDS',
    '--market-data-type': 'IBKR_MARKET_DATA_TYPE',
  };
  for (let i = 0; i < args.length; i++) {
    const [flag, inline] = args[i]!.split('=', 2) as [string, string | undefined];
    if (flag === '--check') {
      cli.check = true;
      continue;
    }
    if (flag === '--delayed') {
      process.env['IBKR_MARKET_DATA_TYPE'] = '3';
      continue;
    }
    const key = valued[flag];
    if (!key) throw new Error(`Unknown argument ${args[i]} (supported: --check, --delayed, ${Object.keys(valued).join(', ')})`);
    const value = inline ?? args[++i];
    if (!value) throw new Error(`${flag} needs a value`);
    process.env[key] = value;
  }
  return cli;
}

function envNum(name: string, def: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return def;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`${name} is not a number: ${raw}`);
  return n;
}

async function main(): Promise<void> {
  dotenv.config({ path: process.env['IBKR_ENV_FILE'] ?? '.env', quiet: true });
  const cli = applyCli(process.argv.slice(2));
  const host = process.env['IBKR_HOST']?.trim() || '127.0.0.1';
  const port = envNum('IBKR_PORT', 4001);
  const dataDir = process.env['IBKR_DATA_DIR']?.trim() || 'data/ibkr';
  const runSeconds = cli.check ? envNum('IBKR_RUN_SECONDS', 30) : envNum('IBKR_RUN_SECONDS', 0);
  const marketName = (process.env['IBKR_MARKET']?.trim() || 'cac40') as IbkrMarket;
  const market = IBKR_MARKETS[marketName];
  if (!market) throw new Error(`Unknown market ${marketName} (supported: ${Object.keys(IBKR_MARKETS).join(', ')})`);
  const cfg: IbkrRecorderConfig = {
    ...DEFAULT_IBKR_CONFIG,
    symbol: market.symbol,
    exchange: market.exchange,
    currency: market.currency,
    clientId: envNum('IBKR_CLIENT_ID', market.clientId),
    marketDataType: envNum('IBKR_MARKET_DATA_TYPE', DEFAULT_IBKR_CONFIG.marketDataType),
    maxOptionLines: envNum('IBKR_MAX_OPTION_LINES', market.maxOptionLines),
    options: !cli.check,
  };
  const log = createLog((process.env['LOG_LEVEL'] as LogLevel | undefined) ?? 'info', market.stream);
  log.info(`IBKR ${market.symbol} recorder starting (market data only: no orders)`, {
    market: marketName,
    host,
    port,
    clientId: cfg.clientId,
    marketDataType: cfg.marketDataType,
    dataDir: cli.check ? '(check: nothing written)' : dataDir,
  });

  const recorder = cli.check ? undefined : new Recorder(dataDir, market.stream);
  recorder?.start();
  // The expiry-day engine in shadow mode: decisions go to a log, never to IBKR. Errors are
  // counted and logged, never thrown: the shadow must not stop the recorder.
  const shadowDir = process.env['IBKR_SHADOW_DIR']?.trim() || 'data/ibkr-shadow';
  const shadowStats = { errors: 0 };
  const shadowOff = cli.check || process.env['IBKR_SHADOW'] === '0';
  // The strong profile (near-certain buys and arbitrage pairs only): the decisions real money
  // may act on, as their own stream next to the ordinary shadow. Like it, it sends nothing.
  const strong =
    shadowOff || process.env['IBKR_SHADOW_STRONG'] === '0'
      ? undefined
      : new WindowEngine(
          market.symbol,
          marketName === 'aex' ? { ...AEX_STRONG_DEFAULTS, rule: AEX_SETTLEMENT } : { ...CAC40_STRONG_DEFAULTS, rule: CAC40_DAILY_SETTLEMENT },
          (r: EngineRecord) => {
            const dir = join(shadowDir, r.date);
            mkdirSync(dir, { recursive: true });
            appendFileSync(join(dir, `${market.stream}-strong.jsonl`), `${JSON.stringify({ wall: Date.now(), ...r })}\n`);
            if (r.kind === 'trade')
              log.info('Strong signal (no order sent)', { option: r.localSymbol, ask: r.ask, reason: r.reason, ...(r.winProb !== undefined ? { winProb: Number(r.winProb.toFixed(3)) } : {}), ...(r.value !== undefined ? { value: Number(r.value.toFixed(2)) } : {}), quoteAgeSec: Math.round(r.quoteAgeSec) });
            if (r.kind === 'result') log.info('Strong day', { date: r.date, edsp: r.edsp, trades: r.trades.length, pnlEur: Number(r.pnlEur.toFixed(2)) });
          },
        );
  const shadow =
    shadowOff
      ? undefined
      : new WindowEngine(
          market.symbol,
          marketName === 'aex' ? { ...AEX_ENGINE_DEFAULTS, rule: AEX_SETTLEMENT } : { ...CAC40_ENGINE_DEFAULTS, rule: CAC40_DAILY_SETTLEMENT },
          (r: EngineRecord) => {
            const dir = join(shadowDir, r.date);
            mkdirSync(dir, { recursive: true });
            appendFileSync(join(dir, `${market.stream}.jsonl`), `${JSON.stringify({ wall: Date.now(), ...r })}\n`);
            if (r.kind === 'trade') log.info('Shadow buy (no order sent)', { option: r.localSymbol, ask: r.ask, fair: Number(r.fair.toFixed(2)), reason: r.reason });
            if (r.kind === 'arbitrage') log.info('Shadow arbitrage seen', { call: r.call, put: r.put, costPts: r.costPts, floorPts: r.floorPts });
            if (r.kind === 'sellSpread')
              log.info('Shadow sell spread (hypothetical: not allowed in a cash account)', { short: r.short.localSymbol, bid: r.short.bid, long: r.long.localSymbol, ask: r.long.ask, credit: Number(r.credit.toFixed(2)), fair: Number(r.fair.toFixed(2)), maxLossEur: Number(r.maxLossEur.toFixed(2)) });
            if (r.kind === 'result')
              log.info('Shadow day', { date: r.date, edsp: r.edsp, trades: r.trades.length, pnlEur: Number(r.pnlEur.toFixed(2)), sellSpreads: r.sellSpreads?.length ?? 0, sellPnlEur: Number((r.sellPnlEur ?? 0).toFixed(2)) });
          },
        );
  const feedShadow = (fn: () => void): void => {
    try {
      fn();
    } catch (err) {
      shadowStats.errors++;
      if (shadowStats.errors <= 5) log.error('Shadow engine error (recording continues)', { error: String(err) });
    }
  };
  let shown = 0;
  const write = (ev: IbkrEvent): void => {
    recorder?.write(ev);
    if (shadow) feedShadow(() => shadow.onEvent(ev));
    if (strong) feedShadow(() => strong.onEvent(ev));
    if (cli.check && shown < 60 && (ev.type === 'tick' || ev.type === 'ibError' || ev.type === 'contracts' || ev.type === 'mdType')) {
      shown++;
      const body = ev.type === 'contracts' ? ev.specs.map((s) => `${s.secType} ${s.localSymbol} conId=${s.conId}`).join(', ') : JSON.stringify(ev);
      process.stdout.write(`  ${ev.type}: ${body}\n`);
    }
  };
  const api = new IBApi({ host, port }) as unknown as IbApiLike;
  const rec = new IbkrRecorder(api, write, () => Date.now(), log, cfg);

  const status = setInterval(
    () =>
      process.stdout.write(
        `${rec.statusLine()} | written ${recorder?.lines ?? 0}${shadow ? ` | shadow ${shadow.stats.evaluations} evals (${shadow.stats.futureEvals} on the future), vol x${shadow.stats.sessionBlend.toFixed(2)}, ${shadow.stats.trades} buys, ${shadow.stats.arbitrage} arb, ${shadow.stats.sellSpreads} hypothetical sell spreads${shadowStats.errors ? `, ${shadowStats.errors} ERRORS` : ''}` : ''}${strong ? ` | strong ${strong.stats.evaluations} evals, ${strong.stats.trades} buys, ${strong.stats.arbitrage} arb` : ''}\n`,
      ),
    cli.check ? 10_000 : 60_000,
  );
  // Settles the day after 16:00 Paris even if no event arrives then.
  const shadowClock = shadow
    ? setInterval(() => {
        feedShadow(() => shadow.advance(Date.now()));
        if (strong) feedShadow(() => strong.advance(Date.now()));
      }, 5_000)
    : undefined;
  const clock = setInterval(() => rec.requestClock(), 15 * 60_000);
  let stopping = false;
  const shutdown = async (why: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    log.info(`Shutting down (${why})`);
    clearInterval(status);
    clearInterval(clock);
    if (shadowClock) clearInterval(shadowClock);
    // Read the verdict before stop(): stopping cancels and forgets the subscriptions.
    const subs = rec.subscriptions;
    const ticks = rec.counts.get('tick') ?? 0;
    const connected = rec.isConnected;
    rec.stop();
    await recorder?.close();
    if (cli.check) {
      const ok = subs > 0 && ticks > 0;
      process.stdout.write(
        ok
          ? `CHECK PASSED: connected, ${subs} subscriptions, ${ticks} ticks received.\n`
          : `CHECK FAILED: ${connected || subs > 0 ? 'connected but no market data (market data permissions? see the ibError lines above)' : 'could not connect (is IB Gateway running and logged in, API enabled, port right?)'}\n`,
      );
      process.exit(ok ? 0 : 1);
    }
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (err) => log.error('Unhandled rejection', { error: String(err) }));
  rec.start();
  if (runSeconds > 0) setTimeout(() => void shutdown(`ran ${runSeconds}s`), runSeconds * 1000);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
  process.exit(1);
});
