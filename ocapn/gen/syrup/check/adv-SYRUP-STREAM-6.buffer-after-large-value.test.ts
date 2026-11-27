// SYRUP-STREAM-6: between calls a live decoder holds O(pending) bytes. After an 8 MiB value
// completes and pending is 1, retaining any sizeable fraction of the old 8 MiB buffer is a fault.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamDecoder } from '../index.ts';
import { growth, ascii, concat } from './adv-common.ts';

test('SYRUP-STREAM-6: after a large value, the buffer is O(pending), not a fraction of the old capacity', async () => {
  const EIGHT = 8388608;
  const chunk = concat(ascii(`${EIGHT}:`), new Uint8Array(EIGHT), ascii('t['));
  const g = await growth(() => {
    const ds: unknown[] = [];
    for (let i = 0; i < 12; i++) {
      const d = createStreamDecoder(() => {});
      d.push(chunk);
      assert.equal(d.pending, 1);
      ds.push(d);
    }
    return ds;
  });
  // bound: 12 decoders x O(1 pending byte); 4 MiB is far above 8x that and below 12 x (8 MiB / 4).
  assert.ok(g < 4 * 1024 * 1024, `retained ${(g / 1048576).toFixed(1)} MiB`);
});
