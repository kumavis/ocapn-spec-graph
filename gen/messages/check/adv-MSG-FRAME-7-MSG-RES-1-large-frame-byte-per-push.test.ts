// MSG-FRAME-7, MSG-RES-1: one large frame fed one byte per push is linear. The suite's version uses
// n = 8000, where per-push overhead hides quadratic re-copying of the partial payload; at n = 2^14
// the copying dominates. Kills F13 / M536 (the partial payload grows by exact size, no doubling).
// Timing as the syrup contract's Resources prose says: CPU time, min of runs, ratio 8n/n below 24.
import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../index.ts';

function cpu(f: () => void): number {
  const t0 = process.cpuUsage();
  f();
  const d = process.cpuUsage(t0);
  return d.user + d.system;
}

test('MSG-FRAME-7, MSG-RES-1: a 2^14 vs 2^17 byte frame, one byte per push', () => {
  const make = (n: number) => {
    const f = M.frame({ type: 'op:abort', reason: 'x'.repeat(n) });
    const one = new Uint8Array(1);
    return () => {
      let c = 0;
      const d = M.createFrameDecoder(() => { c++; });
      for (let i = 0; i < f.length; i++) { one[0] = f[i]!; d.push(one); }
      assert.equal(c, 1);
    };
  };
  const small = make(1 << 14);
  const big = make(1 << 17);
  small(); big();
  let ratio = Infinity;
  for (let attempt = 0; attempt < 3 && ratio >= 24; attempt++) {
    let a = Infinity;
    let b = Infinity;
    for (let i = 0; i < 3; i++) { a = Math.min(a, cpu(small)); b = Math.min(b, cpu(big)); }
    ratio = b / Math.max(a, 1);
  }
  assert.ok(ratio < 24, `time ratio 8n/n = ${ratio.toFixed(1)}`);
});
