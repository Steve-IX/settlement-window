import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { IBApi } from '@stoqey/ib';
import { createLog, type LogLevel } from '../shared/core/log.js';
import { parisFields } from '../euronext/calendar.js';
import type { EngineRecord } from '../euronext/windowEngine.js';
import {
  DEFAULT_LIVE_CONFIG,
  DEFAULT_REHEARSAL_CONFIG,
  LIVE_MARKETS,
  LIVE_PHRASE,
  LIVE_PORTS,
  LiveExecutor,
  REHEARSAL_PHRASE,
  accountPin,
  isLiveAccount,
  mondayOf,
  parseArming,
  type LiveArming,
  type LiveMode,
} from './liveExecutor.js';
import { maskAccount, type ExecRecord, type ExecutorApiLike } from './orderExecutor.js';
import { PAPER_PORTS, isPaperAccount } from './paperExecutor.js';
import { ShadowTail } from './shadowTail.js';

/**
 * REAL-MONEY trading of the window engine's strong decisions (the owner's
 * decision of 2026-12-15: live from Monday 2027-01-04), and its rehearsal on
 * the paper account. See liveExecutor.ts for every lock. In short, nothing is
 * sent to the live account unless ALL of these hold:
 *   - the live IB Gateway's "Read-Only API" box is unticked (the owner, in the gateway window);
 *   - data/ibkr-live/ARMED.json exists, is in date, and was written by `--arm` while
 *     the same account was logged in (the owner types the arming phrase);
 *   - data/ibkr-live/STOP does not exist;
 *   - the decision is inside the arming file's markets and limits.
 *
 *   pnpm ibkr:live                  live: waits (no connection) until armed, then trades the strong streams
 *   pnpm ibkr:live --rehearsal      the same program on the PAPER gateway and account (port 4002)
 *   pnpm ibkr:live --arm            write the arming file: asks the dates and limits; live needs a
 *                                   terminal and the phrase typed by hand   (--rehearsal --yes: defaults)
 *   pnpm ibkr:live --disarm         delete the arming file (nothing more is sent)
 *   pnpm ibkr:live --status         the arming, the limits and what has been bought and settled
 *   pnpm ibkr:live --check          connect, verify the account, and ask IBKR for a WHAT-IF preview of one
 *                                   CAC 40 option buy (permissions, commission): nothing is placed
 *   pnpm ibkr:live --dry            no connection: write the orders it would send
 * (each also with --rehearsal)
 *
 * Stop at once: touch data/ibkr-live/STOP (no new orders, open ones cancelled); delete it to resume.
 * Records: data/ibkr-live/<date>/<stream>.jsonl (rehearsal: data/ibkr-live-rehearsal/...).
 * Env: IBKR_HOST (127.0.0.1), IBKR_LIVE_PORT (4001), IBKR_LIVE_CLIENT_ID (41), IBKR_PAPER_PORT (4002),
 *      IBKR_REHEARSAL_CLIENT_ID (33), IBKR_SHADOW_DIR (data/ibkr-shadow), IBKR_LIVE_DIR, IBKR_LIVE_TIF (IOC), LOG_LEVEL.
 * Exit code 3: the session is not the armed account (the service does not restart then).
 * IBKR data: for this machine only, never publish the records.
 */

