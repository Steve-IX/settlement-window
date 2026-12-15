import type { Log } from '../shared/core/log.js';
import type { EngineTrade } from '../euronext/windowEngine.js';
import { OrderExecutor, maskAccount, type ExecRecord, type ExecutorApiLike, type ExecutorConfig, type ExecutorPolicy, type MarketLimits } from './orderExecutor.js';
import type { Timers } from './recorder.js';

/**
 * PAPER-TRADING execution of the window engine's buy decisions (the owner's go:
 * 2026-12-11). The live recorders keep deciding in shadow mode and stay free of
 * order code; this separate process reads their decisions and sends them as
 * orders to IBKR's PAPER account through a second IB Gateway logged in in
 * "Paper Trading" mode (API port 4002). Nothing here can reach the live
 * account:
 *   - it only accepts a paper port (4002 gateway, 7497 TWS);
 *   - it sends nothing until IBKR has said which accounts the session manages
 *     and every one of them is a paper account ("DU..."); otherwise it refuses
 *     for good (the account number is never logged);
 *   - the live gateway's API stays read-only besides.
 * It trades as the live CASH account could: buy only, 1 lot, limit at the ask
 * the engine decided on (never higher, never a market order), with its own
 * caps on top of the engine's, unfilled orders cancelled after a few seconds,
 * and a stop file. Arbitrage pairs go whole or not at all. The order handling
 * itself is orderExecutor.ts, shared with the live executor.
 */

/** Ports a paper session listens on: IB Gateway paper 4002, TWS paper 7497. */
export const PAPER_PORTS: ReadonlySet<number> = new Set([4002, 7497]);
/**
 * IBKR paper accounts start with "DU": "DU" + digits, or "DU" + one letter + digits.
 * Live individual accounts start with "U". Anything else is refused.
 */
export const isPaperAccount = (id: string): boolean => /^DU[A-Z]?\d+$/.test(id.trim());
export { maskAccount };

export type PaperApiLike = ExecutorApiLike;
export type PaperMarketLimits = MarketLimits;
export type PaperConfig = ExecutorConfig;
export type PaperRecord = ExecRecord;

/** One paper account and nothing else. */
export const PAPER_POLICY: ExecutorPolicy = {
  name: 'paper',
  portKind: 'a paper-trading port',
  ports: PAPER_PORTS,
  account(accounts) {
    if (accounts.length === 1 && isPaperAccount(accounts[0]!)) return { ok: true, account: accounts[0]! };
    // A live account (or several, or none).
    const shape = JSON.stringify(accounts.map(maskAccount));
    return { ok: false, why: accounts.length === 1 ? `the session's account ${shape} is not a paper account (DU + digits, or DU + one letter + digits)` : `the session manages ${accounts.length} accounts ${shape}` };
  },
  refusedWhy: 'the session is not a paper account',
  orderRef: 'window-engine',
};

/** Caps per market: the engine's own (3 model buys + 2 arbitrage pairs, EUR 300) with the same asks. */
export const PAPER_MARKETS: Record<string, PaperMarketLimits> = {
  'ibkr-cac40': { exchange: 'MONEP', multiplier: 10, feePerLotEur: 1.23, maxAskPts: 30, maxOrdersPerDay: 7, maxPremiumEurPerDay: 300 },
  'ibkr-aex': { exchange: 'FTA', multiplier: 100, feePerLotEur: 2, maxAskPts: 3, maxOrdersPerDay: 7, maxPremiumEurPerDay: 300 },
};

export const DEFAULT_PAPER_CONFIG: PaperConfig = {
  port: 4002,
  clientId: 31,
  markets: PAPER_MARKETS,
  maxPremiumEurPerDayTotal: 600,
  maxOpenOrders: 4,
  maxDecisionAgeMs: 3_000,
  orderTtlMs: 10_000,
  firstOrderParisMin: 14 * 60 + 59,
  lastOrderSecBeforeExpiry: 20,
  pairWaitMs: 300,
  dry: false,
};

export class PaperExecutor extends OrderExecutor {
  constructor(
    api: PaperApiLike | undefined,
    write: (rec: PaperRecord) => void,
    now: () => number,
    log: Log,
    cfg: PaperConfig = DEFAULT_PAPER_CONFIG,
    /** True while the stop file exists: no new orders, open ones cancelled. */
    stopRequested: () => boolean = () => false,
    timers?: Timers,
  ) {
    super(PAPER_POLICY, api, write, now, log, cfg, stopRequested, timers);
  }
}

/** Re-exported for the main and tests: the engine's trade shape. */
export type { EngineTrade };
