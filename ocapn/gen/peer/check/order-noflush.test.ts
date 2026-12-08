// PEER-ORD-2: without flushing the order is not promised; the scheduler of the PEER-ORD-1 checks can
// see it lost. The vectors N1 to N4 are one such run of family (b2); here the same family, flushing off,
// is sampled until a run loses the order, and the same seeds with flushing on keep it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { ordRun } from './ord.ts';

test('PEER-ORD-2, PEER-CONN-6: family b2 with flushing off loses the order in some interleaving the scheduler draws', () => {
  let found = 0;
  let seed = 1;
  for (; seed <= 600 && found === 0; seed++) {
    const r = ordRun(Unit, 'b2', 2 + (seed % 2), seed % 3 === 0, seed, false);
    if (r.lost) found = seed;
  }
  assert.ok(found > 0, 'some run of (b2) without flushing loses the order');
  const again = ordRun(Unit, 'b2', 2 + (found % 2), found % 3 === 0, found, true);
  assert.deepEqual(again.diffs, [], 'the same seed with flushing on keeps it');
});
