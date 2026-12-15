import { createWriteStream, mkdirSync, type WriteStream } from 'fs';
import { join } from 'path';
import { createGzip, type Gzip } from 'zlib';

/**
 * Append-only gzipped JSONL recorder (`<dir>/<YYYY-MM-DD>/<name>.jsonl.gz`).
 * Input events are written exactly as the engine received them so a session
 * can be replayed bit-for-bit; decisions and fills are written with
 * `type: 'audit'` (ignored by replay). Order-book traffic is heavy (hundreds
 * of updates per second), hence compression. Writes are buffered off the hot
 * path and sync-flushed every couple of seconds so a crash loses little.
 * Restarts append a new gzip member, which standard gunzip handles.
 */
export class Recorder {
  private file: WriteStream | undefined;
  private gz: Gzip | undefined;
  private day = '';
  private buffer: string[] = [];
  private timer: NodeJS.Timeout | undefined;
  private lastSync = 0;
  lines = 0;

  constructor(
    private readonly dir: string,
    private readonly name: string,
    private readonly flushMs = 250,
  ) {}

  start(): void {
    this.timer = setInterval(() => this.flush(), this.flushMs);
    this.timer.unref();
  }

  write(record: object): void {
    this.buffer.push(JSON.stringify(record));
    if (this.buffer.length >= 5000) this.flush();
  }

  audit(kind: string, data: Record<string, unknown>, at: number): void {
    this.write({ type: 'audit', kind, at, ...data });
  }

  flush(): void {
    if (this.buffer.length === 0) return;
    const day = new Date().toISOString().slice(0, 10);
    if (day !== this.day || !this.gz) {
      this.closeStreams();
      const dir = join(this.dir, day);
      mkdirSync(dir, { recursive: true });
      this.file = createWriteStream(join(dir, `${this.name}.jsonl.gz`), { flags: 'a' });
      this.gz = createGzip({ level: 6 });
      this.gz.pipe(this.file);
      this.day = day;
    }
    const chunk = this.buffer.join('\n') + '\n';
    this.lines += this.buffer.length;
    this.buffer = [];
    this.gz.write(chunk);
    const now = Date.now();
    if (now - this.lastSync >= 2000) {
      this.lastSync = now;
      this.gz.flush();
    }
  }

  async close(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.flush();
    const gz = this.gz;
    const file = this.file;
    this.gz = undefined;
    this.file = undefined;
    if (gz && file) {
      await new Promise<void>((resolve) => {
        file.on('finish', resolve);
        file.on('error', () => resolve());
        gz.end();
      });
    }
  }

  get path(): string {
    return join(this.dir, this.day || new Date().toISOString().slice(0, 10), `${this.name}.jsonl.gz`);
  }

  private closeStreams(): void {
    this.gz?.end();
    this.gz = undefined;
    this.file = undefined;
  }
}
