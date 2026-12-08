// The Gifter's deposit before its give, and the Receiver's withdrawal before the application's
// messages, over random runs (handoff.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPeer } from '../index.ts';
import { giverRun, receiverRun } from './handoff.ts';

test('PEER-GIVE-1, PEER-GIVE-2, PEER-KEY-2: every give follows its deposit on the Exporter session, one gift id and one deposit per occurrence, 200 random runs', () => {
  const bad: string[] = [];
  for (let seed = 1; seed <= 200 && bad.length < 3; seed++) {
    const o = giverRun(createPeer, seed, 12);
    if (o.problems.length > 0) bad.push(`seed ${seed}: ${o.problems.join('; ')} [${o.trace.join(' | ')}]`);
  }
  assert.deepStrictEqual(bad, []);
});

test('PEER-RCV-1, PEER-RCV-2, PEER-RCV-3, PEER-RCV-4, PEER-DIAL-1, PEER-DIAL-3: each withdrawal precedes the messages sent to its promise, which keep their order, 300 random runs', () => {
  const bad: string[] = [];
  for (let seed = 1; seed <= 300 && bad.length < 3; seed++) {
    const o = receiverRun(createPeer, seed, 40);
    if (o.problems.length > 0) bad.push(`seed ${seed}: ${o.problems.join('; ')} [${o.trace.join(' | ')}]`);
  }
  assert.deepStrictEqual(bad, []);
});
