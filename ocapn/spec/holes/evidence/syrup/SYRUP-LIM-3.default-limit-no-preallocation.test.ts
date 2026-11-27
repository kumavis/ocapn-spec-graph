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

test('SYRUP-LIM-3: with the default maxValueBytes, a declared length just under the limit allocates nothing ahead of arrival', async () => {
  await settle();
  const before = process.memoryUsage().arrayBuffers;
  const keep = [];
  for (let i = 0; i < 24; i++) {
    for (const t of [':', '"', "'"]) {
      const d = createStreamDecoder(); // default M = 16777216
      d.push(Buffer.from(`16777000${t}`));
      assert.equal(d.pending, 9);
      keep.push(d);
    }
  }
  await settle();
  const grown = process.memoryUsage().arrayBuffers - before;
  // 72 decoders holding 9 bytes each; allocating the declared payloads would be about 1.1 GiB
  assert.ok(grown < 128 * 1024 * 1024, `ArrayBuffer memory grew by ${(grown / 1048576).toFixed(1)} MiB`);
  assert.equal(keep.length, 72);
});
