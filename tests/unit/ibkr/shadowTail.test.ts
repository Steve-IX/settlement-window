import { appendFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ShadowTail } from '../../../src/ibkr/shadowTail.js';

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe('ShadowTail', () => {
  it('skips what was there when primed, then returns whole new lines once', () => {
    dir = mkdtempSync(join(tmpdir(), 'shadow-tail-'));
    mkdirSync(join(dir, '2026-12-14'));
    const aex = join(dir, '2026-12-14', 'ibkr-aex.jsonl');
    appendFileSync(aex, '{"kind":"trade","t":1}\n');
    const tail = new ShadowTail(dir, ['ibkr-aex', 'ibkr-cac40']);
    tail.prime('2026-12-14');
    expect(tail.poll('2026-12-14')).toEqual([]);
    appendFileSync(aex, '{"kind":"trade","t":2}\n{"kind":"tra');
    expect(tail.poll('2026-12-14').map((x) => (x.rec as { t: number }).t)).toEqual([2]);
    appendFileSync(aex, 'de","t":3}\n');
    expect(tail.poll('2026-12-14').map((x) => (x.rec as { t: number }).t)).toEqual([3]);
    // A file that appears after priming is read from its start.
    appendFileSync(join(dir, '2026-12-14', 'ibkr-cac40.jsonl'), '{"kind":"trade","t":4}\n');
    expect(tail.poll('2026-12-14')).toEqual([{ stream: 'ibkr-cac40', rec: { kind: 'trade', t: 4 } }]);
    expect(tail.poll('2026-12-14')).toEqual([]);
  });
});
