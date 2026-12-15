import { closeSync, createReadStream, openSync, readdirSync, readFileSync, readSync, statSync } from 'fs';
import { basename, join } from 'path';
import { StringDecoder } from 'string_decoder';
import { constants as zc, createGunzip, gunzipSync } from 'zlib';
import type { EngineEvent } from '../types.js';

/**
 * Reading recordings (`<dir>/<YYYY-MM-DD>/<stream>.jsonl[.gz]`) at any size.
 *
 * A day of one market is roughly 1 GB compressed and many GB of JSON, far more
 * than fits in a V8 string or the heap, so events are streamed: decompressed,
 * parsed and handed on in small batches, in receive-time order.
 *
 * Recordings are append-only gzip. Every recorder start appends a new gzip
 * member, and a crash leaves the previous member cut off without a trailer. A
 * plain gunzip then reads the next member's header as compressed data and
 * fails, losing the rest of the day. Each member is therefore located by its
 * header and decoded on its own: a damaged member costs only its own tail.
 */

/** Engine inputs. Everything else in a recording (e.g. `audit` lines) is ignored by replay. */
export const INPUT_TYPES: ReadonlySet<string> = new Set([
  'ref',
  'lead',
  'book',
  'bookDelta',
  'tickSize',
  'window',
  'strike',
  'resolution',
  'feedStatus',
  'volSeed',
]);

/**
 * Start of a gzip member as written by Node's zlib: magic 1f 8b, method 8
 * (deflate), no flags, zero mtime; then one "extra flags" byte that depends on
 * the compression level (0, or 2 for best, 4 for fastest). Eight fixed bytes
 * plus a 3-in-256 ninth: a false match inside compressed data is about a
 * 10^-21 event per byte.
 */
const GZIP_MEMBER_PREFIX = Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00]);
const GZIP_HEADER_LENGTH = GZIP_MEMBER_PREFIX.length + 1;
const isExtraFlags = (b: number): boolean => b === 0 || b === 2 || b === 4;

const isRecording = (p: string): boolean => p.endsWith('.jsonl') || p.endsWith('.jsonl.gz');

/** `btc-5m` for `.../2026-12-05/btc-5m.jsonl.gz`. */
export function streamName(path: string): string {
  return basename(path).replace(/\.jsonl(\.gz)?$/, '');
}

/**
 * Recording files under the given files/directories, grouped by stream and
 * sorted by path (date directories sort chronologically). One stream is one
 * asset and duration: reference prices carry no asset tag, so two streams must
 * never be replayed through the same engine.
 */
export function discoverRecordings(paths: string[]): Map<string, string[]> {
  const files: string[] = [];
  const walk = (p: string): void => {
    const st = statSync(p);
    if (st.isDirectory()) {
      for (const name of readdirSync(p).sort()) walk(join(p, name));
    } else if (isRecording(p)) {
      files.push(p);
    }
  };
  for (const p of paths) walk(p);
  const byStream = new Map<string, string[]>();
  for (const f of [...new Set(files)].sort()) {
    const name = streamName(f);
    let list = byStream.get(name);
    if (!list) {
      list = [];
      byStream.set(name, list);
    }
    list.push(f);
  }
  return byStream;
}

/** Byte offsets at which gzip members start (always includes 0 for a non-empty file). */
export function gzipMemberOffsets(path: string, scanBytes = 4 << 20): number[] {
  const size = statSync(path).size;
  if (size === 0) return [];
  const offsets: number[] = [0];
  const fd = openSync(path, 'r');
  try {
    const chunk = Buffer.allocUnsafe(Math.max(scanBytes, 2 * GZIP_HEADER_LENGTH));
    const overlap = GZIP_HEADER_LENGTH - 1;
    let pos = 0; // file offset of chunk[0]
    let carry = 0; // bytes kept from the previous read at the start of `chunk`
    for (;;) {
      const read = readSync(fd, chunk, carry, chunk.length - carry, pos + carry);
      if (read <= 0) break;
      const len = carry + read;
      let from = 0;
      for (;;) {
        const i = chunk.indexOf(GZIP_MEMBER_PREFIX, from);
        // A header cut off by the end of this read is found again after the overlap.
        if (i < 0 || i + GZIP_HEADER_LENGTH > len) break;
        const at = pos + i;
        if (at > 0 && isExtraFlags(chunk[i + GZIP_MEMBER_PREFIX.length]!) && offsets[offsets.length - 1] !== at) offsets.push(at);
        from = i + 1;
      }
      // Keep the tail so a header split across two reads is still found.
      const keep = Math.min(overlap, len);
      chunk.copy(chunk, 0, len - keep, len);
      pos += len - keep;
      carry = keep;
    }
  } finally {
    closeSync(fd);
  }
  return offsets;
}

