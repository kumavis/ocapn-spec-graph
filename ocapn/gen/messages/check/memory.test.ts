// Table R: frame decoder memory (MSG-FRAME-7), measured as the syrup contract's
// Resources prose says (arrayBuffers growth across forced GC, 10 live instances).
import test from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';
import { createFrameDecoder, MessageError } from '../index.ts';
import type { FrameDecoder } from '../index.ts';
import { table, col } from './notation.ts';

v8.setFlagsFromString('--expose-gc');
const gcFn: unknown = vm.runInNewContext('gc');
function forceGc(): void {
  if (typeof gcFn === 'function') Reflect.apply(gcFn, undefined, []);
}
async function settle(): Promise<number> {
  for (let i = 0; i < 4; i++) {
    forceGc();
    await new Promise((r) => setImmediate(r));
  }
  forceGc();
  return process.memoryUsage().arrayBuffers;
}
const MiB = 1024 * 1024;
const enc = new TextEncoder();

test('MSG-FRAME-7: R table has the two rows measured here', () => {
  const t = table('R');
  assert.deepStrictEqual(t.rows.map((r) => r[0]), ['R1', 'R2']);
  assert.ok(col(t, t.rows[0] ?? [], 'retained growth').includes('64 MiB'));
  assert.ok(col(t, t.rows[1] ?? [], 'retained growth').includes('16 MiB'));
});

test('MSG-FRAME-7: R1 — a declared 256 MiB frame does not preallocate its payload', async () => {
  const header = enc.encode('268435456:');
  const keep: FrameDecoder[] = [];
  const before = await settle();
  for (let i = 0; i < 10; i++) {
    const d = createFrameDecoder(() => undefined);
    d.push(header);
    keep.push(d);
  }
  const after = await settle();
  for (const d of keep) assert.equal(d.pending, 10);
  assert.ok(after - before < 64 * MiB, `retained ${((after - before) / MiB).toFixed(1)} MiB`);
});

test('MSG-FRAME-7, MSG-FRAME-8: R2 — a failed decoder keeps O(1) bytes besides its error', async () => {
  const chunk = new Uint8Array(9 + 1 + 16777215);
  chunk.set(enc.encode('16777216:'), 0);
  chunk[9] = 0x74;
  const keep: FrameDecoder[] = [];
  const errs: unknown[] = [];
  const before = await settle();
  for (let i = 0; i < 10; i++) {
    const d = createFrameDecoder(() => undefined);
    try { d.push(chunk); } catch (e) { errs.push(e); }
    keep.push(d);
  }
  const after = await settle();
  assert.equal(errs.length, 10);
  for (const e of errs) assert.ok(e instanceof MessageError && e.code === 'SYRUP');
  for (const d of keep) assert.equal(d.pending, 16777225);
  assert.ok(after - before < 16 * MiB, `retained ${((after - before) / MiB).toFixed(1)} MiB`);
  assert.equal(chunk.length, 16777225);
});

test('MSG-FRAME-7: a live decoder holds O(pending) between calls (partial 1 MiB frames)', async () => {
  const keep: FrameDecoder[] = [];
  const before = await settle();
  for (let i = 0; i < 10; i++) {
    const d = createFrameDecoder(() => undefined);
    d.push(enc.encode('100000000:'));
    for (let k = 0; k < 16; k++) d.push(new Uint8Array(65536));
    keep.push(d);
  }
  const after = await settle();
  for (const d of keep) assert.equal(d.pending, 10 + 16 * 65536);
  // 10 MiB of payload is buffered; the bound is O(pending): allow 8 × slack.
  assert.ok(after - before < 80 * MiB, `retained ${((after - before) / MiB).toFixed(1)} MiB`);
});
