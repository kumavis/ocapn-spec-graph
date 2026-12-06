// SYRUP-STREAM-6, NQ-1: with many complete values left undelivered by an onValue that throws
// (SYRUP-STREAM-7), each one-byte push must not move the whole pending buffer: N one-byte pushes
// cost O(N). Measured in CPU time as the node's Resources prose says, with the suite's helper
// (helpers.ts assertScaling: warm-up, minimum of several runs per size, n against 8n, a failing
// comparison repeated before it is reported); NQ-1 ratio 24.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamDecoder } from '../index.ts';
import { assertScaling } from './helpers.ts';
import { ascii } from './adv-common.ts';

const STOP = Symbol('stop'); // thrown by onValue; a cheap throw, so push's own cost dominates

test('SYRUP-STREAM-6, NQ-1: one-byte pushes after a throwing onValue left n values pending cost O(|S| + calls)', () => {
  assertScaling((N) => {
    const first = ascii('t'.repeat(N));
    const one = ascii('t');
    // N values `t` in one chunk, then N one-byte pushes of `t`; onValue throws on every call.
    return () => {
      const d = createStreamDecoder(() => { throw STOP; });
      try { d.push(first); } catch (e) { if (e !== STOP) throw e; }
      for (let k = 0; k < N; k++) {
        try { d.push(one); } catch (e) { if (e !== STOP) throw e; }
      }
      // Each push accepted one byte and delivered exactly one value (SYRUP-STREAM-7), so N - 1 stay pending.
      assert.equal(d.pending, N - 1);
    };
  }, 1 << 15, 24, 'SYRUP-STREAM-6, NQ-1: one-byte pushes after a throwing onValue');
});
