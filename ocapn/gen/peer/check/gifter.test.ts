// Property checks of the Gifter: every reference of another session written on a session becomes
// a signed give whose deposit was emitted on the exporter's session before it, one per occurrence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runGifterCase } from './gifter-model.ts';

test('PEER-GIVE-1, PEER-GIVE-2: generated sends of imports and questions of another session give and deposit as specified, deposit first', () => {
  let gives = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const run = runGifterCase(seed, 30);
    assert.deepStrictEqual(run.problems, [], `seed ${seed}`);
    gives += run.gives;
  }
  assert.ok(gives > 100, 'the generator gives references');
});

test('PEER-KEY-2, PEER-GIVE-1: gift ids are the 32-byte draws of options.random after the session keys, in deposit order', () => {
  for (let seed = 101; seed <= 130; seed++) {
    const run = runGifterCase(seed, 20);
    assert.deepStrictEqual(run.problems.filter((p) => /draw|random/.test(p)), [], `seed ${seed}`);
  }
});
