// PEER-DIAL-7 over 2000 seeded interleavings of two peers dialling each other, flushing on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPeer } from '../index.ts';
import { crossedRun } from './crossed.ts';

test('PEER-DIAL-7, PEER-DIAL-2, PEER-DIAL-3, PEER-DIAL-5, PEER-CONN-2: crossed dials, 2000 random interleavings, flushing on', () => {
  const bad: string[] = [];
  for (let seed = 1000; seed < 3000 && bad.length < 5; seed++) {
    const o = crossedRun(createPeer, seed, true);
    if (o.problems.length > 0) bad.push(`seed ${seed}: ${o.problems.join('; ')}`);
  }
  assert.deepStrictEqual(bad, []);
});
