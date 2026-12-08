// PEER-DIAL-7 over 2000 seeded interleavings of two peers dialling each other, flushing off (the
// option false on even seeds, absent on odd ones).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPeer } from '../index.ts';
import { crossedRun } from './crossed.ts';

test('PEER-DIAL-7, PEER-DIAL-2, PEER-DIAL-3, PEER-DIAL-5, PEER-CONN-2: crossed dials, 2000 random interleavings, flushing off', () => {
  const bad: string[] = [];
  for (let seed = 50000; seed < 52000 && bad.length < 5; seed++) {
    const o = crossedRun(createPeer, seed, false);
    if (o.problems.length > 0) bad.push(`seed ${seed}: ${o.problems.join('; ')}`);
  }
  assert.deepStrictEqual(bad, []);
});
