import assert from 'node:assert/strict';
import { test } from 'node:test';
import v8 from 'node:v8';
import vm from 'node:vm';
import { createStreamDecoder } from '../index.ts';

v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc') as () => void;

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) { gc(); await new Promise((r) => setImmediate(r)); }
}

test('SYRUP-STREAM-6: buffered memory is O(pending): it drops back after a large value completes', async () => {
  await settle();
  const before = process.memoryUsage().arrayBuffers;
  const keep = [];
  const size = 8 * 1024 * 1024;
  for (let i = 0; i < 12; i++) {
    const d = createStreamDecoder();
    const chunk = new Uint8Array(String(size).length + 1 + size + 2);
    chunk.set(Buffer.from(`${size}:`), 0);
    chunk.set(Buffer.from('t['), chunk.length - 2);
    const out = d.push(chunk); // one 8 MiB value, then `t`, then an open list
    assert.equal(out.length, 2);
    assert.equal(d.pending, 1);
    keep.push(d);
  }
  await settle();
  const grown = process.memoryUsage().arrayBuffers - before;
  // 12 decoders with pending 1 each: O(pending) memory is a few KiB; an unreleased work buffer is >= 8 MiB each.
  assert.ok(grown < 96 * 1024 * 1024, `ArrayBuffer memory held by 12 decoders with pending 1: ${(grown / 1048576).toFixed(1)} MiB`);
  assert.equal(keep.length, 12);
});
