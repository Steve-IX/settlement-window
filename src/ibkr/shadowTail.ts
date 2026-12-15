import { closeSync, existsSync, fstatSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import type { EngineRecord } from '../euronext/windowEngine.js';

/**
 * Follows the live shadow engine's decision files
 * (<dir>/<YYYY-MM-DD>/<stream>.jsonl, written by the recorders) and returns
 * the records appended since the last poll. What a file held when the tail
 * was primed is skipped: a restarted executor must not act on old decisions.
 */
export class ShadowTail {
  private readonly offsets = new Map<string, number>();
  private readonly partial = new Map<string, string>();

  constructor(
    private readonly dir: string,
    private readonly streams: string[],
  ) {}

  /** Skip everything already in today's files. */
  prime(date: string): void {
    for (const stream of this.streams) {
      const path = this.path(date, stream);
      if (existsSync(path)) this.offsets.set(path, this.size(path));
    }
  }

  poll(date: string): Array<{ stream: string; rec: EngineRecord & { wall?: number } }> {
    const out: Array<{ stream: string; rec: EngineRecord & { wall?: number } }> = [];
    for (const stream of this.streams) {
      const path = this.path(date, stream);
      if (!existsSync(path)) continue;
      const fd = openSync(path, 'r');
      try {
        const size = fstatSync(fd).size;
        let from = this.offsets.get(path) ?? 0;
        if (size < from) from = 0; // replaced or truncated: start over
        if (size === from) continue;
        const buf = Buffer.alloc(size - from);
        readSync(fd, buf, 0, buf.length, from);
        this.offsets.set(path, size);
        const text = (this.partial.get(path) ?? '') + buf.toString('utf8');
        const lines = text.split('\n');
        this.partial.set(path, lines.pop() ?? '');
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            out.push({ stream, rec: JSON.parse(line) as EngineRecord & { wall?: number } });
          } catch {
            // A line the recorder never finished: nothing to act on.
          }
        }
      } finally {
        closeSync(fd);
      }
    }
    return out;
  }

  private path(date: string, stream: string): string {
    return join(this.dir, date, `${stream}.jsonl`);
  }

  private size(path: string): number {
    const fd = openSync(path, 'r');
    try {
      return fstatSync(fd).size;
    } finally {
      closeSync(fd);
    }
  }
}