const argv = process.argv.slice(2);
const has = (flag: string): boolean => argv.includes(`--${flag}`);
const opt = (name: string, dflt: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};
const mode: LiveMode = has('rehearsal') ? 'rehearsal' : 'live';
const base = mode === 'live' ? DEFAULT_LIVE_CONFIG : DEFAULT_REHEARSAL_CONFIG;
const host = process.env['IBKR_HOST']?.trim() || '127.0.0.1';
const port = Number(opt('port', (mode === 'live' ? process.env['IBKR_LIVE_PORT'] : process.env['IBKR_PAPER_PORT'])?.trim() || String(base.port)));
const clientId = Number(opt('client-id', (mode === 'live' ? process.env['IBKR_LIVE_CLIENT_ID'] : process.env['IBKR_REHEARSAL_CLIENT_ID'])?.trim() || String(base.clientId)));
const shadowDir = process.env['IBKR_SHADOW_DIR']?.trim() || join('data', 'ibkr-shadow');
const dir = process.env['IBKR_LIVE_DIR']?.trim() || join('data', mode === 'live' ? 'ibkr-live' : 'ibkr-live-rehearsal');
const armFile = join(dir, 'ARMED.json');
const stopFile = join(dir, 'STOP');
const tif = (process.env['IBKR_LIVE_TIF']?.trim() || base.tif || 'IOC') as 'IOC' | 'DAY';
const log = createLog((process.env['LOG_LEVEL'] as LogLevel | undefined) ?? 'info', mode === 'live' ? 'ibkr-live' : 'ibkr-rehearsal');
const today = (): string => parisFields(Date.now()).date;
const NAME = mode === 'live' ? 'LIVE (real money)' : 'REHEARSAL (paper account)';
const f2 = (x: number): string => (Number.isFinite(x) ? x.toFixed(2) : '-');

function write(rec: ExecRecord): void {
  const d = join(dir, rec.date);
  mkdirSync(d, { recursive: true });
  appendFileSync(join(d, `${rec.stream}.jsonl`), `${JSON.stringify(rec)}\n`);
}

function readJsonl<T>(file: string): T[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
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

/** Every record this executor ever wrote, oldest day first. */
function allRecords(): ExecRecord[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
    .flatMap((d) =>
      readdirSync(join(dir, d))
        .filter((f) => f.endsWith('.jsonl'))
        .sort()
        .flatMap((f) => readJsonl<ExecRecord>(join(dir, d, f)))
        .sort((a, b) => a.wall - b.wall),
    );
}

/** The arming file as it is now (re-read at most once a second). */
let armCache: { at: number; value: ReturnType<typeof parseArming> } | undefined;
function readArming(): ReturnType<typeof parseArming> {
  const now = Date.now();
  if (armCache && now - armCache.at < 1_000) return armCache.value;
  const value: ReturnType<typeof parseArming> = existsSync(armFile) ? parseArming(readFileSync(armFile, 'utf8'), mode) : { ok: false, why: `no arming file (${armFile})` };
  armCache = { at: now, value };
  return value;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Events = { on(event: string, listener: (...args: any[]) => void): void };
const QUIET = [2104, 2106, 2107, 2108, 2119, 2158, 10167, 10197];

/** Which single account the gateway session manages, checked against the mode. Never prints the number. */
async function sessionAccount(id: number): Promise<{ ok: true; account: string } | { ok: false; why: string }> {
  const api = new IBApi({ host, port });
  const ev = api as unknown as Events;
  try {
    return await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, why: `no answer from a gateway on ${host}:${port} within 30 s (is the ${mode === 'live' ? 'live' : 'PAPER'} IB Gateway running and logged in?)` }), 30_000);
      ev.on('managedAccounts', (list: string) => {
        clearTimeout(timer);
        const accounts = String(list).split(',').map((a) => a.trim()).filter(Boolean);
        const right = mode === 'live' ? isLiveAccount : isPaperAccount;
        if (accounts.length !== 1 || !right(accounts[0]!)) resolve({ ok: false, why: `the session's accounts ${JSON.stringify(accounts.map(maskAccount))} (digits masked) are not one ${mode === 'live' ? 'live (U + digits)' : 'paper (DU...)'} account` });
        else resolve({ ok: true, account: accounts[0]! });
      });
      ev.on('error', (...args: unknown[]) => {
        const code = Number(args[1] ?? 0);
        if (code === 502 || code === 504) {
          clearTimeout(timer);
          resolve({ ok: false, why: `no gateway on ${host}:${port}` });
        }
      });
      api.connect(id);
    });
  } finally {
    api.disconnect();
  }
}

/** The Friday of the week a date is in (the following Friday for a weekend). */
function fridayOf(date: string): string {
  const mon = Date.parse(`${mondayOf(date)}T00:00:00Z`);
  const fri = new Date(mon + 4 * 86_400_000).toISOString().slice(0, 10);
  return fri >= date ? fri : new Date(mon + 11 * 86_400_000).toISOString().slice(0, 10);
}

