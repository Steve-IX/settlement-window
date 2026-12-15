import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IBApi } from '@stoqey/ib';
import { createLog, type LogLevel } from '../shared/core/log.js';
import { parisFields } from '../euronext/calendar.js';
import { DEFAULT_PAPER_CONFIG, PAPER_PORTS, PaperExecutor, isPaperAccount, maskAccount, type PaperApiLike, type PaperRecord } from './paperExecutor.js';
import { ShadowTail } from './shadowTail.js';

/**
 * PAPER trading of the window engine (the owner's go, 2026-12-11): the live
 * recorders decide in shadow mode; this sends their buy decisions to IBKR's
 * PAPER account through a second IB Gateway logged in in "Paper Trading" mode
 * (API port 4002, "Read-Only API" unticked on that gateway only). It refuses
 * any other port and any session that is not a paper account (DU...).
 *
 *   pnpm ibkr:paper            run (reads data/ibkr-shadow, writes data/ibkr-paper/<date>/<stream>.jsonl)
 *   pnpm ibkr:paper --dry      no connection: write the orders it would send
 *   pnpm ibkr:paper --check    connect, verify the paper account, ask IBKR for a WHAT-IF preview of
 *                              one AEX option buy (commission, permissions): nothing is placed
 *
 * Stop: create data/ibkr-paper/STOP (no new orders, open ones cancelled); delete it to resume.
 * Env: IBKR_HOST (127.0.0.1), IBKR_PAPER_PORT (4002), IBKR_PAPER_CLIENT_ID (31),
 *      IBKR_SHADOW_DIR (data/ibkr-shadow), IBKR_PAPER_DIR (data/ibkr-paper), LOG_LEVEL.
 * Exit code 3: the session is not a paper account (the service does not restart then).
 * IBKR data: for this machine only, never publish the records.
 */

const argv = process.argv.slice(2);
const opt = (name: string, dflt: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};
const dry = argv.includes('--dry');
const check = argv.includes('--check');
const host = process.env['IBKR_HOST']?.trim() || '127.0.0.1';
const port = Number(opt('port', process.env['IBKR_PAPER_PORT']?.trim() || '4002'));
const clientId = Number(opt('client-id', process.env['IBKR_PAPER_CLIENT_ID']?.trim() || '31'));
const shadowDir = process.env['IBKR_SHADOW_DIR']?.trim() || join('data', 'ibkr-shadow');
const paperDir = process.env['IBKR_PAPER_DIR']?.trim() || join('data', 'ibkr-paper');
const stopFile = join(paperDir, 'STOP');
const log = createLog((process.env['LOG_LEVEL'] as LogLevel | undefined) ?? 'info', 'ibkr-paper');
const today = (): string => parisFields(Date.now()).date;

function write(rec: PaperRecord): void {
  const dir = join(paperDir, rec.date);
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, `${rec.stream}.jsonl`), `${JSON.stringify(rec)}\n`);
}

function todaysRecords(): PaperRecord[] {
  const dir = join(paperDir, today());
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.jsonl'))
    .flatMap((f) =>
      readFileSync(join(dir, f), 'utf8')
        .split('\n')
        .filter(Boolean)
        .flatMap((l) => {
          try {
            return [JSON.parse(l) as PaperRecord];
          } catch {
            return [];
          }
        }),
    );
}

/** The AEX expiry the recorder tracks now (from its log), for the what-if check. */
function aexExpiry(): string | undefined {
  const file = join('logs', 'ibkr-record-aex.log');
  if (!existsSync(file)) return undefined;
  const m = [...readFileSync(file, 'utf8').slice(-200_000).matchAll(/"expiry":"(\d{8})"/g)].at(-1);
  return m?.[1];
}

