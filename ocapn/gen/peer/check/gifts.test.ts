// The Exporter's gift table against a reference model (gifts.ts), with gifter and receiving sessions
// ending at random points.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPeer } from '../index.ts';
import { giftRun } from './gifts.ts';

test('PEER-EXP-2, PEER-EXP-3, PEER-EXP-4, PEER-EXP-5, PEER-END-1, PEER-END-2: gift table and withdrawal checks against a model, 160 random sequences of 30 operations with sessions ending at random', () => {
  const total: Record<string, number> = {};
  const bad: string[] = [];
  for (let seed = 1; seed <= 160 && bad.length < 3; seed++) {
    const o = giftRun(createPeer, seed, 30);
    if (o.problems.length > 0) bad.push(`seed ${seed}: ${o.problems.join('; ')}`);
    for (const [k, n] of Object.entries(o.hits)) total[k] = (total[k] ?? 0) + n;
  }
  assert.deepStrictEqual(bad, []);
  // The sequences met every situation the requirements distinguish.
  for (const [k, n] of Object.entries(total)) assert.ok(n > 0, `never met: ${k}`);
});
