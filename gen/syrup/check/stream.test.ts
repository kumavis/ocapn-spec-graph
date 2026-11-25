// Table S and SYRUP-STREAM-1 .. 6.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SyrupError, createStreamDecoder, encode } from '../index.ts';
import type { DecodeOptions, SyrupStreamDecoder, SyrupValue } from '../index.ts';
import { M, P, S, V, V53_HEX } from './vectors.ts';
import type { SVector } from './vectors.ts';
import {
  Prng,
  applyUnknown,
  ascii,
  assertDecodedEqual,
  assertDecodedShape,
  catchError,
  concat,
  expectSyrupError,
  expectTypeError,
  hex,
  refEncode,
  streamOracle,
  toHex,
} from './util.ts';

function pushU(d: SyrupStreamDecoder, chunk: unknown): unknown {
  return applyUnknown((c: Uint8Array) => d.push(c), [chunk]);
}

function runS(sv: SVector): void {
  const opts: { maxDepth?: number; maxIntegerDigits?: number; maxValueBytes?: number } = { ...sv.options };
  const d = createStreamDecoder(opts);
  sv.afterCreate?.(opts);
  assert.equal(d.pending, 0, `${sv.id}: pending 0 before any push`);
  let lastError: unknown = undefined;
  sv.steps().forEach((st, i) => {
    const label = `${sv.id} push #${i + 1}`;
    if ('returns' in st) {
      const r = pushU(d, st.chunk);
      assert.ok(Array.isArray(r), `${label}: returns an array`);
      assert.ok(Object.isFrozen(r), `${label}: frozen array`);
      assert.equal(r.length, st.returns.length, `${label}: number of values`);
      st.returns.forEach((v, j) => {
        assertDecodedEqual(r[j], v, `${label} value ${j}`);
        assertDecodedShape(r[j], [], `${label} value ${j}`);
      });
    } else if ('throws' in st) {
      lastError = expectSyrupError(() => pushU(d, st.chunk), st.throws, st.offset, label);
    } else if ('throwsSame' in st) {
      const e = catchError(() => pushU(d, st.chunk));
      assert.ok(lastError !== undefined, `${label}: a previous error exists`);
      assert.ok(e === lastError, `${label}: throws the identical stored error object`);
    } else {
      expectTypeError(() => pushU(d, st.chunk), label);
    }
    assert.equal(d.pending, st.pending, `${label}: pending`);
  });
}

for (const sv of S) {
  test(`SYRUP-STREAM-1, SYRUP-STREAM-2, SYRUP-STREAM-5: ${sv.id} stream decoder vector`, () => runS(sv));
}

for (const sv of S.filter((x) => ['S4', 'S5', 'S6', 'S7', 'S10', 'S11', 'S12', 'S13'].includes(x.id))) {
  test(`SYRUP-STREAM-3: ${sv.id} failure behaviour`, () => runS(sv));
}
for (const sv of S.filter((x) => ['S7', 'S12', 'S13', 'S14'].includes(x.id))) {
  test(`SYRUP-STREAM-6, SYRUP-DEC-1, SYRUP-LIM-3: ${sv.id} size limits per value; pending stays below M`, () => runS(sv));
}
for (const sv of S.filter((x) => x.id === 'S15')) {
  test(`SYRUP-OPT-2: ${sv.id} createStreamDecoder reads its options once, at creation`, () => runS(sv));
}

// ---------------------------------------------------------------------------
// Chunking independence: compare with the decodePrefix oracle

function cutsRandom(rng: Prng, n: number, maxChunk: number): number[] {
  const cuts: number[] = [];
  let i = 0;
  while (i < n) {
    const r = rng.int(10);
    i = Math.min(n, i + (r === 0 ? 0 : 1 + rng.int(maxChunk)));
    cuts.push(i);
  }
  if (cuts.length === 0) cuts.push(0);
  return cuts;
}

/** Feeds S cut at `cuts` (chunk ends) and checks each push against the oracle. */
function checkAgainstOracle(Sb: Uint8Array, options: DecodeOptions | undefined, cuts: readonly number[], label: string): void {
  const or = streamOracle(Sb, options);
  const d = createStreamDecoder(options);
  let a = 0;
  let returned = 0;
  let pending = 0;
  let failed: SyrupError | null = null;
  // the decoder's copy of the chunk is mutated after push (SYRUP-STREAM-4)
  for (const b of cuts) {
    const chunk = Sb.slice(a, b);
    if (failed !== null) {
      const e = catchError(() => d.push(chunk));
      assert.ok(e === failed, `${label}: later push throws the stored error`);
      assert.equal(d.pending, pending, `${label}: pending unchanged after failure`);
      a = b;
      continue;
    }
    const f = or.failure;
    if (f !== null && f.at >= a && f.at < b) {
      failed = expectSyrupError(() => d.push(chunk), f.code, f.offset, `${label}: failing push [${a},${b})`);
      assert.equal(d.pending, pending, `${label}: pending unchanged by the failing push`);
    } else {
      const r = d.push(chunk);
      chunk.fill(0x78);
      assert.ok(Object.isFrozen(r), `${label}: returned array frozen`);
      const want: Uint8Array[] = [];
      or.ends.forEach((e, i) => {
        if (e > a && e <= b) want.push(or.values[i] ?? new Uint8Array());
      });
      assert.equal(r.length, want.length, `${label}: number of values from push [${a},${b})`);
      r.forEach((v, i) => assert.equal(toHex(refEncode(v)), toHex(want[i] ?? new Uint8Array()), `${label}: value ${returned + i}`));
      returned += r.length;
      const start = or.ends.filter((e) => e <= b).pop() ?? 0;
      pending = b - start;
      assert.equal(d.pending, pending, `${label}: pending after push [${a},${b})`);
      if (options?.maxValueBytes !== undefined) assert.ok(d.pending <= options.maxValueBytes - 1, `${label}: pending <= M - 1`);
    }
    a = b;
  }
}