/** Connect, verify the paper account and get IBKR's what-if preview of one AEX option buy. Places nothing. */
async function runCheck(api: IBApi): Promise<number> {
  const expiry = opt('expiry', aexExpiry() ?? '');
  if (!/^\d{8}$/.test(expiry)) {
    console.log('CHECK FAILED: no AEX expiry known (run the AEX recorder, or pass --expiry YYYYMMDD)');
    return 1;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ev = api as unknown as { on(event: string, listener: (...args: any[]) => void): void };
  return new Promise<number>((resolve) => {
    let account: string | undefined;
    let orderId: number | undefined;
    const done = (code: number, msg: string) => {
      console.log(msg);
      clearTimeout(timer);
      resolve(code);
    };
    const timer = setTimeout(() => done(1, 'CHECK FAILED: no answer within 40 s (is the PAPER gateway running and logged in, API port right?)'), 40_000);
    const puts: Array<{ conId: number; strike: number; localSymbol: string; minTick: number }> = [];
    ev.on('managedAccounts', (list: string) => {
      const accounts = String(list).split(',').map((a) => a.trim()).filter(Boolean);
      if (accounts.length !== 1 || !isPaperAccount(accounts[0]!)) {
        done(3, `CHECK REFUSED: the session's accounts ${JSON.stringify(accounts.map(maskAccount))} (digits masked) are not one paper account (DU + digits, or DU + one letter + digits). Nothing was sent.`);
        return;
      }
      account = accounts[0];
      console.log('  paper account verified (number not shown)');
    });
    ev.on('nextValidId', (id: number) => {
      orderId = Number(id);
      console.log(`  connected to the paper gateway on port ${port}; asking for ${expiry} AEX puts`);
      api.reqContractDetails(9001, { symbol: 'EOE', secType: 'OPT' as never, exchange: 'FTA', currency: 'EUR', lastTradeDateOrContractMonth: expiry, right: 'P' as never });
    });
    ev.on('contractDetails', (reqId: number, d: { contract: { conId: number; strike: number; localSymbol: string }; minTick: number }) => {
      if (reqId === 9001) puts.push({ conId: d.contract.conId, strike: d.contract.strike, localSymbol: d.contract.localSymbol, minTick: d.minTick });
    });
    ev.on('contractDetailsEnd', (reqId: number) => {
      if (reqId !== 9001) return;
      if (!account) return done(1, 'CHECK FAILED: the gateway did not say which account it manages');
      const p = puts.sort((a, b) => a.strike - b.strike)[0];
      if (!p) return done(1, `CHECK FAILED: no AEX puts expiring ${expiry} found`);
      console.log(`  what-if: BUY 1 ${p.localSymbol} limit ${p.minTick} (preview only: IBKR does not place what-if orders)`);
      api.placeOrder(orderId!, { conId: p.conId, exchange: 'FTA' }, {
        action: 'BUY' as never,
        orderType: 'LMT' as never,
        totalQuantity: 1,
        lmtPrice: p.minTick,
        tif: 'DAY' as never,
        transmit: true,
        whatIf: true,
        account,
        orderRef: 'window-engine check',
      });
    });
    ev.on('openOrder', (id: number, _c: unknown, _o: unknown, st: { commission?: number; minCommission?: number; maxCommission?: number; commissionCurrency?: string; initMarginChange?: string | number; warningText?: string; status?: string }) => {
      if (id !== orderId) return;
      const big = (x: number | undefined) => (x === undefined || !Number.isFinite(x) || Math.abs(x) > 1e300 ? '-' : x.toFixed(2));
      done(
        0,
        `CHECK PASSED: IBKR accepted the what-if order.\n  commission ${big(st.commission)} (min ${big(st.minCommission)}, max ${big(st.maxCommission)}) ${st.commissionCurrency ?? ''}` +
          `${st.warningText ? `\n  warning: ${st.warningText}` : ''}`,
      );
    });
    ev.on('error', (...args: unknown[]) => {
      const [a0, a1, a2] = args;
      const code = Number(a1 ?? 0);
      const reqId = a0 instanceof Error ? Number(a2 ?? -1) : Number(a0);
      const msg = a0 instanceof Error ? a0.message : String(a2 ?? '');
      if ([2104, 2106, 2107, 2108, 2119, 2158, 10167, 10197].includes(code)) return;
      console.log(`  ibError ${code} (req ${reqId}): ${msg.slice(0, 200)}`);
      if (reqId === orderId)
        done(
          1,
          /read-only/i.test(msg)
            ? 'CHECK FAILED: the PAPER gateway\'s API is read-only. In the paper gateway window: Configure > Settings > API > Settings, untick "Read-Only API", OK.'
            : `CHECK FAILED: IBKR refused the what-if order (code ${code}). Trading permissions for Dutch index options?`,
        );
      if (code === 502 || code === 504) done(1, `CHECK FAILED: no paper gateway on ${host}:${port} (start IB Gateway in Paper Trading mode and log in)`);
    });
    api.connect(clientId);
  });
}

async function main(): Promise<void> {
  if (!PAPER_PORTS.has(port)) {
    console.error(`Port ${port} is not a paper-trading port (${[...PAPER_PORTS].join(', ')}). Refusing.`);
    process.exit(3);
  }
  if (check) {
    const api = new IBApi({ host, port });
    const code = await runCheck(api);
    api.disconnect();
    setTimeout(() => process.exit(code), 300);
    return;
  }

  const api = dry ? undefined : (new IBApi({ host, port }) as unknown as PaperApiLike);
  const ex = new PaperExecutor(api, write, () => Date.now(), log, { ...DEFAULT_PAPER_CONFIG, port, clientId, dry }, () => existsSync(stopFile));
  ex.restore(todaysRecords());
  const streams = Object.keys(DEFAULT_PAPER_CONFIG.markets);
  const tail = new ShadowTail(shadowDir, streams);
  tail.prime(today());
  log.info(`Paper executor up: ${dry ? 'DRY RUN (nothing sent)' : `paper gateway ${host}:${port}, client ${clientId}`}; following ${streams.join(', ')} in ${shadowDir}; stop file ${stopFile}`);
  ex.start();

  const poll = setInterval(() => {
    try {
      for (const { stream, rec } of tail.poll(today())) ex.onDecision(stream, rec);
      ex.tick();
    } catch (err) {
      log.error('Paper poll failed', { error: String(err) });
    }
  }, 250);
  const status = setInterval(() => process.stdout.write(`${ex.statusLine()}\n`), 60_000);
  process.stdout.write(`${ex.statusLine()}\n`);
  // A live account seen: stop for good (exit 3 = the service does not restart).
  const refusal = setInterval(() => {
    if (ex.isRefused) void shutdown('refused: not a paper account', 3);
  }, 1_000);

  let stopping = false;
  const shutdown = async (why: string, code = 0): Promise<void> => {
    if (stopping) return;
    stopping = true;
    log.info(`Shutting down (${why})`);
    clearInterval(poll);
    clearInterval(status);
    clearInterval(refusal);
    ex.stop();
    setTimeout(() => process.exit(code), 1_000);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (err) => log.error('Unhandled rejection', { error: String(err) }));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
  process.exit(1);
});