async function runArm(): Promise<number> {
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const yes = has('yes');
  if (mode === 'live' && (!interactive || yes)) {
    console.log('ARM REFUSED: arming real money needs a terminal with the owner at it (no --yes, no piped input).');
    return 2;
  }
  if (mode === 'rehearsal' && !interactive && !yes) {
    console.log('Rehearsal arming without a terminal: add --yes to take the defaults.');
    return 2;
  }
  if (!(mode === 'live' ? LIVE_PORTS : PAPER_PORTS).has(port)) {
    console.log(`Port ${port} is not a ${mode === 'live' ? 'live' : 'paper'} port. Refusing.`);
    return 3;
  }
  console.log(`ARMING ${NAME}`);
  const acct = await sessionAccount(clientId + 1);
  if (!acct.ok) {
    console.log(`ARM FAILED: ${acct.why}`);
    return 1;
  }
  console.log(`  gateway on port ${port}: one ${mode === 'live' ? 'LIVE' : 'paper'} account, ${maskAccount(acct.account)} (number not shown or stored)`);
  const rl = interactive && !yes ? createInterface({ input: process.stdin, output: process.stdout }) : undefined;
  const ask = async (q: string, dflt: string): Promise<string> => {
    if (!rl) return dflt;
    const a = (await rl.question(`  ${q} [${dflt}]: `)).trim();
    return a || dflt;
  };
  try {
    const from = await ask('First day it may trade (YYYY-MM-DD)', opt('from', today()));
    const to = await ask('Last day it may trade (YYYY-MM-DD)', opt('to', fridayOf(from)));
    const perTrade = Number(await ask('Most cash for one trade or one pair, EUR', opt('per-trade', '300')));
    const perDay = Number(await ask('Most cash in one day, EUR', opt('per-day', '300')));
    // IBKR switches live market data off below USD 500 of equity: with about GBP 500 in the
    // account, a loss much over EUR 100 would leave the recorders (and so the engine) blind.
    const week = Number(await ask('Stop for the week after losing, EUR', opt('week-loss', '100')));
    const total = Number(await ask('Stop for good (until re-armed) after losing in total, EUR (keep equity over USD 500)', opt('total-loss', '100')));
    const lots = Number(await ask('Most contracts per order (1 = smallest; more only when on offer and within every limit above)', opt('lots', '1')));
    const markets = (await ask('Markets: cac40, aex or both', opt('markets', 'both'))).toLowerCase();
    const streams = Object.keys(LIVE_MARKETS).filter((s) => markets === 'both' || s.includes(markets));
    const arming: LiveArming = {
      version: 1,
      mode,
      phrase: mode === 'live' ? LIVE_PHRASE : REHEARSAL_PHRASE,
      armedAt: new Date().toISOString(),
      validFrom: from,
      validTo: to,
      streams,
      reasons: ['arbitrage', 'model'],
      maxPremiumEurPerTrade: perTrade,
      maxPremiumEurPerDay: perDay,
      maxLossEurPerWeek: week,
      maxLossEurTotal: total,
      ...(lots !== 1 ? { maxLots: lots } : {}),
      accountPin: accountPin(acct.account),
    };
    const checked = parseArming(JSON.stringify(arming), mode);
    if (!checked.ok) {
      console.log(`ARM FAILED: ${checked.why}`);
      return 1;
    }
    console.log(`\n  ${NAME}: ${streams.join(', ')} from ${from} to ${to}`);
    console.log(`  ${lots === 1 ? '1 contract' : `up to ${lots} contracts`} per order; at most EUR ${perTrade} per trade and EUR ${perDay} per day;`);
    console.log(`  stops for the week after a net loss of EUR ${week}, and for good after EUR ${total}.`);
    if (mode === 'live') {
      console.log('\n  This lets the program place REAL orders with REAL money, within those limits,');
      console.log('  once "Read-Only API" is unticked in the live gateway. To disarm: pnpm ibkr:live --disarm');
      const typed = (await rl!.question(`\n  Type exactly  ${LIVE_PHRASE}  to arm: `)).trim();
      if (typed !== LIVE_PHRASE) {
        console.log('NOT ARMED: the phrase did not match. Nothing was written.');
        return 1;
      }
    }
    mkdirSync(dir, { recursive: true });
    writeFileSync(armFile, `${JSON.stringify(arming, null, 2)}\n`, { mode: 0o600 });
    console.log(`\nARMED: ${armFile} written.`);
    return 0;
  } finally {
    rl?.close();
  }
}

