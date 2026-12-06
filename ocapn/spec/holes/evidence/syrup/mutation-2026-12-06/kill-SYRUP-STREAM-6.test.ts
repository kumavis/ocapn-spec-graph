// Kills cmp-704e2d8d (stream.ts:99, `dead >= live` -> `dead <= live`): with many complete values
// left undelivered by a throwing onValue, every one-byte push moves the whole pending buffer.
// Measured as the node's Resources prose says: warm-up, minimum of 5 runs per size, n against 8n,
// a failing comparison repeated (3 attempts) before it is reported; NQ-1 ratio 24.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unit, ascii } from './common.ts';

const { createStreamDecoder } = unit;
const STOP = Symbol('stop'); // thrown by onValue; a cheap throw, so push's own cost dominates

/** N values `t` in one chunk, then N one-byte pushes of `t`; onValue throws on every call. */
function run(N: number): number {
  const d = createStreamDecoder(() => { throw STOP; });
  const first = ascii('t'.repeat(N));
  const one = ascii('t');
  try { d.push(first); } catch (e) { if (e !== STOP) throw e; }
  const t0 = process.hrtime.bigint();
  for (let k = 0; k < N; k++) {
    try { d.push(one); } catch (e) { if (e !== STOP) throw e; }
  }
  const t1 = process.hrtime.bigint();
  // Each push accepted one byte and delivered exactly one value (SYRUP-STREAM-7), so N - 1 stay pending.
  assert.equal(d.pending, N - 1);
  return Number(t1 - t0) / 1e6;
}

function minOf(N: number): number {
  run(N); // warm-up
  let best = Infinity;
  for (let i = 0; i < 5; i++) best = Math.min(best, run(N));
  return best;
}

test('SYRUP-STREAM-6, NQ-1: one-byte pushes after a throwing onValue left n values pending cost O(|S| + calls)', () => {
  const n = 1 << 15;
  let ratio = Infinity;
  let detail = '';
  for (let attempt = 0; attempt < 3 && !(ratio < 24); attempt++) {
    const a = minOf(n);
    const b = minOf(8 * n);
    ratio = b / Math.max(a, 0.05);
    detail = `n=${n}: ${a.toFixed(2)} ms, 8n: ${b.toFixed(2)} ms, ratio ${ratio.toFixed(1)}`;
  }
  console.log(detail);
  assert.ok(ratio < 24, detail);
});
