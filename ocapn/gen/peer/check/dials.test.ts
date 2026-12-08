// Finding the session with a peer, against a model (dials.ts): one dial per peer, requests run in
// order at establishment, late dialled connections closed, dials ended by refusal or by their
// session's end, except CROSSED_HELLOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPeer } from '../index.ts';
import { dialRun } from './dials.ts';

test('PEER-DIAL-1, PEER-DIAL-2, PEER-DIAL-3, PEER-DIAL-4, PEER-DIAL-5, PEER-DIAL-6, PEER-END-2, PEER-CONN-3, PEER-CONN-5: dials against a model, 300 random runs of 40 events', () => {
  const total: Record<string, number> = {};
  const bad: string[] = [];
  for (let seed = 1; seed <= 300 && bad.length < 3; seed++) {
    const o = dialRun(createPeer, seed, 40);
    if (o.problems.length > 0) bad.push(`seed ${seed}: ${o.problems.join('; ')}`);
    for (const [k, n] of Object.entries(o.hits)) total[k] = (total[k] ?? 0) + n;
  }
  assert.deepStrictEqual(bad, []);
  for (const [k, n] of Object.entries(total)) assert.ok(n > 0, `never met: ${k}`);
});
