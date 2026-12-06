// MSG-FRAME-7, MSG-FRAME-9, NQ-1: the total time of all push calls on one decoder, not counting
// time inside onOp, is O(|S| + number of calls) whatever the chunking -- also when onOp throws on
// every call, so that each push delivers one frame of a long undelivered rest and then propagates.
// Scenario: one chunk of n frames, then n - 1 pushes of one byte each (more frames), onOp always
// throws; pending ends at n - 1 (MSG-FRAME-6). A decoder that copies the whole undelivered rest on
// every push or every onOp exception is quadratic here. Kills cond-606f2a10, cmp-48877adf,
// num-78db75a2 and cond-f60d4330.
// Ported from spec/holes/evidence/messages/mutation-2026-12-06/kill-MSG-FRAME-7-MSG-FRAME-9-onop-throw-backlog-linear.test.ts
// (hole messages-0015).
// Timing as the syrup contract's Resources prose says, with the same cpu / reps / scales as
// check/scaling.test.ts (not exported there, so repeated here verbatim): CPU time, a warm-up,
// minimum of 5 interleaved runs per size, n vs 8n, ratio below 24, a failing comparison repeated.
import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../index.ts';

// CPU time (user + system) of one call, which descheduling under parallel suites does
// not inflate the way wall-clock time is inflated.
function cpu(f: () => void): number {
  const t0 = process.cpuUsage();
  f();
  const d = process.cpuUsage(t0);
  return d.user + d.system;
}

/** Repetitions so that one measurement of f takes at least ~20 ms of CPU. */
function reps(f: () => void): number {
  let k = 1;
  for (;;) {
    let t = 0;
    for (let i = 0; i < k; i++) t += cpu(f);
    if (t >= 20000 || k >= 1 << 16) return k;
    k *= 2;
  }
}

function scales(name: string, make: (n: number) => () => void, n: number): void {
  const small = make(n);
  const big = make(8 * n);
  small(); big(); // warm-up
  const k = reps(small);
  const ks = (f: () => void, times: number): number => cpu(() => { for (let i = 0; i < times; i++) f(); }) / times;
  let ratio = Infinity;
  for (let attempt = 0; attempt < 4 && ratio >= 24; attempt++) {
    let a = Infinity;
    let b = Infinity;
    for (let i = 0; i < 5; i++) {
      // interleaved so that both sizes see the same machine conditions
      a = Math.min(a, ks(small, k));
      b = Math.min(b, ks(big, Math.max(1, Math.ceil(k / 8))));
    }
    ratio = b / Math.max(a, 1e-3);
  }
  assert.ok(ratio < 24, `${name}: time ratio 8n/n = ${ratio.toFixed(1)}`);
}

// One frame (MSG-FRAME-1) of an op:deliver whose args hold a 1000-byte ByteArray.
const F: Uint8Array = M.frame({
  type: 'op:deliver', to: { type: 'desc:export', position: 1 }, args: [new Uint8Array(1000).fill(7)],
  answerPos: false, resolveMe: false,
});

test('MSG-FRAME-6, MSG-FRAME-7, MSG-FRAME-9, NQ-1: onOp throwing on every call, then one-byte pushes: push time linear in |S|', () => {
  scales('onOp throws on every call', (n) => {
    const first = new Uint8Array(n * F.length);
    for (let i = 0; i < n; i++) first.set(F, i * F.length);
    const more = Array.from({ length: n - 1 }, (_, i) => Uint8Array.of(F[i % F.length]!));
    const STOP = new Error('stop');
    return () => {
      let calls = 0;
      const d = M.createFrameDecoder(() => { calls++; throw STOP; });
      assert.throws(() => d.push(first), (e: unknown) => e === STOP);
      for (const c of more) assert.throws(() => d.push(c), (e: unknown) => e === STOP);
      assert.equal(calls, n); // each push delivered exactly one frame (MSG-FRAME-9)
      assert.equal(d.pending, n - 1); // |S| - E: only the n - 1 single bytes are undelivered (MSG-FRAME-6)
    };
  }, 200);
});
