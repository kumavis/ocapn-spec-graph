// Stream decoder: SYRUP-STREAM-1..6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStreamDecoder, decodePrefix, SyrupError } from '../index.ts';
import type { DecodeOptions, SyrupValue, SyrupStreamDecoder } from '../index.ts';
import { ascii, concat, hex, Prng, expectSyrupError, catchError, refEncode, randValue, normalize, pushUnknown, assertDecodedShape } from './helpers.ts';

function nth<T>(xs: readonly T[], i: number): T {
  const x = xs[i];
  if (x === undefined) throw new Error(`no element ${i}`);
  return x;
}

/** Random split of b into chunks (some empty). */
function randomChunks(r: Prng, b: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  let i = 0;
  while (i < b.length) {
    const mode = r.int(4);
    const n = mode === 0 ? 0 : mode === 1 ? 1 : r.int(12);
    out.push(b.subarray(i, Math.min(b.length, i + n)));
    i += n;
  }
  if (r.bool()) out.push(new Uint8Array(0));
  return out;
}

interface Expected {
  readonly values: SyrupValue[];
  /** end index (exclusive) of each value in S */
  readonly ends: number[];
}

function expectedFromPrefix(s: Uint8Array, opts?: DecodeOptions): Expected & { readonly error?: { code: string; offset: number; at: number } } {
  const values: SyrupValue[] = [];
  const ends: number[] = [];
  let start = 0;
  while (start < s.length) {
    let res;
    try {
      res = decodePrefix(s.subarray(start), opts);
    } catch (e) {
      if (!(e instanceof SyrupError) || e.offset === undefined) throw e;
      // find the first length at which decodePrefix from `start` throws: the byte that brings the fault
      let at = start + 1;
      for (; at <= s.length; at++) {
        try {
          decodePrefix(s.subarray(start, at), opts);
        } catch {
          break;
        }
      }
      return { values, ends, error: { code: e.code, offset: start + e.offset, at } };
    }
    if (res.status === 'incomplete') break;
    values.push(res.value);
    start += res.consumed;
    ends.push(start);
  }
  return { values, ends };
}

function makeStream(r: Prng, n: number): Uint8Array {
  const parts: Uint8Array[] = [];
  for (let i = 0; i < n; i++) parts.push(refEncode(randValue(r, 3)));
  return concat(...parts);
}

test('SYRUP-STREAM-1: output equals repeated decodePrefix over the concatenation', () => {
  const d = createStreamDecoder();
  assert.deepStrictEqual(d.push(ascii('t1+f[]')), [true, 1n, false, []]);
  assert.deepStrictEqual(d.push(ascii('3:ab')), []);
  assert.deepStrictEqual(d.push(ascii('c<1\'x>')), [hex('616263'), { kind: 'record', label: { kind: 'symbol', name: 'x' }, fields: [] }]);
  // each value's s is its own start: maxValueBytes applies per value, offsets absolute
  const e = createStreamDecoder({ maxValueBytes: 3 });
  assert.deepStrictEqual(e.push(ascii('t1+[t]')), [true, 1n, [true]]);
  expectSyrupError(() => e.push(ascii('[tt]')), 'LIMIT_SIZE', 9);
  const f = createStreamDecoder({ maxDepth: 1 });
  assert.deepStrictEqual(f.push(ascii('[][]')), [[], []]);
  expectSyrupError(() => f.push(ascii('[[]]')), 'LIMIT_DEPTH', 5);
});

test('SYRUP-STREAM-1, SYRUP-STREAM-2: values and completion points do not depend on chunking', () => {
  const r = new Prng(201);
  for (let iter = 0; iter < 150; iter++) {
    const s = makeStream(r, 1 + r.int(6));
    const exp = expectedFromPrefix(s);
    assert.equal(exp.ends[exp.ends.length - 1], s.length);
    for (let k = 0; k < 4; k++) {
      const d = createStreamDecoder();
      let pos = 0;
      let vi = 0;
      for (const c of randomChunks(r, s)) {
        const got = d.push(c);
        pos += c.length;
        assert.ok(Object.isFrozen(got), 'push result must be frozen');
        const want: SyrupValue[] = [];
        while (vi < exp.values.length && (exp.ends[vi] ?? Infinity) <= pos) want.push(nth(exp.values, vi++));
        assert.deepStrictEqual(got, want);
        for (const v of got) assertDecodedShape(v, c, s);
        const lastEnd = vi === 0 ? 0 : (exp.ends[vi - 1] ?? 0);
        assert.equal(d.pending, pos - lastEnd, 'SYRUP-STREAM-5 pending');
      }
      assert.equal(vi, exp.values.length);
      assert.equal(d.pending, 0);
    }
  }
});

