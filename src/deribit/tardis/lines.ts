/**
 * Tardis.dev data-feed lines: `<ISO local timestamp, 28 chars> <raw exchange message>`.
 *
 * The timestamp is when Tardis.dev's recorder (London, for Deribit) received
 * the message, to 100 ns. An empty line marks a dropped exchange connection
 * (the recorder reconnected and resubscribed after it).
 */

export const TIMESTAMP_LENGTH = 28;

export interface TardisLine {
  /** Receive time, ms since the epoch (microsecond precision). */
  recv: number;
  /** Which request stream the line came from (see the importer's stream plan). */
  stream: number;
  /** Raw JSON message; undefined for a disconnect marker. */
  message: string | undefined;
  /** For a disconnect marker: when the next message of its slice arrived (the reconnect), if any. */
  nextRecv?: number;
}

/** `2024-12-01T07:30:00.2652712Z` -> ms since the epoch, keeping microseconds. */
export function parseTardisTimestamp(s: string): number {
  if (s.length !== TIMESTAMP_LENGTH || s[10] !== 'T' || s[19] !== '.' || s[27] !== 'Z') throw new Error(`bad Tardis timestamp: ${JSON.stringify(s.slice(0, 40))}`);
  const ms = Date.parse(`${s.slice(0, 23)}Z`);
  const micros = Number(s.slice(23, 26));
  if (!Number.isFinite(ms) || !Number.isFinite(micros)) throw new Error(`bad Tardis timestamp: ${s}`);
  return ms + micros / 1000;
}

/** Inverse of parseTardisTimestamp (used by tests and fixtures). */
export function formatTardisTimestamp(ms: number): string {
  const total = Math.round(ms * 1000);
  const whole = Math.floor(total / 1000);
  const micros = total - whole * 1000;
  return `${new Date(whole).toISOString().slice(0, 23)}${String(micros).padStart(3, '0')}0Z`;
}

/**
 * Split one response body into lines, in the order received. A disconnect
 * marker takes the time of the line before it (or `startMs` at the top): the
 * connection dropped at some point after that line, so books are in doubt
 * from then on. `nextRecv` keeps when the connection was back. Consecutive
 * markers count once.
 */
export function parseSlice(text: string, stream: number, startMs: number): TardisLine[] {
  const out: TardisLine[] = [];
  let last = startMs;
  let lastWasMarker = false;
  const raw = text.split('\n');
  // A body ends with a newline: the piece after it is not a line.
  if (raw.length > 0 && raw[raw.length - 1] === '') raw.pop();
  for (const line of raw) {
    if (line.length === 0 || line === '\r') {
      if (!lastWasMarker) out.push({ recv: last, stream, message: undefined });
      lastWasMarker = true;
      continue;
    }
    const recv = parseTardisTimestamp(line.slice(0, TIMESTAMP_LENGTH));
    out.push({ recv, stream, message: line.slice(TIMESTAMP_LENGTH + 1) });
    last = recv;
    lastWasMarker = false;
  }
  let next: number | undefined;
  for (let i = out.length - 1; i >= 0; i--) {
    const l = out[i]!;
    if (l.message !== undefined) next = l.recv;
    else if (next !== undefined) l.nextRecv = next;
  }
  return out;
}

/**
 * Merge per-stream line lists (each already in receive order) into one list
 * in receive order; ties keep stream order, then line order.
 */
export function mergeStreams(streams: TardisLine[][]): TardisLine[] {
  const all: { l: TardisLine; s: number; i: number }[] = [];
  streams.forEach((lines, s) => lines.forEach((l, i) => all.push({ l, s, i })));
  all.sort((a, b) => a.l.recv - b.l.recv || a.s - b.s || a.i - b.i);
  return all.map((x) => x.l);
}