export interface StreamStats {
  files: number;
  /** gzip members (one per recorder start per day). */
  members: number;
  /** Members that ended early or failed to decode (crash/kill); their readable prefix is still used. */
  damagedMembers: number;
  lines: number;
  /** Engine input events delivered (after the time filter). */
  events: number;
  /** Lines that were not valid JSON (normally only a torn last line after a crash). */
  badLines: number;
  /** Events moved into order by the reorder buffer (clock re-sync steps are a few ms). */
  reordered: number;
  /** Events older than anything the buffer could still fix; delivered late. Should be 0. */
  outOfOrder: number;
  firstRecv: number | undefined;
  lastRecv: number | undefined;
  byType: Record<string, number>;
}

export function newStreamStats(): StreamStats {
  return {
    files: 0,
    members: 0,
    damagedMembers: 0,
    lines: 0,
    events: 0,
    badLines: 0,
    reordered: 0,
    outOfOrder: 0,
    firstRecv: undefined,
    lastRecv: undefined,
    byType: {},
  };
}

/** Any recorded engine input: Up/Down events, Deribit events, ... */
export interface RecordedEvent {
  type: string;
  recv: number;
}

export interface StreamOptions {
  /** Event types to keep (default: the Up/Down engine's inputs). Other lines, e.g. `audit`, are skipped. */
  inputTypes?: ReadonlySet<string>;
  /** Only events with fromMs <= recv < toMs. */
  fromMs?: number;
  toMs?: number;
  /**
   * How far back (ms of receive time) a late event can still be put in order.
   * Recordings are written in arrival order; only clock re-syncs step back,
   * by milliseconds.
   */
  reorderWindowMs?: number;
  stats?: StreamStats;
}

function parseLines(text: string, out: RecordedEvent[], stats: StreamStats, types: ReadonlySet<string>): void {
  let from = 0;
  for (;;) {
    const nl = text.indexOf('\n', from);
    if (nl < 0) break;
    if (nl > from) parseLine(text.slice(from, nl), out, stats, types);
    from = nl + 1;
  }
}

const TYPE_PREFIX = '{"type":"';

function parseLine(line: string, out: RecordedEvent[], stats: StreamStats, types: ReadonlySet<string>): void {
  stats.lines++;
  // Recorders write the type first. A complete line of a type nobody asked for is skipped
  // without parsing (most of a Deribit day is books and leads); a torn line still goes
  // through JSON.parse below and is counted as bad.
  if (line.startsWith(TYPE_PREFIX) && line.endsWith('}')) {
    const end = line.indexOf('"', TYPE_PREFIX.length);
    if (end > 0 && !types.has(line.slice(TYPE_PREFIX.length, end))) return;
  }
  let o: { type?: unknown; recv?: unknown };
  try {
    o = JSON.parse(line) as { type?: unknown; recv?: unknown };
  } catch {
    stats.badLines++;
    return;
  }
  if (typeof o.type === 'string' && types.has(o.type) && typeof o.recv === 'number') out.push(o as RecordedEvent);
}

/** Parsed events of one file, in file order, a chunk at a time. */
async function* readFileEvents(path: string, stats: StreamStats, types: ReadonlySet<string>): AsyncGenerator<RecordedEvent[]> {
  stats.files++;
  if (!path.endsWith('.gz')) {
    stats.members++;
    yield* readMember(createReadStream(path, { highWaterMark: 1 << 20 }), stats, false, types);
    return;
  }
  const offsets = gzipMemberOffsets(path);
  const size = statSync(path).size;
  for (let m = 0; m < offsets.length; m++) {
    const start = offsets[m]!;
    const end = (offsets[m + 1] ?? size) - 1;
    stats.members++;
    const raw = createReadStream(path, { start, end, highWaterMark: 1 << 20 });
    // SYNC_FLUSH: a member cut off by a crash ends without an error.
    const gunzip = createGunzip({ finishFlush: zc.Z_SYNC_FLUSH, chunkSize: 1 << 20 });
    raw.on('error', (err) => gunzip.destroy(err));
    yield* readMember(raw.pipe(gunzip), stats, true, types);
  }
}

async function* readMember(
  input: AsyncIterable<Buffer | string>,
  stats: StreamStats,
  tolerant: boolean,
  types: ReadonlySet<string>,
): AsyncGenerator<RecordedEvent[]> {
  const decoder = new StringDecoder('utf8');
  let tail = '';
  try {
    for await (const chunk of input) {
      const text = tail + (typeof chunk === 'string' ? chunk : decoder.write(chunk));
      const cut = text.lastIndexOf('\n');
      if (cut < 0) {
        tail = text;
        continue;
      }
      const out: RecordedEvent[] = [];
      parseLines(text.slice(0, cut + 1), out, stats, types);
      tail = text.slice(cut + 1);
      if (out.length > 0) yield out;
    }
  } catch (err) {
    // A member written through a crash can end in bytes that are not valid
    // deflate data. Everything decoded before that point has been delivered.
    if (!tolerant || !isZlibDataError(err)) throw err;
    stats.damagedMembers++;
    return;
  }
  tail += decoder.end();
  if (tail.length > 0) {
    // No trailing newline: the member was cut mid-line, or the line is whole
    // and only the newline is missing. parseLine tells which.
    const out: RecordedEvent[] = [];
    const before = stats.badLines;
    parseLine(tail, out, stats, types);
    if (stats.badLines > before && tolerant) stats.damagedMembers++;
    if (out.length > 0) yield out;
  }
}