function runStatus(): void {
  const a = readArming();
  console.log(`${NAME}`);
  if (!a.ok) console.log(`  NOT ARMED: ${a.why}`);
  else {
    const x = a.arming;
    const t = today();
    console.log(`  armed ${x.armedAt} for ${x.validFrom} .. ${x.validTo}${t < x.validFrom ? ' (not started yet)' : t > x.validTo ? ' (RUN OUT)' : ' (in date)'}`);
    console.log(`  markets ${x.streams.join(', ')}; decisions ${x.reasons.join(', ')}`);
    console.log(`  limits: ${(x.maxLots ?? 1) === 1 ? '1 contract' : `up to ${x.maxLots} contracts`} per order; EUR ${x.maxPremiumEurPerTrade} per trade, ${x.maxPremiumEurPerDay} per day; stop after losing EUR ${x.maxLossEurPerWeek} in a week, ${x.maxLossEurTotal} in total`);
  }
  console.log(`  stop file: ${existsSync(stopFile) ? 'PRESENT (nothing is sent)' : 'absent'}`);
  const ex = new LiveExecutor(mode, undefined, () => {}, () => Date.now(), createLog('silent'), { ...base, dry: true }, readArming);
  ex.restoreAll(allRecords());
  const days = ex.ledger.allDays().filter((d) => d.fills.length);
  if (!days.length) console.log('  no fills yet');
  let total = 0;
  for (const d of days) {
    const cost = ex.ledger.premiumEur(d);
    total += d.settled?.pnlEur ?? 0;
    console.log(`  ${d.date} ${d.stream}: ${d.fills.map((f) => `${f.right}${f.strike}@${f2(f.price)}`).join(', ')}; paid EUR ${f2(cost)} + ${f2(d.commissionEur)} commission; ${d.settled ? `settled at ${f2(d.settled.edsp)}: EUR ${d.settled.pnlEur >= 0 ? '+' : ''}${f2(d.settled.pnlEur)}` : 'NOT SETTLED YET (counted as lost until it is)'}`);
  }
  if (days.length) console.log(`  settled result so far: EUR ${total >= 0 ? '+' : ''}${f2(total)}`);
  const room = ex.lossRoom();
  if (room) console.log(`  room left before it stops: EUR ${f2(room.week)} this week, EUR ${f2(room.total)} in total`);
}

/** The CAC 40 expiry the recorder tracks now (from its log), for the what-if check. */
function cacExpiry(): string | undefined {
  const file = join('logs', 'ibkr-record.log');
  if (!existsSync(file)) return undefined;
  return [...readFileSync(file, 'utf8').slice(-200_000).matchAll(/"expiry":"(\d{8})"/g)].at(-1)?.[1];
}

