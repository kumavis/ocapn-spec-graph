// PEER-ORD-2: without flushing, PEER-ORD-1 is not promised. Vectors N1 to N4 are one run of family
// (b2), k = 2, without answer, in which m2 reaches the object before m1; the scheduler of
// PEER-ORD-1 can draw that run, so among enough seeded runs of (b2) with flushing off some lose
// the order. This shows that the scheduler of the PEER-ORD-1 checks can see a loss.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runOrdCase } from './ord-net.ts';

test('PEER-ORD-2: family (b2) with flushing off, k = 2, no answer: some seeded interleaving loses the order (the run of N1 to N4 is one)', () => {
  let lost = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const r = runOrdCase({ family: 'b', choice: 'b2', k: 2, answer: false, seed, flush: false });
    if (!r.sessionEnded && r.orderLost) lost += 1;
  }
  assert.ok(lost > 0, 'no run of (b2) with flushing off lost the order');
});