function concatTableInputs(): [string, Uint8Array, DecodeOptions | undefined][] {
  const out: [string, Uint8Array, DecodeOptions | undefined][] = [];
  for (const m of M) {
    if (hex(m.hex).length > 400) continue;
    out.push([m.id, concat(ascii('t'), hex(m.hex)), m.options]);
  }
  for (const p of P) out.push([p.id, concat(ascii('[]1+'), hex(p.hex)), p.options]);
  return out;
}

test('SYRUP-STREAM-1, SYRUP-STREAM-2, SYRUP-STREAM-3: table M/P inputs (after other values) give the same results for every chunking', () => {
  const rng = new Prng(77);
  for (const [id, Sb, o] of concatTableInputs()) {
    checkAgainstOracle(Sb, o, [Sb.length], `${id} one chunk`);
    checkAgainstOracle(Sb, o, Array.from({ length: Sb.length }, (_, i) => i + 1), `${id} byte by byte`);
    for (let k = 0; k < 3; k++) checkAgainstOracle(Sb, o, cutsRandom(rng, Sb.length, 6), `${id} random #${k}`);
  }
});

test('SYRUP-STREAM-2: values and completion indices do not depend on the chunking (random values)', () => {
  const rng = new Prng(2024);
  for (let iter = 0; iter < 25; iter++) {
    const parts: Uint8Array[] = [];
    const nv = 1 + rng.int(6);
    for (let i = 0; i < nv; i++) parts.push(hex(rng.pick(V.filter((v) => v.hex.length < 200)).hex));
    const Sb = concat(...parts);
    checkAgainstOracle(Sb, undefined, [Sb.length], `iter ${iter} whole`);
    checkAgainstOracle(Sb, undefined, Array.from({ length: Sb.length }, (_, i) => i + 1), `iter ${iter} bytes`);
    for (let k = 0; k < 3; k++) checkAgainstOracle(Sb, undefined, cutsRandom(rng, Sb.length, 9), `iter ${iter} random #${k}`);
  }
});

test('SYRUP-STREAM-1: limits apply afresh from each value start (a stream of many values, each near M)', () => {
  const M = 6;
  const one = ascii('[1+2+]'); // exactly 6 bytes
  const Sb = concat(one, one, one, ascii('3:abc'), ascii('t'));
  const d = createStreamDecoder({ maxValueBytes: M });
  const r = d.push(Sb);
  assert.equal(r.length, 5);
  assert.equal(d.pending, 0);
  // the same stream byte by byte
  const d2 = createStreamDecoder({ maxValueBytes: M });
  let n = 0;
  for (let i = 0; i < Sb.length; i++) {
    n += d2.push(Sb.subarray(i, i + 1)).length;
    assert.ok(d2.pending <= M - 1);
  }
  assert.equal(n, 5);
  // depth afresh too
  const d3 = createStreamDecoder({ maxDepth: 1 });
  assert.equal(d3.push(ascii('[][][]')).length, 3);
  expectSyrupError(() => d3.push(ascii('[[')), 'LIMIT_DEPTH', 7);
});

test('SYRUP-STREAM-2: each push returns a new frozen array; empty chunks return a frozen empty array', () => {
  const d = createStreamDecoder();
  const e1 = d.push(new Uint8Array(0));
  assert.ok(Array.isArray(e1) && e1.length === 0 && Object.isFrozen(e1));
  const r1 = d.push(ascii('tt'));
  const r2 = d.push(ascii('tt'));
  assert.ok(r1 !== r2);
  assert.ok(Object.isFrozen(r1) && Object.isFrozen(r2));
  assert.equal(Object.getPrototypeOf(r1), Array.prototype);
  assert.deepStrictEqual([...r1], [true, true]);
  const e2 = d.push(ascii('['));
  assert.ok(Array.isArray(e2) && e2.length === 0 && Object.isFrozen(e2));
});

