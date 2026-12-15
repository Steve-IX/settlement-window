/**
 * Minimal logger for the hot path. No winston, no config coupling:
 * one line per entry, written straight to stdout/stderr.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

export interface Log {
  debug(msg: string, meta?: Record<string, unknown>): void;
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
  child(component: string): Log;
}

export function createLog(level: LogLevel = 'info', component = 'main'): Log {
  const min = ORDER[level];
  const write = (lvl: Exclude<LogLevel, 'silent'>, msg: string, meta?: Record<string, unknown>) => {
    if (ORDER[lvl] < min) return;
    const ts = new Date().toISOString().slice(11, 23);
    const metaStr = meta && Object.keys(meta).length > 0 ? ` ${safeJson(meta)}` : '';
    const line = `${ts} ${lvl.toUpperCase().padEnd(5)} [${component}] ${msg}${metaStr}\n`;
    if (lvl === 'error' || lvl === 'warn') process.stderr.write(line);
    else process.stdout.write(line);
  };
  return {
    debug: (m, meta) => write('debug', m, meta),
    info: (m, meta) => write('info', m, meta),
    warn: (m, meta) => write('warn', m, meta),
    error: (m, meta) => write('error', m, meta),
    child: (c) => createLog(level, c),
  };
}

export const silentLog: Log = createLog('silent');

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v, (_k, val) => (typeof val === 'number' && !Number.isInteger(val) ? Number(val.toFixed(6)) : val));
  } catch {
    return '[unserializable]';
  }
}
