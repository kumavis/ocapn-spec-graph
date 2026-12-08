// PEER-ORD-1, family (c): every choice, k from 2 to 5, sends with and without answer: true, flushing on;
// each run a seeded choice among the events that can happen, until none can.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { ordRun } from './ord.ts';
import type { Family } from './ord.ts';

const CHOICES: readonly Family[] = ['c-V-carol', 'c-V-bob', 'c-C-carol', 'c-C-bob', 'c-C-D'];
const RUNS = 420;

for (const family of CHOICES) {
  test(`PEER-ORD-1, PEER-TURN-1, PEER-CONN-6: family ${family}, ${RUNS} interleavings, flush true`, () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const k = 2 + (seed % 4);
      const answer = seed % 2 === 0;
      const r = ordRun(Unit, family, k, answer, seed, true);
      if (r.diffs.length > 0) assert.fail(`${family} seed ${seed} k ${k} answer ${answer}: ${r.diffs.join('; ')}`);
    }
  });
}