function isZlibDataError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === 'Z_DATA_ERROR' || code === 'Z_BUF_ERROR' || code === 'ERR_STREAM_PREMATURE_CLOSE';
}

/**
 * Bounded re-sorter for a stream that is already almost in order: events are
 * held back for `windowMs` of receive time so a slightly late one can be put
 * in place. Equal timestamps keep their arrival order (a stable sort).
 */
class ReorderBuffer {
  private buf: RecordedEvent[] = [];
  private head = 0;
  private maxRecv = -Infinity;
  private lastOut = -Infinity;

  constructor(
    private readonly windowMs: number,
    private readonly stats: StreamStats,
  ) {}

  push(ev: RecordedEvent): void {
    const buf = this.buf;
    const n = buf.length;
    if (n === this.head || ev.recv >= buf[n - 1]!.recv) {
      buf.push(ev);
    } else {
      let i = n;
      while (i > this.head && buf[i - 1]!.recv > ev.recv) i--;
      buf.splice(i, 0, ev);
      this.stats.reordered++;
    }
    if (ev.recv < this.lastOut) this.stats.outOfOrder++;
    if (ev.recv > this.maxRecv) this.maxRecv = ev.recv;
  }

  /** Move every event that can no longer be overtaken into `out`. */
  release(out: RecordedEvent[], all: boolean): void {
    const limit = all ? Infinity : this.maxRecv - this.windowMs;
    const buf = this.buf;
    while (this.head < buf.length && buf[this.head]!.recv <= limit) {
      const ev = buf[this.head++]!;
      if (ev.recv > this.lastOut) this.lastOut = ev.recv;
      out.push(ev);
    }
    if (this.head >= 8192 && this.head * 2 >= buf.length) {
      this.buf = buf.slice(this.head);
      this.head = 0;
    }
  }
}

/**
 * Events of ONE stream (files in chronological order) in receive-time order,
 * in batches. Memory use is independent of how much data there is.
 */
export async function* streamEvents<E extends RecordedEvent = EngineEvent>(files: string[], opts: StreamOptions = {}): AsyncGenerator<E[]> {
  const stats = opts.stats ?? newStreamStats();
  const types = opts.inputTypes ?? INPUT_TYPES;
  const from = opts.fromMs ?? -Infinity;
  const to = opts.toMs ?? Infinity;
  const reorder = new ReorderBuffer(opts.reorderWindowMs ?? 2000, stats);
  const deliver = (batch: RecordedEvent[]): E[] => {
    for (const ev of batch) {
      stats.events++;
      stats.byType[ev.type] = (stats.byType[ev.type] ?? 0) + 1;
      if (stats.firstRecv === undefined) stats.firstRecv = ev.recv;
      if (stats.lastRecv === undefined || ev.recv > stats.lastRecv) stats.lastRecv = ev.recv;
    }
    return batch as E[];
  };
  for (const file of files) {
    for await (const parsed of readFileEvents(file, stats, types)) {
      const out: RecordedEvent[] = [];
      for (const ev of parsed) {
        if (ev.recv < from || ev.recv >= to) continue;
        reorder.push(ev);
        // Released after every event, so the order never depends on where read chunks happen to end.
        reorder.release(out, false);
      }
      if (out.length > 0) yield deliver(out);
    }
  }
  const rest: RecordedEvent[] = [];
  reorder.release(rest, true);
  if (rest.length > 0) yield deliver(rest);
}

/**
 * Load recordings fully into memory, sorted by receive time. For small
 * sessions and tests only: use streamEvents for real recordings.
 */
export function loadEvents<E extends RecordedEvent = EngineEvent>(paths: string[], inputTypes: ReadonlySet<string> = INPUT_TYPES): E[] {
  const files: string[] = [];
  for (const list of discoverRecordings(paths).values()) files.push(...list);
  files.sort();
  const events: RecordedEvent[] = [];
  const stats = newStreamStats();
  for (const f of files) {
    if (!f.endsWith('.gz')) {
      parseLines(readFileSync(f, 'utf8') + '\n', events, stats, inputTypes);
      continue;
    }
    const raw = readFileSync(f);
    const offsets = gzipMemberOffsets(f);
    for (let m = 0; m < offsets.length; m++) {
      const member = raw.subarray(offsets[m]!, offsets[m + 1] ?? raw.length);
      let text: string;
      try {
        // SYNC_FLUSH tolerates a member cut off by a crash.
        text = gunzipSync(member, { finishFlush: zc.Z_SYNC_FLUSH }).toString('utf8');
      } catch (err) {
        if (!isZlibDataError(err)) throw err;
        continue;
      }
      parseLines(text + '\n', events, stats, inputTypes);
    }
  }
  // Stable sort keeps same-millisecond events in recorded order.
  return events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.recv - b.e.recv || a.i - b.i)
    .map((x) => x.e as E);
}
