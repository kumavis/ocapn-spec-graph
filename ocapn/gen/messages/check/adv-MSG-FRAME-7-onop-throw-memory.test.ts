// MSG-FRAME-7, MSG-FRAME-9: a decoder that has not failed holds O(pending) bytes of buffer between
// calls, also after an onOp exception left a short undelivered rest of a large chunk.
// Kills F04 (the rest kept as a view on the whole snapshot of the chunk).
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

test('MSG-FRAME-7, MSG-FRAME-9: after onOp throws near the end of a 16 MiB chunk, O(pending) is retained', async () => {
  const f = M.frame({ type: 'op:abort', reason: 'session closed' });
  const k = Math.floor((16 * MiB) / f.length);
  const chunk = new Uint8Array(k * f.length);
  for (let i = 0; i < k; i++) chunk.set(f, i * f.length);
  const keep: unknown[] = [];
  const before = await settle();
  for (let j = 0; j < 10; j++) {
    let n = 0;
    const d = M.createFrameDecoder(() => { n++; if (n === k - 1) throw new Error('stop'); });
    assert.throws(() => d.push(chunk), /stop/);
    assert.equal(d.pending, f.length); // only the last frame is undelivered
    keep.push(d);
  }
  const after = await settle();
  assert.ok(after - before < 16 * MiB, `retained ${((after - before) / MiB).toFixed(1)} MiB for 10 decoders with pending ${f.length}`);
  assert.equal(chunk.length, k * f.length);
});
