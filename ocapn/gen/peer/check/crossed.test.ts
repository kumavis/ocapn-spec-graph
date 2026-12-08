// PEER-DIAL-7: thousands of seeded interleavings of crossed dials, flushing on and off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { crossedRun } from './crossed.ts';

const RUNS = 1500;

for (const flush of [false, true]) {
  test(`PEER-DIAL-7, PEER-DIAL-3, PEER-DIAL-5: crossed dials in ${RUNS} seeded interleavings, flush ${flush}`, () => {
    const wins = new Map<string, number>();
    for (let seed = 1; seed <= RUNS; seed++) {
      const r = crossedRun(Unit, seed + (flush ? 100000 : 0), flush);
      if (r.diffs.length > 0) assert.fail(`seed ${seed}: ${r.diffs.join('; ')}`);
      wins.set(r.winner, (wins.get(r.winner) ?? 0) + 1);
    }
    // Key pairs and interleavings that make either connection win.
    assert.ok((wins.get('a') ?? 0) > 0 && (wins.get('b') ?? 0) > 0, JSON.stringify([...wins]));
  });
}
