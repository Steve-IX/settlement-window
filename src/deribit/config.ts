import { z } from 'zod';
import type { Currency } from './types.js';

const num = (def: number) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v.trim() === '') return def;
      const n = Number(v);
      if (!Number.isFinite(n)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `not a number: ${v}` });
        return z.NEVER;
      }
      return n;
    });

const str = (def: string) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === '' ? def : v.trim()));

const LEAD_SOURCES = ['coinbase', 'kraken', 'binance'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

const envSchema = z.object({
  DERIBIT_CURRENCY: str('BTC').transform((v, ctx) => {
    const c = v.toUpperCase();
    if (c !== 'BTC' && c !== 'ETH') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'DERIBIT_CURRENCY must be BTC or ETH' });
      return z.NEVER;
    }
    return c as Currency;
  }),
  DERIBIT_WS: str('wss://www.deribit.com/ws/api/v2'),
  DERIBIT_REST: str('https://www.deribit.com/api/v2'),
  DERIBIT_TRACK_EXPIRIES: num(2),
  DERIBIT_BOOK_INTERVAL: z.enum(['100ms', 'agg2']).optional().default('100ms'),
  DERIBIT_HEARTBEAT_SEC: num(15),
  DERIBIT_FULL_MARKS_SEC: num(60),
  DERIBIT_LEADS: str(LEAD_SOURCES.join(',')),
  DERIBIT_DATA_DIR: str('./data/deribit'),
  DERIBIT_STATUS_SEC: num(30),
  DERIBIT_RUN_SECONDS: num(0),
  DERIBIT_LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).optional().default('info'),
  UPDOWN_COINBASE_WS: str('wss://ws-feed.exchange.coinbase.com'),
  UPDOWN_BINANCE_WS: str('wss://data-stream.binance.vision/ws'),
});

export interface DeribitConfig {
  currency: Currency;
  /** Deribit price index, e.g. btc_usd. */
  index: string;
  wsUrl: string;
  restUrl: string;
  trackExpiries: number;
  bookInterval: '100ms' | 'agg2';
  heartbeatSec: number;
  fullMarksEveryMs: number;
  leads: LeadSource[];
  dataDir: string;
  statusIntervalMs: number;
  runSeconds: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  coinbaseWs: string;
  binanceWs: string;
}

export function loadDeribitConfig(env: NodeJS.ProcessEnv = process.env): DeribitConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid Deribit configuration: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  const e = parsed.data;
  const leads = e.DERIBIT_LEADS.split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s !== '' && s !== 'none');
  const unknown = leads.filter((s) => !(LEAD_SOURCES as readonly string[]).includes(s));
  const errors: string[] = [];
  if (unknown.length > 0) errors.push(`DERIBIT_LEADS: unknown source(s) ${unknown.join(', ')} (known: ${LEAD_SOURCES.join(', ')})`);
  if (!Number.isInteger(e.DERIBIT_TRACK_EXPIRIES) || e.DERIBIT_TRACK_EXPIRIES < 1 || e.DERIBIT_TRACK_EXPIRIES > 6) {
    errors.push('DERIBIT_TRACK_EXPIRIES must be a whole number from 1 to 6');
  }
  if (!Number.isInteger(e.DERIBIT_HEARTBEAT_SEC) || e.DERIBIT_HEARTBEAT_SEC < 10 || e.DERIBIT_HEARTBEAT_SEC > 300) {
    errors.push('DERIBIT_HEARTBEAT_SEC must be a whole number from 10 to 300 (Deribit rejects others)');
  }
  if (e.DERIBIT_FULL_MARKS_SEC < 1) errors.push('DERIBIT_FULL_MARKS_SEC must be >= 1');
  if (e.DERIBIT_RUN_SECONDS < 0) errors.push('DERIBIT_RUN_SECONDS must be >= 0');
  if (errors.length > 0) throw new Error(`Invalid Deribit configuration:\n - ${errors.join('\n - ')}`);
  return {
    currency: e.DERIBIT_CURRENCY,
    index: `${e.DERIBIT_CURRENCY.toLowerCase()}_usd`,
    wsUrl: e.DERIBIT_WS,
    restUrl: e.DERIBIT_REST,
    trackExpiries: e.DERIBIT_TRACK_EXPIRIES,
    bookInterval: e.DERIBIT_BOOK_INTERVAL,
    heartbeatSec: e.DERIBIT_HEARTBEAT_SEC,
    fullMarksEveryMs: e.DERIBIT_FULL_MARKS_SEC * 1000,
    leads: [...new Set(leads)] as LeadSource[],
    dataDir: e.DERIBIT_DATA_DIR,
    statusIntervalMs: e.DERIBIT_STATUS_SEC * 1000,
    runSeconds: e.DERIBIT_RUN_SECONDS,
    logLevel: e.DERIBIT_LOG_LEVEL,
    coinbaseWs: e.UPDOWN_COINBASE_WS,
    binanceWs: e.UPDOWN_BINANCE_WS,
  };
}
