/**
 * How much was on offer at each buy signal: the question behind "could this
 * make more with more than one contract?". Read-only: no orders, nothing sent.
 *
 * For every recorded expiry day it replays the IBKR recording through the
 * window engine (the same code and profile as the live shadow) and, for each
 * decision the engine made, looks the option up in the recorded quotes:
 *   - contracts on offer at the decided ask when the decision was made;
 *   - how long that ask stayed on offer at that price or better (the time an
 *     order had to arrive in);
 *   - what one contract made at the settlement, and what the decision would
 *     have made at up to N contracts (--lots, default 3) and at everything on
 *     offer. An arbitrage pair counts as one decision: both legs, as many
 *     contracts as BOTH had on offer.
 *
 * It is an upper bound, not a forecast: it assumes every contract shown would
 * have filled at the shown price, which only live orders can prove, and a few
 * days are far too few to tell an edge from luck.
 *
 * Usage: tsx scripts/euronext-signal-capacity.ts [--date YYYY-MM-DD] [--symbol CAC40|EOE|both] [--profile strong|default|both] [--lots 3]
 * Without --date: every day under data/ibkr/ that has a recording.
 * IBKR market data: for this machine only, never publish the output.
 */
import { createReadStream, existsSync, readdirSync } from 'node:fs';
import { constants as zlibConstants, createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { AEX_SETTLEMENT, CAC40_DAILY_SETTLEMENT } from '../src/deribit/model/settlementPricing.js';
import { parisTime } from '../src/euronext/calendar.js';
import { officialEdsp } from '../src/euronext/officialEdsp.js';
import {
  AEX_ENGINE_DEFAULTS,
  AEX_STRONG_DEFAULTS,
  CAC40_ENGINE_DEFAULTS,
  CAC40_STRONG_DEFAULTS,
  WindowEngine,
  tradePnlEur,
  type EngineRecord,
  type WindowEngineConfig,
} from '../src/euronext/windowEngine.js';
import type { IbkrEvent } from '../src/ibkr/types.js';

const argv = process.argv.slice(2);
const opt = (name: string, dflt: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};
const onlyDate = opt('date', '');
const symbols = opt('symbol', 'both') === 'both' ? ['CAC40', 'EOE'] : [opt('symbol', 'both')];
const profiles = opt('profile', 'both') === 'both' ? ['default', 'strong'] : [opt('profile', 'both')];
const LOTS = Math.max(1, Math.floor(Number(opt('lots', '3'))));
const root = join('data', 'ibkr');

const f2 = (x: number): string => (Number.isFinite(x) ? x.toFixed(2) : '-');
const f0 = (x: number): string => (Number.isFinite(x) ? x.toFixed(0) : '-');
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const hms = (t: number): string => new Date(t).toISOString().slice(11, 19);

type Trade = Extract<EngineRecord, { kind: 'trade' }>;
/** One option's ask as it changed: [time, ask, contracts on offer]. */
type AskLine = Array<[number, number, number]>;

interface Decision {
  t: number;
  label: string;
  reason: string;
  legs: Trade[];
  /** Contracts on offer on every leg when the engine decided. */
  onOffer: number;
  /** Seconds every leg stayed on offer at its decided ask or better (to the expiry at most). */
  lifeSec: number;
  /** One contract of each leg, settled (EUR, with fees). */
  pnl1: number;
}

function config(symbol: string, profile: string): WindowEngineConfig {
  const strong = profile === 'strong';
  return {
    ...(symbol === 'EOE' ? (strong ? AEX_STRONG_DEFAULTS : AEX_ENGINE_DEFAULTS) : strong ? CAC40_STRONG_DEFAULTS : CAC40_ENGINE_DEFAULTS),
    rule: symbol === 'EOE' ? AEX_SETTLEMENT : CAC40_DAILY_SETTLEMENT,
  };
}

/** How long, from `t`, the ask stayed at `ask` or better with something on offer (ms; up to `end`). */
function lifetimeMs(line: AskLine | undefined, t: number, ask: number, end: number): number {
  if (!line) return NaN;
  for (const [at, a, size] of line) {
    if (at <= t) continue;
    if (at >= end) break;
    if (!(a > 0) || a > ask + 1e-9 || !(size >= 1)) return at - t;
  }
  return Math.max(0, end - t);
}

async function day(date: string, symbol: string, profile: string): Promise<{ decisions: Decision[]; edsp: number | undefined; mult: number; fee: number } | undefined> {
  const file = join(root, date, symbol === 'EOE' ? 'ibkr-aex.jsonl.gz' : 'ibkr-cac40.jsonl.gz');
  if (!existsSync(file)) return undefined;
  const cfg = config(symbol, profile);
  const records: EngineRecord[] = [];
  const engine = new WindowEngine(symbol, cfg, (r) => records.push(r));
  const asks = new Map<number, AskLine>();
  const state = new Map<number, { ask: number; size: number }>();
  const note = (conId: number, recv: number, ask: number | undefined, size: number | undefined): void => {
    const s = state.get(conId) ?? { ask: -1, size: 0 };
    if (ask !== undefined) s.ask = ask;
    if (size !== undefined) s.size = size;
    state.set(conId, s);
    let line = asks.get(conId);
    if (!line) asks.set(conId, (line = []));
    line.push([recv, s.ask, s.size]);
  };
  let last = 0;
  // The recorder keeps today's file open: read up to the last flushed block instead of failing at the missing end.
  const rl = createInterface({ input: createReadStream(file).pipe(createGunzip({ finishFlush: zlibConstants.Z_SYNC_FLUSH })) });
  for await (const text of rl) {
    let ev: IbkrEvent;
    try {
      ev = JSON.parse(text) as IbkrEvent;
    } catch {
      continue;
    }
    if (ev.type === 'tick' && (ev.f === 'ASK' || ev.f === 'ASK_SIZE')) note(ev.conId, ev.recv, ev.f === 'ASK' ? ev.v : undefined, ev.f === 'ASK_SIZE' ? ev.v : undefined);
    else if (ev.type === 'snapshot') note(ev.conId, ev.recv, ev.fields['ASK'], ev.fields['ASK_SIZE']);
    engine.onEvent(ev);
    last = ev.recv;
  }
  engine.advance(last);
  const result = records.find((r): r is Extract<EngineRecord, { kind: 'result' }> => r.kind === 'result' && r.date === date);
  const edsp = officialEdsp(symbol, date) ?? result?.edsp;
  const mult = result?.multiplier ?? (symbol === 'EOE' ? 100 : 10);
  const fee = cfg.feePerLotEur;
  const expiry = parisTime(date, 16, 0);
  const trades = records.filter((r): r is Trade => r.kind === 'trade' && r.date === date);
  // An arbitrage pair is two trade records of the same step: one decision.
  const groups = new Map<string, Trade[]>();
  for (const tr of trades) {
    const key = tr.reason === 'arbitrage' ? `pair:${tr.t}` : `one:${tr.t}:${tr.conId}`;
    groups.set(key, [...(groups.get(key) ?? []), tr]);
  }
  const decisions: Decision[] = [...groups.values()].map((legs) => ({
    t: legs[0]!.t,
    label: legs.map((l) => `${l.right}${l.strike} at ${f2(l.ask)}`).join(' + '),
    reason: legs[0]!.reason,
    legs,
    onOffer: Math.max(0, Math.min(...legs.map((l) => Math.floor(l.askSize)))),
    lifeSec: Math.min(...legs.map((l) => lifetimeMs(asks.get(l.conId), l.t, l.ask, expiry))) / 1000,
    pnl1: edsp === undefined ? NaN : sum(legs.map((l) => tradePnlEur(l, edsp, mult, fee))),
  }));
  return { decisions: decisions.sort((a, b) => a.t - b.t), edsp, mult, fee };
}

async function main(): Promise<void> {
  if (!existsSync(root)) throw new Error(`no recordings in ${root}`);
  const dates = onlyDate ? [onlyDate] : readdirSync(root).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  console.log(`Contracts on offer at the engine's buy decisions (recordings in ${root}); "up to ${LOTS}" = at most ${LOTS} contracts, never more than on offer`);
  console.log('An upper bound: it assumes every contract shown would have filled at the shown price.\n');
  for (const profile of profiles) {
    const tot = { days: 0, decisions: 0, one: 0, capped: 0, all: 0, offered: [] as number[], life: [] as number[] };
    console.log(`=== ${profile === 'strong' ? 'STRONG profile (what real money may act on)' : 'default profile (the wider shadow)'} ===`);
    console.log('date        market  time UTC  decision                              on offer  stayed s   1 contract   up to ' + String(LOTS).padEnd(3) + '  all on offer');
    for (const date of dates) {
      for (const symbol of symbols) {
        const d = await day(date, symbol, profile);
        if (!d || d.edsp === undefined) continue;
        tot.days++;
        if (!d.decisions.length) {
          console.log(`${date}  ${symbol.padEnd(6)}  -         no decision`);
          continue;
        }
        for (const x of d.decisions) {
          const capped = x.pnl1 * Math.min(LOTS, Math.max(1, x.onOffer));
          const all = x.pnl1 * Math.max(1, x.onOffer);
          tot.decisions++;
          tot.one += x.pnl1;
          tot.capped += capped;
          tot.all += all;
          tot.offered.push(x.onOffer);
          tot.life.push(x.lifeSec);
          console.log(
            `${date}  ${symbol.padEnd(6)}  ${hms(x.t)}  ${`${x.reason === 'arbitrage' ? 'pair ' : ''}${x.label}`.padEnd(36)}  ${String(x.onOffer).padStart(8)}  ${f0(x.lifeSec).padStart(8)}  ${f2(x.pnl1).padStart(11)}  ${f2(capped).padStart(9)}  ${f2(all).padStart(12)}`,
          );
        }
      }
    }
    const med = (xs: number[]): number => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? NaN;
    console.log(
      `total: ${tot.decisions} decisions on ${tot.days} market-days; EUR ${f2(tot.one)} at 1 contract, ${f2(tot.capped)} at up to ${LOTS}, ${f2(tot.all)} at all on offer; median on offer ${f0(med(tot.offered))}, median time on offer ${f0(med(tot.life))} s\n`,
    );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