/** Connect, verify the account and get IBKR's what-if preview of one CAC 40 option buy. Places nothing. */
async function runCheck(): Promise<number> {
  const expiry = opt('expiry', cacExpiry() ?? '');
  if (!/^\d{8}$/.test(expiry)) {
    console.log('CHECK FAILED: no CAC 40 expiry known (run the recorder, or pass --expiry YYYYMMDD)');
    return 1;
  }
  const armed = readArming();
  const api = new IBApi({ host, port });
  const ev = api as unknown as Events;
  const code = await new Promise<number>((resolve) => {
    let account: string | undefined;
    let orderId: number | undefined;
    const done = (c: number, msg: string) => {
      console.log(msg);
      clearTimeout(timer);
      resolve(c);
    };
    const timer = setTimeout(() => done(1, `CHECK FAILED: no answer within 40 s (is the ${mode === 'live' ? 'live' : 'PAPER'} gateway running and logged in, API port ${port}?)`), 40_000);
    const calls: Array<{ conId: number; strike: number; localSymbol: string; minTick: number }> = [];
    ev.on('managedAccounts', (list: string) => {
      const accounts = String(list).split(',').map((a) => a.trim()).filter(Boolean);
      const right = mode === 'live' ? isLiveAccount : isPaperAccount;
      if (accounts.length !== 1 || !right(accounts[0]!)) return done(3, `CHECK REFUSED: the session's accounts ${JSON.stringify(accounts.map(maskAccount))} (digits masked) are not one ${mode} account. Nothing was sent.`);
      if (armed.ok && accountPin(accounts[0]!) !== armed.arming.accountPin) return done(3, 'CHECK REFUSED: this is not the account the arming file was written for. Nothing was sent.');
      account = accounts[0];
      console.log(`  ${mode} account ${maskAccount(account!)} verified${armed.ok ? ' against the arming file' : ' (not armed: type only)'}`);
    });
    ev.on('nextValidId', (id: number) => {
      orderId = Number(id);
      console.log(`  connected on port ${port}; asking for ${expiry} CAC 40 calls`);
      api.reqContractDetails(9001, { symbol: 'CAC40', secType: 'OPT' as never, exchange: 'MONEP', currency: 'EUR', lastTradeDateOrContractMonth: expiry, right: 'C' as never });
    });
    ev.on('contractDetails', (reqId: number, d: { contract: { conId: number; strike: number; localSymbol: string }; minTick: number }) => {
      if (reqId === 9001) calls.push({ conId: d.contract.conId, strike: d.contract.strike, localSymbol: d.contract.localSymbol, minTick: d.minTick });
    });
    ev.on('contractDetailsEnd', (reqId: number) => {
      if (reqId !== 9001) return;
      if (!account) return done(1, 'CHECK FAILED: the gateway did not say which account it manages');
      // The highest strike: the cheapest call there is.
      const c = calls.sort((a, b) => b.strike - a.strike)[0];
      if (!c) return done(1, `CHECK FAILED: no CAC 40 calls expiring ${expiry} found`);
      console.log(`  what-if: BUY 1 ${c.localSymbol} limit ${c.minTick}, ${tif} (preview only: IBKR does not place what-if orders)`);
      api.placeOrder(orderId!, { conId: c.conId, exchange: 'MONEP' }, {
        action: 'BUY' as never,
        orderType: 'LMT' as never,
        totalQuantity: 1,
        lmtPrice: c.minTick,
        tif: tif as never,
        transmit: true,
        whatIf: true,
        account,
        orderRef: 'window-live check',
      });
    });
    ev.on('openOrder', (id: number, _c: unknown, _o: unknown, st: { commission?: number; minCommission?: number; maxCommission?: number; commissionCurrency?: string; warningText?: string }) => {
      if (id !== orderId) return;
      const big = (x: number | undefined) => (x === undefined || !Number.isFinite(x) || Math.abs(x) > 1e300 ? '-' : x.toFixed(2));
      done(0, `CHECK PASSED: IBKR accepted the what-if ${tif} order on the ${mode} account.\n  commission ${big(st.commission)} (min ${big(st.minCommission)}, max ${big(st.maxCommission)}) ${st.commissionCurrency ?? ''}${st.warningText ? `\n  warning: ${st.warningText}` : ''}`);
    });
    ev.on('error', (...args: unknown[]) => {
      const [a0, a1, a2] = args;
      const c = Number(a1 ?? 0);
      const reqId = a0 instanceof Error ? Number(a2 ?? -1) : Number(a0);
      const msg = a0 instanceof Error ? a0.message : String(a2 ?? '');
      if (QUIET.includes(c)) return;
      console.log(`  ibError ${c} (req ${reqId}): ${msg.slice(0, 200)}`);
      if (reqId === orderId)
        done(
          1,
          /read-only/i.test(msg)
            ? `CHECK: the ${mode} gateway's API is READ-ONLY, so no order can be placed${mode === 'live' ? ' (this is the lock the owner opens himself: Configure > Settings > API > Settings, untick "Read-Only API")' : ''}.`
            : `CHECK FAILED: IBKR refused the what-if order (code ${c}). Trading permissions for French index options? Order type ${tif}?`,
        );
      if (c === 502 || c === 504) done(1, `CHECK FAILED: no gateway on ${host}:${port}`);
    });
    api.connect(clientId + 2);
  });
  api.disconnect();
  return code;
}

