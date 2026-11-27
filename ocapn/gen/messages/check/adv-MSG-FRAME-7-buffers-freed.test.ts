// MSG-FRAME-7: buffer memory of a frame decoder between calls.
// - a failed decoder holds O(1) bytes besides its error, also when the fault is in a payload that
//   arrived over several pushes (kills F10) or when an onOp exception left later chunks queued (F11);
// - a live decoder holds O(pending) bytes: a payload buffer is freed once its frame is delivered (F28).
import test from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';

import * as M from '../index.ts';

v8.setFlagsFromString('--expose-gc');
const gcFn: unknown = vm.runInNewContext('gc');
async function settle(): Promise<number> {
  for (let i = 0; i < 5; i++) {
    if (typeof gcFn === 'function') Reflect.apply(gcFn, undefined, []);
    await new Promise((r) => setImmediate(r));
  }
  return process.memoryUsage().arrayBuffers;
}
const MiB = 1024 * 1024;
const enc = new TextEncoder();

test('MSG-FRAME-7, MSG-FRAME-8: a failed decoder frees a payload accumulated over several pushes', async () => {
  const header = enc.encode('16777216:');
  const body = new Uint8Array(16777215); body[0] = 0x74; // 't' then zeros: TRAILING_BYTES at the last byte
  const last = new Uint8Array(1);
  const keep: unknown[] = [];
  const before = await settle();
  for (let j = 0; j < 10; j++) {
    const d = M.createFrameDecoder(() => undefined);
    d.push(header);
    d.push(body);
    assert.throws(() => d.push(last), (e: unknown) => e instanceof M.MessageError && e.code === 'SYRUP');
    assert.equal(d.pending, 16777225);
    keep.push(d);
  }
  const after = await settle();
  assert.ok(after - before < 16 * MiB, `retained ${((after - before) / MiB).toFixed(1)} MiB`);
  assert.equal(body.length + last.length + header.length, 16777225);
});

test('MSG-FRAME-7, MSG-FRAME-8, MSG-FRAME-9: a failed decoder frees chunks queued behind an onOp exception', async () => {
  const a = new Uint8Array([...M.frame({ type: 'op:abort', reason: 'session closed' }), 0x78]); // good frame, then 'x'
  const b = new Uint8Array(16 * MiB);
  const keep: unknown[] = [];
  const before = await settle();
  for (let j = 0; j < 10; j++) {
    const d = M.createFrameDecoder(() => { throw new Error('stop'); });
    assert.throws(() => d.push(a), /stop/);
    assert.equal(d.pending, 1);
    assert.throws(() => d.push(b), (e: unknown) => e instanceof M.MessageError && e.code === 'FRAME_SYNTAX');
    assert.equal(d.pending, 1 + b.length);
    keep.push(d);
  }
  const after = await settle();
  assert.ok(after - before < 16 * MiB, `retained ${((after - before) / MiB).toFixed(1)} MiB`);
  assert.equal(a.length + b.length > 0, true);
});

test('MSG-FRAME-7: a live decoder frees the payload buffer of a delivered frame (pending 0)', async () => {
  const f = M.frame({ type: 'op:abort', reason: 'x'.repeat(16 * MiB) });
  const h1 = f.subarray(0, 1000);
  const h2 = f.subarray(1000);
  const keep: unknown[] = [];
  const before = await settle();
  for (let j = 0; j < 10; j++) {
    let n = 0;
    const d = M.createFrameDecoder(() => { n++; });
    d.push(h1);
    d.push(h2);
    assert.equal(n, 1);
    assert.equal(d.pending, 0);
    keep.push(d);
  }
  const after = await settle();
  assert.ok(after - before < 16 * MiB, `retained ${((after - before) / MiB).toFixed(1)} MiB with pending 0`);
  assert.equal(f.length > 0, true);
});
