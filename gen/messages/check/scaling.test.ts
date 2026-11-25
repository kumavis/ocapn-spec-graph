// NQ-1 scaling tests (MSG-RES-1, MSG-WALK-6, MSG-FRAME-7): each input at n and 8n, time ratio below 24.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symbol, record, encode } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { createFrameDecoder, frame, opFromSyrup, decodeOp, collectDescriptors, mapDescriptors } from '../index.ts';
import type { Op } from '../index.ts';
import { concat } from './hex.ts';
import { Rng } from './prng.ts';

const RATIO = 24;

function timeOnce(fn: () => void, reps: number): number {
  const t0 = performance.now();
  for (let i = 0; i < reps; i++) fn();
  return performance.now() - t0;
}
/** Minimum over several runs after a warm-up; `reps` repetitions per run. */
function measure(fn: () => void, reps: number, runs = 4): number {
  timeOnce(fn, reps);
  let best = Infinity;
  for (let i = 0; i < runs; i++) best = Math.min(best, timeOnce(fn, reps));
  return best;
}
function assertScales(name: string, make: (n: number) => () => void, n: number, reps = 1): void {
  const small = make(n);
  const large = make(8 * n);
  const ts = measure(small, reps);
  const tl = measure(large, reps);
  const ratio = tl / Math.max(ts, 0.05);
  if (process.env['NQ_DEBUG']) console.log(`${name}: ${ts.toFixed(2)}ms -> ${tl.toFixed(2)}ms ratio ${ratio.toFixed(1)}`);
  assert.ok(ratio < RATIO, `${name}: t(n)=${ts.toFixed(2)}ms t(8n)=${tl.toFixed(2)}ms ratio ${ratio.toFixed(1)} >= ${RATIO}`);
}

function streamOfFrames(bytes: number): { s: Uint8Array; count: number } {
  const r = new Rng(7);
  const parts: Uint8Array[] = [];
  let total = 0;
  let count = 0;
  while (total < bytes) {
    const op: Op = r.bool()
      ? { type: 'op:abort', reason: 'x'.repeat(r.int(40)) }
      : { type: 'op:deliver-only', to: { type: 'desc:export', position: r.int(1000) }, args: [symbol('m'), BigInt(r.int(1e6))] };
    const f = frame(op);
    parts.push(f);
    total += f.length;
    count++;
  }
  return { s: concat(parts), count };
}

test('NQ-1, MSG-RES-1, MSG-FRAME-7: a frame decoder fed n bytes of small frames one byte per push is linear', () => {
  assertScales('one byte per push, many frames', (n) => {
    const { s, count } = streamOfFrames(n);
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < s.length; i++) chunks.push(s.subarray(i, i + 1));
    return () => {
      const d = createFrameDecoder();
      let got = 0;
      for (const c of chunks) got += d.push(c).length;
      assert.equal(got, count);
    };
  }, 12000);
});
test('NQ-1, MSG-RES-1, MSG-FRAME-7: one large frame fed one byte per push is linear (no re-buffering)', () => {
  assertScales('one byte per push, one frame', (n) => {
    const f = frame({ type: 'op:abort', reason: 'y'.repeat(n) });
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < f.length; i++) chunks.push(f.subarray(i, i + 1));
    return () => {
      const d = createFrameDecoder();
      let got = 0;
      for (const c of chunks) got += d.push(c).length;
      assert.equal(got, 1);
    };
  }, 30000);
});
test('NQ-1, MSG-RES-1, MSG-FRAME-7: a frame decoder fed n bytes in chunks is linear', () => {
  assertScales('fixed chunks', (n) => {
    const { s, count } = streamOfFrames(n);
    const big = frame({ type: 'op:abort', reason: 'z'.repeat(n) });
    const all = concat([s, big]);
    const chunks: Uint8Array[] = [];
    const r = new Rng(9);
    for (let i = 0; i < all.length;) { const l = r.range(1, 700); chunks.push(all.subarray(i, i + l)); i += l; }
    return () => {
      const d = createFrameDecoder();
      let got = 0;
      for (const c of chunks) got += d.push(c).length;
      assert.equal(got, count + 1);
      assert.equal(d.pending, 0);
    };
  }, 60000);
});
test('NQ-1, MSG-RES-1: opFromSyrup on op:gc-exports and op:gc-answers with n entries is linear', () => {
  const mk = (label: string, lists: number) => (n: number): (() => void) => {
    const a: bigint[] = [];
    for (let i = 0; i < n; i++) a.push(BigInt(i + 1));
    const fields: SyrupValue[] = [];
    for (let j = 0; j < lists; j++) fields.push(Object.freeze([...a]));
    const v = record(symbol(label), fields);
    return () => { opFromSyrup(v); };
  };
  assertScales('gc-exports', mk('op:gc-exports', 2), 40000);
  assertScales('gc-answers', mk('op:gc-answers', 1), 60000);
});
test('NQ-1, MSG-RES-1: decodeOp on op:gc-exports with n entries is linear', () => {
  assertScales('decodeOp gc-exports', (n) => {
    const a: bigint[] = [];
    for (let i = 0; i < n; i++) a.push(BigInt(i + 1));
    const b = encode(record(symbol('op:gc-exports'), [a, a]));
    return () => { decodeOp(b); };
  }, 20000);
});
test('NQ-1, MSG-RES-1, MSG-WALK-6: collectDescriptors and mapDescriptors on args with n descriptor occurrences are linear', () => {
  const mk = (map: boolean) => (n: number): (() => void) => {
    const args: SyrupValue[] = [];
    for (let i = 0; i < n; i++) args.push(record(symbol(i % 2 ? 'desc:export' : 'desc:import-promise'), [BigInt(i)]), 'pad');
    return map ? () => { mapDescriptors(args, (_d, i) => BigInt(i)); } : () => { collectDescriptors(args); };
  };
  assertScales('collect wide', mk(false), 10000);
  assertScales('map wide', mk(true), 10000);
});
test('NQ-1, MSG-RES-1, MSG-WALK-6: collectDescriptors and mapDescriptors on lists nested n deep (maxDepth 1000) are linear', () => {
  const mk = (map: boolean) => (n: number): (() => void) => {
    let v: SyrupValue = [record(symbol('desc:export'), [1n])];
    for (let i = 2; i < n; i++) v = [v, 'leaf'];
    const w = v;
    return map
      ? () => { mapDescriptors(w, () => 0n, { maxDepth: 1000 }); }
      : () => { collectDescriptors(w, { maxDepth: 1000 }); };
  };
  assertScales('collect deep', mk(false), 125, 500);
  assertScales('map deep', mk(true), 125, 300);
});
