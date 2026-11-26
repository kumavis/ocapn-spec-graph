// NQ-1 scaling tests (spec/constraints/non-quadratic.md and LOC-LIM-2): time at n and 8n.
// Method (syrup contract, "How checks measure time"): warm up, take the minimum of at least 5 runs per
// size, compare against the ratio, and repeat a failing comparison (3 attempts) before failing.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import type { SyrupValue } from '../../syrup/index.ts';
import { record, struct, symbol } from '../../syrup/index.ts';
import * as Impl from '../index.ts';

const RUNS = 7;

function timeOf(f: () => void, reps: number): number {
  let best = Infinity;
  f();
  for (let r = 0; r < RUNS; r++) {
    const t0 = performance.now();
    for (let i = 0; i < reps; i++) f();
    best = Math.min(best, performance.now() - t0);
  }
  return best;
}

/** Calls f, ignoring the LocatorError it may throw (other errors propagate). */
function quiet(f: () => unknown): () => void {
  return () => {
    try {
      f();
    } catch (e) {
      if (!(e instanceof Impl.LocatorError)) throw e;
    }
  };
}

function ratioBelow(name: string, small: () => void, large: () => void, reps: number, limit: number): void {
  let last = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const a = Math.max(timeOf(small, reps), 0.05);
    const b = timeOf(large, reps);
    last = b / a;
    if (last < limit) return;
  }
  assert.fail(`${name}: time ratio 8n/n = ${last.toFixed(1)} is not below ${limit}`);
}

/** A string of about `len` (at most `len`) characters: prefix + filler repeated + suffix. */
function sized(prefix: string, unit: string, suffix: string, len: number): string {
  const k = Math.floor((len - prefix.length - suffix.length) / unit.length);
  return prefix + unit.repeat(k) + suffix;
}

const N1 = 16384;
const N8 = 131072; // 8n, at most maxUriLength

const families: [string, (len: number) => string][] = [
  ['designator of %41 escapes', (n) => sized('ocapn://', '%41', '.tcp', n)],
  ['many dots in the authority', (n) => sized('ocapn://', '.', 'tcp', n)],
  ['many & in the query', (n) => sized('ocapn://a.tcp?', '&', '', n)],
  ['many = in a value', (n) => sized('ocapn://a.tcp?k=', '=', '', n)],
  ['%-escapes in a value', (n) => sized('ocapn://a.tcp?k=', '%41', '', n)],
  ['32 pairs with long values', (n) => 'ocapn://a.tcp?' + Array.from({ length: 32 }, (_, i) => `k${i}=` + 'v'.repeat(Math.floor(n / 32) - 6)).join('&')],
  ['long swiss segment', (n) => sized('ocapn://a.tcp/s/', 'A', '', n)],
  ['fragment at the end', (n) => sized('ocapn://', 'a', '#', n)],
  ['non-ASCII authority at the end', (n) => sized('ocapn://', 'a', 'é', n)],
  ['bad UTF-8 at the end of a designator', (n) => sized('ocapn://', '%C3%A9', '%FF.tcp', n)],
];

for (const [name, mk] of families) {
  test(`NQ-1, LOC-LIM-2: parseUri is linear in uri.length (${name})`, () => {
    const a = mk(N1);
    const b = mk(N8);
    assert.ok(b.length <= 131072 && b.length >= 8 * a.length - 64, `${b.length} vs ${a.length}`);
    ratioBelow(name, quiet(() => Impl.parseUri(a)), quiet(() => Impl.parseUri(b)), 4, 24);
  });
}

test('NQ-1, LOC-URIP-1, LOC-LIM-2: parseUri is O(1) for a uri longer than maxUriLength', () => {
  const a = 'ocapn://' + '%41'.repeat(100000);
  const b = 'ocapn://' + '%41'.repeat(800000);
  ratioBelow('too long', quiet(() => Impl.parseUri(a)), quiet(() => Impl.parseUri(b)), 2000, 3);
});

const peerRec = (t: SyrupValue, d: SyrupValue, h: SyrupValue): SyrupValue => record(symbol('ocapn-peer'), [t, d, h]);

