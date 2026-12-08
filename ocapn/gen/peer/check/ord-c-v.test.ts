// PEER-ORD-1, family (c) with Q = V: as (b), but bob sends with answer: true to a presence on B
// of carol, an object of Q, and returns that promise; carol returns carol itself, a presence on Q
// of bob, or (Q = C) a presence on C of an object of D.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkOrd1 } from './ord-net.ts';

const RUNS = 600;
const CHOICES: readonly string[] = ['Q=V:carol', 'Q=V:bob'];
CHOICES.forEach((choice, n) => {
  test(`PEER-ORD-1: family (c), ${choice}, k 2..5, with and without answer, ${RUNS} random interleavings`, (t) => {
    const r = checkOrd1('c', choice, RUNS, 40000 + 1000 * n);
    t.diagnostic(`evaluated ${r.evaluated}, skipped (a session ended) ${r.skipped}`);
    assert.ok(r.evaluated > 0, 'no run without a session ending');
    assert.deepEqual(r.violations.slice(0, 3), [], `${r.violations.length} runs violate PEER-ORD-1`);
  });
});
