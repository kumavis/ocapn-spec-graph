// PEER-ORD-1, family (b): r is the promise a send x with answer: true to bob (an object of B)
// returned; bob returns another object of B (b1), a presence on B of an object of V (b2), or a
// presence on B of an object of C, which reaches V by a handoff (b3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkOrd1 } from './ord-net.ts';

const RUNS = 1000;
const SEEDS: Record<string, number> = { b1: 10000, b2: 20000, b3: 30000 };
for (const choice of ['b1', 'b2', 'b3']) {
  test(`PEER-ORD-1: family (${choice}), k 2..5, with and without answer, ${RUNS} random interleavings`, (t) => {
    const r = checkOrd1('b', choice, RUNS, SEEDS[choice]!);
    t.diagnostic(`evaluated ${r.evaluated}, skipped (a session ended) ${r.skipped}`);
    assert.ok(r.evaluated > 0, 'no run without a session ending');
    assert.deepEqual(r.violations.slice(0, 3), [], `${r.violations.length} runs violate PEER-ORD-1`);
  });
}
