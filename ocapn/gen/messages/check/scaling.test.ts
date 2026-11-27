// NQ-1 scaling tests (MSG-RES-1): run at n and 8n, time ratio below 24.
// Timing as the syrup contract's Resources prose says: warm-up, minimum of at least
// 5 runs per size, failing comparisons repeated before reporting.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { createFrameDecoder, frame, opFromSyrup, collectDescriptors, mapDescriptors } from '../index.ts';
import { Rng } from './gen.ts';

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

const OP10 = frame({ type: 'op:abort', reason: 'session closed' });

function stream(bytes: number): Uint8Array {
  const k = Math.ceil(bytes / OP10.length);
  const s = new Uint8Array(k * OP10.length);
  for (let i = 0; i < k; i++) s.set(OP10, i * OP10.length);
  return s;
}

test('NQ-1, MSG-RES-1, MSG-FRAME-7: frame decoder fed one byte per push (many frames)', () => {
  scales('byte per push', (n) => {
    const s = stream(n);
    const bytes = Array.from(s, (b) => Uint8Array.of(b));
    return () => {
      let c = 0;
      const d = createFrameDecoder(() => { c++; });
      for (const b of bytes) d.push(b);
      assert.equal(d.pending, 0);
      assert.ok(c > 0);
    };
  }, 8000);
});

test('NQ-1, MSG-RES-1, MSG-FRAME-7: frame decoder fed one large frame one byte per push', () => {
  scales('large frame byte per push', (n) => {
    const f = frame({ type: 'op:abort', reason: 'x'.repeat(n) });
    const bytes = Array.from(f, (b) => Uint8Array.of(b));
    return () => {
      let c = 0;
      const d = createFrameDecoder(() => { c++; });
      for (const b of bytes) d.push(b);
      assert.equal(c, 1);
    };
  }, 8000);
});

test('NQ-1, MSG-RES-1, MSG-FRAME-7: frame decoder fed in random chunks, and empty pushes', () => {
  scales('chunks', (n) => {
    const s = stream(n);
    const r = new Rng(5);
    const chunks: Uint8Array[] = [];
    for (let o = 0; o < s.length;) {
      const k = r.range(0, 200);
      chunks.push(s.subarray(o, o + k));
      o += k;
    }
    return () => {
      const d = createFrameDecoder(() => undefined);
      for (const c of chunks) d.push(c);
    };
  }, 30000);
  scales('empty pushes on a partial frame', (n) => () => {
    const d = createFrameDecoder(() => undefined);
    d.push(OP10.subarray(0, 10));
    const e = new Uint8Array(0);
    for (let i = 0; i < n; i++) d.push(e);
  }, 20000);
});

test('NQ-1, MSG-RES-1: opFromSyrup on gc-exports and gc-answers with n entries', () => {
  scales('gc-exports', (n) => {
    const v = S.record(S.symbol('op:gc-exports'), [Array.from({ length: n }, (_x, i) => BigInt(i)), Array.from({ length: n }, (_x, i) => BigInt(i + 1))]);
    return () => { opFromSyrup(v); };
  }, 5000);
  scales('gc-answers', (n) => {
    const v = S.record(S.symbol('op:gc-answers'), [Array.from({ length: n }, (_x, i) => BigInt(i))]);
    return () => { opFromSyrup(v); };
  }, 5000);
});

test('NQ-1, MSG-RES-1, MSG-WALK-6: collect/map with n occurrences in one list', () => {
  const mk = (n: number): SyrupValue => [S.symbol('m'), ...Array.from({ length: n }, (_x, i) => S.record(S.symbol(i % 2 === 0 ? 'desc:export' : 'desc:import-promise'), [BigInt(i)]))];
  scales('collect wide', (n) => { const v = mk(n); return () => { collectDescriptors(v); }; }, 3000);
  scales('map wide', (n) => { const v = mk(n); return () => { mapDescriptors(v, (_d, i) => BigInt(i)); }; }, 3000);
});

test('NQ-1, MSG-RES-1, MSG-WALK-6: collect/map on lists nested n deep (maxDepth 1000)', () => {
  const mk = (n: number): SyrupValue => {
    let v: SyrupValue = S.record(S.symbol('desc:answer'), [1n]);
    for (let i = 1; i < n; i++) v = [v, S.record(S.symbol('desc:export'), [BigInt(i)])];
    return v;
  };
  const many = (f: () => void): (() => void) => () => { for (let i = 0; i < 20; i++) f(); };
  scales('collect deep', (n) => { const v = mk(n); return many(() => { collectDescriptors(v, { maxDepth: 1000 }); }); }, 125);
  scales('map deep', (n) => { const v = mk(n); return many(() => { mapDescriptors(v, () => 0n, { maxDepth: 1000 }); }); }, 125);
});