test('SYRUP-STREAM-2: each push returns a new frozen array, empty when nothing completes', () => {
  const d = createStreamDecoder();
  const a = d.push(new Uint8Array(0));
  const b = d.push(new Uint8Array(0));
  assert.deepStrictEqual(a, []);
  assert.ok(Object.isFrozen(a) && Object.isFrozen(b));
  assert.notEqual(a, b);
  const c = d.push(ascii('[1+'));
  assert.deepStrictEqual(c, []);
  assert.notEqual(c, a);
  const e = d.push(ascii(']t'));
  assert.deepStrictEqual(e, [[1n], true]);
  assert.ok(Object.isFrozen(e));
  assert.equal(Object.getPrototypeOf(e), Array.prototype);
});

test('SYRUP-STREAM-3: a fault is thrown by the push that brings it, identically for every chunking', () => {
  const r = new Prng(202);
  const faults = ['x', '01+', '0-', '{1"b1+1"a1+}', '<>', '{1"a}', '[1+}', 'F', '#', '1"\u0000', '[[[[[', '9999999999:'];
  const limits: DecodeOptions = { maxDepth: 4, maxValueBytes: 1000 };
  let checked = 0;
  for (let iter = 0; iter < 200; iter++) {
    const pre = makeStream(r, r.int(4));
    let bad = ascii(r.pick(faults));
    if (r.int(4) === 0) bad = concat(ascii('2"'), hex('c328'));
    if (r.int(5) === 0) bad = hex('447ff8000000000001');
    if (r.int(6) === 0) bad = hex('3122ff');
    const s = concat(pre, bad, makeStream(r, 2));
    const exp = expectedFromPrefix(s, limits);
    if (exp.error === undefined) continue;
    const err = exp.error;
    checked++;
    for (let k = 0; k < 4; k++) {
      const d = createStreamDecoder(limits);
      let pos = 0;
      let vi = 0;
      let thrown: unknown = undefined;
      let pendingBefore = 0;
      for (const c of randomChunks(r, s)) {
        if (thrown !== undefined) {
          const again = catchError(() => d.push(c));
          assert.equal(again, thrown, 'later pushes throw the identical error');
          assert.equal(d.pending, pendingBefore);
          continue;
        }
        const before = pos;
        pos += c.length;
        if (before < err.at && err.at <= pos) {
          pendingBefore = d.pending;
          thrown = expectSyrupError(() => d.push(c), narrowCode(err.code), err.offset);
          assert.equal(d.pending, pendingBefore, 'failed push leaves pending unchanged');
          continue;
        }
        const got = d.push(c);
        const want: SyrupValue[] = [];
        while (vi < exp.values.length && (exp.ends[vi] ?? Infinity) <= pos) want.push(nth(exp.values, vi++));
        assert.deepStrictEqual(got, want);
      }
      assert.notEqual(thrown, undefined, 'some push must throw');
      const last = catchError(() => d.push(new Uint8Array(0)));
      assert.equal(last, thrown);
      const last2 = catchError(() => d.push(ascii('t')));
      assert.equal(last2, thrown);
    }
  }
  assert.ok(checked > 100);
});

function narrowCode(c: string): Parameters<typeof expectSyrupError>[1] {
  const codes = ['UNEXPECTED_BYTE', 'UNSUPPORTED_TYPE', 'TRUNCATED', 'TRAILING_BYTES', 'LEADING_ZERO', 'NEGATIVE_ZERO', 'NON_CANONICAL_NAN', 'INVALID_UTF8', 'UNSORTED_KEYS', 'STRUCT_MISSING_VALUE', 'RECORD_MISSING_LABEL', 'LIMIT_DIGITS', 'LIMIT_SIZE', 'INVALID_VALUE', 'LONE_SURROGATE', 'DUPLICATE_KEY', 'LIMIT_DEPTH'] as const;
  const found = codes.find((x) => x === c);
  if (found === undefined) throw new Error(`unknown code ${c}`);
  return found;
}

test('SYRUP-STREAM-3: a failing push returns no values, even ones completed earlier in its chunk', () => {
  const d = createStreamDecoder();
  assert.deepStrictEqual(d.push(ascii('t')), [true]);
  const e = expectSyrupError(() => d.push(ascii('f1+[]x')), 'UNEXPECTED_BYTE', 6);
  assert.equal(d.pending, 0);
  assert.equal(catchError(() => d.push(ascii('t'))), e);
  // size check (SYRUP-DEC-2) triggers the throw without payload bytes
  const g = createStreamDecoder();
  assert.deepStrictEqual(g.push(ascii('[]')), [[]]);
  expectSyrupError(() => g.push(ascii('16777217:')), 'LIMIT_SIZE', 2 + 16777216);
  assert.equal(g.pending, 0);
  // DEC-1 size check fires once byte s+M-1 has arrived and the value is unfinished
  const h = createStreamDecoder({ maxValueBytes: 2 });
  assert.deepStrictEqual(h.push(ascii('[')), []);
  assert.equal(h.pending, 1);
  expectSyrupError(() => h.push(ascii('[')), 'LIMIT_SIZE', 2);
  assert.equal(h.pending, 1);
});

