// PEER-ORD-2: PEER-ORD-1 is not promised without flushing. Vectors N1 to N4 show a run of family
// (b2) with flushing off in which m2 reaches the object first; this check shows that the scheduler of
// the PEER-ORD-1 checks can see such a loss, so that their passing means something.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPeer } from '../index.ts';
import { orderRun } from './order.ts';

test('PEER-ORD-2: with flushing off some interleaving of family (b2) delivers a later message first', () => {
  let found = -1;
  for (let seed = 1; seed <= 1000 && found < 0; seed++) {
    const flush = seed % 2 === 0 ? false : undefined;
    const o = orderRun(createPeer, 'b2', seed, 2 + (seed % 3), seed % 4 < 2, flush);
    if (o.lostOrder) found = seed;
  }
  assert.ok(found > 0, 'no interleaving of 1000 lost the order with flushing off');
});