test('SYRUP-STREAM-3: a failing push returns no values, even those completed earlier in the chunk; the stored error is identical', () => {
  const d = createStreamDecoder();
  assert.equal(d.push(ascii('[')).length, 0);
  const e = expectSyrupError(() => d.push(ascii(']ttt}t')), 'UNEXPECTED_BYTE', 5);
  assert.equal(d.pending, 1, 'pending as of the last push that returned');
  for (const arg of [ascii('t'), new Uint8Array(0), undefined, null, 'x', 5, [0x74], {}]) {
    const again = catchError(() => pushU(d, arg));
    assert.ok(again === e, `stored error for ${String(arg)}`);
  }
  assert.equal(d.pending, 1);
});

test('SYRUP-STREAM-3: on a decoder that has not failed, a non-Uint8Array chunk throws TypeError and changes nothing', () => {
  const d = createStreamDecoder();
  assert.equal(d.push(ascii('[1')).length, 0);
  for (const arg of [undefined, null, '+', 5, [0x2b], new ArrayBuffer(1), new DataView(new ArrayBuffer(1)), new Int8Array([0x2b]), {}, () => 0]) {
    expectTypeError(() => pushU(d, arg), String(arg));
    assert.equal(d.pending, 2);
  }
  const r = d.push(ascii('+]t'));
  assert.equal(r.length, 2);
  assertDecodedEqual(r[0], [1n]);
  assert.equal(r[1], true);
  assert.equal(d.pending, 0);
  // Buffer and other subclasses are accepted
  const r2 = d.push(Buffer.from('f'));
  assert.deepStrictEqual([...r2], [false]);
  class Sub extends Uint8Array {}
  const r3 = d.push(new Sub([0x74]));
  assert.deepStrictEqual([...r3], [true]);
});

test('SYRUP-STREAM-4: push keeps no reference to its chunk', () => {
  const d = createStreamDecoder();
  const c1 = ascii('5"ab');
  assert.equal(d.push(c1).length, 0);
  c1.fill(0x78);
  const r = d.push(ascii('cde'));
  assert.deepStrictEqual([...r], ['abcde']);
  // bytes payload split across chunks
  const d2 = createStreamDecoder();
  const c2 = ascii('3:a');
  d2.push(c2);
  c2.fill(0);
  const r2 = d2.push(ascii('bc'));
  assert.equal(r2.length, 1);
  const v = r2[0];
  assert.ok(v instanceof Uint8Array);
  assert.equal(toHex(v), '616263');
  assertDecodedShape(v, [c2.buffer]);
  // a value completed in one chunk is not affected by mutating that chunk afterwards
  const c3 = ascii('[3:xyz]');
  const r3 = d2.push(c3);
  c3.fill(0);
  assert.equal(toHex(encode(r3[0] ?? false)), toHex(ascii('[3:xyz]')));
  // a view chunk: only its bytes count
  const backing = ascii('xx1+yy');
  const r4 = d2.push(backing.subarray(2, 4));
  assert.deepStrictEqual([...r4], [1n]);
});

test('SYRUP-STREAM-5: pending counts the bytes after the last completed value', () => {
  const d = createStreamDecoder();
  assert.equal(d.pending, 0);
  d.push(ascii('t[1+'));
  assert.equal(d.pending, 3);
  d.push(ascii('2+]1'));
  assert.equal(d.pending, 1);
  d.push(new Uint8Array(0));
  assert.equal(d.pending, 1);
  expectTypeError(() => pushU(d, 'x'));
  assert.equal(d.pending, 1);
  expectSyrupError(() => d.push(ascii('x')), 'UNEXPECTED_BYTE', 8);
  assert.equal(d.pending, 1);
});

test('SYRUP-STREAM-6: pending never exceeds M - 1 (D18: an unfinished value of exactly M bytes fails)', () => {
  for (const M of [1, 2, 3, 5, 9, 17]) {
    const d = createStreamDecoder({ maxValueBytes: M });
    // an unclosed list of t's
    let failedAt = -1;
    for (let i = 0; i < 40; i++) {
      const c = i === 0 ? ascii('[') : ascii('t');
      try {
        d.push(c);
      } catch (e) {
        assert.ok(e instanceof SyrupError);
        assert.equal(e.code, 'LIMIT_SIZE');
        assert.equal(e.offset, M);
        failedAt = i;
        break;
      }
      assert.ok(d.pending <= M - 1, `M=${M}: pending ${d.pending}`);
    }
    assert.equal(failedAt, M - 1, `M=${M}: fails on the push that delivers byte s + M - 1`);
  }
});

test('SYRUP-STREAM-2: S2 (V53 one byte per push) values are equal to the zoo', () => {
  const b = hex(V53_HEX);
  const d = createStreamDecoder();
  const out: SyrupValue[] = [];
  for (let i = 0; i < b.length; i++) out.push(...d.push(b.subarray(i, i + 1)));
  assert.equal(out.length, 1);
  assert.equal(toHex(encode(out[0] ?? false)), V53_HEX);
});