test('SYRUP-STREAM-3: after failure, push throws without examining its chunk', () => {
  const d = createStreamDecoder();
  const e = expectSyrupError(() => d.push(ascii('x')), 'UNEXPECTED_BYTE', 0);
  for (const c of [ascii('t'), new Uint8Array(0), ascii('}}}}'), new Uint8Array(1 << 20)]) {
    assert.equal(catchError(() => d.push(c)), e);
  }
});

test('SYRUP-STREAM-4: push keeps no reference to its chunk', () => {
  const d = createStreamDecoder();
  const c1 = ascii('5:ab');
  assert.deepStrictEqual(d.push(c1), []);
  c1.fill(0x5d);
  const c2 = ascii('cde');
  const got = d.push(c2);
  assert.deepStrictEqual(got, [ascii('abcde')]);
  c2.fill(0);
  assert.deepStrictEqual(got, [ascii('abcde')]);
  const v = got[0];
  if (!(v instanceof Uint8Array)) assert.fail('bytes expected');
  assert.notEqual(v.buffer, c1.buffer);
  assert.notEqual(v.buffer, c2.buffer);
  assert.equal(v.byteOffset, 0);
  assert.equal(v.byteLength, v.buffer.byteLength);
  // a partially-buffered struct key/number survives chunk mutation
  const e = createStreamDecoder();
  const k = ascii('{1"b1+12');
  e.push(k);
  k.fill(0x78);
  assert.deepStrictEqual(e.push(ascii('"cccccccccccc0+}')), [{ kind: 'struct', entries: [['b', 1n], ['cccccccccccc', 0n]] }]);
  // values completed in one push are unaffected by later chunk mutation
  const c3 = ascii('3"abc');
  const out = e.push(c3);
  c3.fill(0);
  assert.deepStrictEqual(out, ['abc']);
});

test('SYRUP-STREAM-5: pending counts bytes after the last completed value', () => {
  const d = createStreamDecoder();
  assert.equal(d.pending, 0);
  d.push(ascii('t1'));
  assert.equal(d.pending, 1);
  d.push(ascii('0'));
  assert.equal(d.pending, 2);
  d.push(ascii('+[1+'));
  assert.equal(d.pending, 3);
  d.push(ascii(']'));
  assert.equal(d.pending, 0);
  d.push(ascii('{'));
  assert.equal(d.pending, 1);
  catchError(() => d.push(ascii('}}')));
  assert.equal(d.pending, 1, 'failed push leaves pending unchanged');
});

test('SYRUP-STREAM-6: pending never exceeds M - 1', () => {
  const r = new Prng(206);
  for (const M of [1, 2, 3, 8, 20]) {
    const d = createStreamDecoder({ maxValueBytes: M });
    let max = 0;
    let threw = false;
    const s = makeStream(r, 30);
    for (let i = 0; i < s.length && !threw; i++) {
      try {
        d.push(s.subarray(i, i + 1));
      } catch (e) {
        assert.ok(e instanceof SyrupError);
        assert.equal(e.code, 'LIMIT_SIZE');
        threw = true;
      }
      max = Math.max(max, d.pending);
    }
    assert.ok(max <= M - 1, `M=${M}: pending reached ${max}`);
  }
  // an over-long byte string fed one byte at a time
  const d = createStreamDecoder({ maxValueBytes: 10 });
  const s = ascii('20:aaaaaaaaaaaaaaaaaaaa');
  let caught: unknown;
  for (let i = 0; i < s.length && caught === undefined; i++) {
    caught = catchError0(() => d.push(s.subarray(i, i + 1)));
    assert.ok(d.pending <= 9);
  }
  assert.ok(caught instanceof SyrupError && caught.code === 'LIMIT_SIZE' && caught.offset === 10);
});

function catchError0(fn: () => unknown): unknown {
  try {
    fn();
    return undefined;
  } catch (e) {
    return e;
  }
}

test('SYRUP-STREAM-1, SYRUP-OPT-3: a push rejected with TypeError is not part of S', () => {
  const d: SyrupStreamDecoder = createStreamDecoder();
  d.push(ascii('[1+'));
  for (const bad of ['t', [0x74], new ArrayBuffer(1), null, undefined, new DataView(new ArrayBuffer(1)), new Int8Array(1)]) {
    assert.throws(() => pushUnknown(d, bad), TypeError);
  }
  assert.equal(d.pending, 3);
  assert.deepStrictEqual(d.push(ascii(']')), [[1n]]);
});

test('SYRUP-STREAM-2: random values round-trip through one-byte chunks', () => {
  const r = new Prng(207);
  const vals: SyrupValue[] = [];
  for (let i = 0; i < 40; i++) vals.push(randValue(r, 3, { exoticBytes: true }));
  const s = concat(...vals.map((v) => refEncode(v)));
  const d = createStreamDecoder();
  const got: SyrupValue[] = [];
  for (let i = 0; i < s.length; i++) got.push(...d.push(s.subarray(i, i + 1)));
  assert.deepStrictEqual(got, vals.map((v) => normalize(v)));
});