async function main(): Promise<void> {
  if (has('arm')) {
    const code = await runArm();
    setTimeout(() => process.exit(code), 300);
    return;
  }
  if (has('disarm')) {
    if (existsSync(armFile)) rmSync(armFile);
    console.log(`${NAME}: disarmed (${armFile} removed). Nothing will be sent.`);
    return;
  }
  if (has('status')) return runStatus();
  if (!(mode === 'live' ? LIVE_PORTS : PAPER_PORTS).has(port)) {
    console.error(`Port ${port} is not a ${mode === 'live' ? 'live' : 'paper'}-trading port. Refusing.`);
    process.exit(3);
  }
  if (has('check')) {
    const code = await runCheck();
    setTimeout(() => process.exit(code), 300);
    return;
  }

  const dry = has('dry');
  const streams = Object.keys(LIVE_MARKETS);
  log.info(`${NAME} executor up: ${dry ? 'DRY RUN (nothing sent)' : `gateway ${host}:${port}, client ${clientId}, ${tif} orders`}; following ${streams.join(', ')} in ${shadowDir}; arming file ${armFile}; stop file ${stopFile}`);

  // Not armed: wait without even connecting. Checked every 5 s.
  let waited = false;
  while (!dry && !readArming().ok) {
    if (!waited) {
      const a = readArming();
      log.info(`NOT ARMED (${a.ok ? '' : a.why}): waiting, no connection, nothing can be sent`);
      process.stdout.write(`${mode} NOT ARMED | waiting for ${armFile}\n`);
      waited = true;
    }
    await new Promise((r) => setTimeout(r, 5_000));
  }

  const api = dry ? undefined : (new IBApi({ host, port }) as unknown as ExecutorApiLike);
  const ex = new LiveExecutor(mode, api, write, () => Date.now(), log, { ...base, port, clientId, dry, tif }, readArming, () => existsSync(stopFile));
  ex.restoreAll(allRecords());
  const tail = new ShadowTail(shadowDir, streams);
  tail.prime(today());
  ex.start();

  /** Days with fills and no settlement yet: look for the engine's result in the shadow files. */
  const settleFromShadow = (): void => {
    for (const d of ex.ledger.unsettled()) {
      const result = readJsonl<EngineRecord>(join(shadowDir, d.date, `${d.stream}.jsonl`)).find((r): r is Extract<EngineRecord, { kind: 'result' }> => r.kind === 'result');
      if (result?.edsp !== undefined) ex.onResult(d.stream, d.date, result.edsp);
    }
  };
  settleFromShadow();

  const poll = setInterval(() => {
    try {
      for (const { stream, rec } of tail.poll(today())) {
        if (rec.kind === 'result') ex.onResult(stream, rec.date, rec.edsp);
        else ex.onDecision(stream, rec);
      }
      ex.tick();
    } catch (err) {
      log.error('Poll failed', { error: String(err) });
    }
  }, 50);
  const status = setInterval(() => {
    try {
      settleFromShadow();
    } catch (err) {
      log.error('Settlement catch-up failed', { error: String(err) });
    }
    process.stdout.write(`${ex.statusLine()}\n`);
  }, 60_000);
  process.stdout.write(`${ex.statusLine()}\n`);
  // Not the armed account: stop for good (exit 3 = the service does not restart).
  const refusal = setInterval(() => {
    if (ex.isRefused) void shutdown('refused: not the armed account', 3);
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
