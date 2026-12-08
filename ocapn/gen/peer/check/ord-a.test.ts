// PEER-ORD-1, family (a): r is an object of V, or a presence on V of an object of B.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkOrd1 } from './ord-net.ts';

const RUNS = 1000;
for (const choice of ['object-of-V', 'presence-of-B-object']) {
  test(`PEER-ORD-1: family (a), r ${choice}, k 2..5, with and without answer, ${RUNS} random interleavings`, (t) => {
    const r = checkOrd1('a', choice, RUNS, choice === 'object-of-V' ? 1000 : 2000);
    t.diagnostic(`evaluated ${r.evaluated}, skipped (a session ended) ${r.skipped}`);
    assert.ok(r.evaluated > 0, 'no run without a session ending');
    assert.deepEqual(r.violations.slice(0, 3), [], `${r.violations.length} runs violate PEER-ORD-1`);
  });
}