test('NQ-1, LOC-LIM-2: peerFromSyrup is linear in designator size', () => {
  const a = peerRec(symbol('tcp'), 'a'.repeat(20000), false);
  const b = peerRec(symbol('tcp'), 'a'.repeat(160000), false);
  ratioBelow('designator', quiet(() => Impl.peerFromSyrup(a)), quiet(() => Impl.peerFromSyrup(b)), 4, 24);
});

test('NQ-1, LOC-LIM-2: peerFromSyrup is linear in hint value size', () => {
  const mk = (n: number): SyrupValue => peerRec(symbol('tcp'), 'd', struct(Array.from({ length: 32 }, (_, i) => ['k' + i, (i === 31 ? 'v' : 'w').repeat(i === 31 ? n : 1000)] as const)));
  const a = mk(20000);
  const b = mk(160000);
  ratioBelow('hint values', quiet(() => Impl.peerFromSyrup(a)), quiet(() => Impl.peerFromSyrup(b)), 4, 24);
});

test('NQ-1, LOC-LIM-2: peerFromSyrup is linear in transport symbol name size', () => {
  const a = peerRec(symbol('t'.repeat(20000)), 'd', false);
  const b = peerRec(symbol('t'.repeat(160000)), 'd', false);
  ratioBelow('transport', quiet(() => Impl.peerFromSyrup(a)), quiet(() => Impl.peerFromSyrup(b)), 4, 24);
});

test('NQ-1, LOC-LIM-2: TOO_MANY_HINTS for a 33-entry struct does not grow with the entries', () => {
  const mk = (n: number): SyrupValue =>
    peerRec(symbol('tcp'), 'd', struct(Array.from({ length: 33 }, (_, i) => ['k'.repeat(n) + i, 'v'.repeat(n) + i] as const)));
  const a = mk(20000);
  const b = mk(160000);
  // constant time: a scan of the entries would give a ratio near 8
  ratioBelow('33 entries', quiet(() => Impl.peerFromSyrup(a)), quiet(() => Impl.peerFromSyrup(b)), 2000, 3);
  const ra = record(symbol('ocapn-sturdyref'), [a, new Uint8Array(1)]);
  const rb = record(symbol('ocapn-sturdyref'), [b, new Uint8Array(1)]);
  ratioBelow('33 entries in a sturdyref', quiet(() => Impl.sturdyRefFromSyrup(ra)), quiet(() => Impl.sturdyRefFromSyrup(rb)), 2000, 3);
});

test('NQ-1, LOC-LIM-2: sturdyRefFromSyrup is linear in swiss byte array size', () => {
  const p = peerRec(symbol('tcp'), 'd', false);
  const a = record(symbol('ocapn-sturdyref'), [p, new Uint8Array(100000)]);
  const b = record(symbol('ocapn-sturdyref'), [p, new Uint8Array(800000)]);
  ratioBelow('swiss', quiet(() => Impl.sturdyRefFromSyrup(a)), quiet(() => Impl.sturdyRefFromSyrup(b)), 4, 24);
});

test('NQ-1: typed entry points are O(n log n) in oversized arguments', () => {
  const mkp = (n: number): Impl.PeerLocator => ({ kind: 'peer', transport: 'tcp', designator: 'a'.repeat(n), hints: false });
  const a = mkp(20000);
  const b = mkp(160000);
  ratioBelow('formatUri', quiet(() => Impl.formatUri(a)), quiet(() => Impl.formatUri(b)), 4, 24);
  ratioBelow('peerLocator', quiet(() => Impl.peerLocator('tcp', a.designator)), quiet(() => Impl.peerLocator('tcp', b.designator)), 4, 24);
  const h = (n: number): Impl.PeerLocator => ({ kind: 'peer', transport: 'tcp', designator: 'd', hints: Array.from({ length: n }, (_, i): Impl.HintEntry => ['k' + i, 'v']) });
  const ha = h(20000);
  const hb = h(160000);
  ratioBelow('many hints', quiet(() => Impl.peerKey(ha)), quiet(() => Impl.peerKey(hb)), 4, 24);
});
