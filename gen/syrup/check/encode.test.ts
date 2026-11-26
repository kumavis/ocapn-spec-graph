// Encoding requirements (SYRUP-ENC-1 to SYRUP-ENC-17) beyond table E:
// random values against the reference encoder, fault order, surrogates,
// floats, views, output ownership and the output limit.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decode, encode, SyrupError } from '../index.ts';
import type { EncodeOptions, SyrupStructEntry, SyrupValue } from '../index.ts';
import { assertPlainOwned, describe, expectSyrupError, hexOf, NOTHING, Rng, randomBigint, randomString, randomValue, thrownBy } from './helpers.ts';
import { ascii, hex, record, struct, symbol } from './notation.ts';
import { floatBytes, refBytes, refDecode, refEncode, utf8, wellFormed } from './ref.ts';

function encodeUnknown(v: unknown, o?: EncodeOptions): Uint8Array {
  const r: unknown = Reflect.apply(encode, undefined, o === undefined ? [v] : [v, o]);
  assert.ok(r instanceof Uint8Array);
  return r;
}

test('SYRUP-ENC-9, SYRUP-ENC-10, SYRUP-ENC-11, SYRUP-ENC-16: random values encode exactly as the reference encoder', () => {
  const rng = new Rng(1);
  for (let k = 0; k < 1500; k++) {
    const v = randomValue(rng, { maxDepth: 4, maxWidth: 4 });
    const want = refBytes(v);
    const got = encode(v);
    assertPlainOwned(got);
    assert.equal(hexOf(got), hexOf(want), `#${k}`);
  }
});

test('SYRUP-ENC-11: struct entry order never affects the output, and encode does not reorder the caller\'s entries', () => {
  const rng = new Rng(2);
  for (let k = 0; k < 400; k++) {
    const s = randomValue(rng, { maxDepth: 1, maxWidth: 6 });
    if (typeof s !== 'object' || Array.isArray(s) || s instanceof Uint8Array || Reflect.get(s, 'kind') !== 'struct') continue;
    const entries: SyrupStructEntry[] = [];
    const given: unknown = Reflect.get(s, 'entries');
    assert.ok(Array.isArray(given));
    for (const e of given) entries.push(e);
    const want = hexOf(encode(s));
    for (let i = 0; i < 4; i++) {
      const shuffled = [...entries];
      for (let j = shuffled.length - 1; j > 0; j--) {
        const r = rng.int(j + 1);
        const a = shuffled[j];
        const b = shuffled[r];
        if (a === undefined || b === undefined) continue;
        shuffled[j] = b;
        shuffled[r] = a;
      }
      const snapshot = [...shuffled];
      // a mutable, unfrozen struct literal
      const lit = { kind: 'struct' as const, entries: shuffled };
      assert.equal(hexOf(encode(lit)), want);
      assert.deepEqual(lit.entries, snapshot, 'encode must not mutate its argument');
    }
  }
});

test('SYRUP-ENC-15, SYRUP-ENC-17, SYRUP-ENC-14: random values with injected faults and random limits report the reference walk\'s first fault', () => {
  const rng = new Rng(3);
  const faults: Array<() => unknown> = [
    () => undefined,
    () => null,
    () => ({}),
    () => Symbol('u'),
    () => Symbol.iterator,
    () => '\uD800',
    () => 'ok\uDFFF',
    () => Symbol.for('\uDBFF'),
    () => ({ kind: 'struct', entries: [[1n]] }),
    () => ({ kind: 'struct', entries: 'x' }),
    () => ({ kind: 'record', label: 1n }),
    () => ({ kind: 'list' }),
    () => struct([['k', 1n], ['k', 2n]]),
    () => struct([[NaN, 1n], [NaN, 2n]]),
    () => new Map(),
    () => () => 1,
  ];
  const inject = (v: unknown, depth: number): unknown => {
    if (rng.bool(0.08)) return rng.pick(faults)();
    if (depth > 4) return v;
    if (Array.isArray(v)) {
      const out: unknown[] = v.map((x) => inject(x, depth + 1));
      if (rng.bool(0.05)) out.push(out); // a cycle
      return out;
    }
    if (typeof v === 'object' && v !== null && !(v instanceof Uint8Array)) {
      const kind: unknown = Reflect.get(v, 'kind');
      if (kind === 'struct') {
        const entries: unknown = Reflect.get(v, 'entries');
        assert.ok(Array.isArray(entries));
        const es: unknown[][] = entries.map((e: unknown) => {
          assert.ok(Array.isArray(e));
          return [inject(e[0], depth + 1), inject(e[1], depth + 1)];
        });
        if (rng.bool(0.1) && es.length > 0) es.push([es[0]?.[0], 9n]);
        return { kind: 'struct', entries: es };
      }
      if (kind === 'record') {
        const fields: unknown = Reflect.get(v, 'fields');
        assert.ok(Array.isArray(fields));
        return { kind: 'record', label: inject(Reflect.get(v, 'label'), depth + 1), fields: fields.map((f: unknown) => inject(f, depth + 1)) };
      }
    }
    return v;
  };
  let faulted = 0;
  for (let k = 0; k < 2500; k++) {
    const base = randomValue(rng, { maxDepth: 4, maxWidth: 4, allowDuplicates: true });
    const v = inject(base, 0);
    const size = refEncode(v, { maxDepth: 1000, maxOutputBytes: 2 ** 52 });
    const opts: EncodeOptions = {
      maxDepth: rng.bool(0.3) ? rng.range(0, 4) : 128,
      maxOutputBytes: rng.bool(0.4) ? rng.range(1, size.ok ? size.bytes.length + 2 : 80) : 268435456,
    };
    const want = refEncode(v, opts);
    const t = thrownBy(() => encodeUnknown(v, opts));
    if (want.ok) {
      assert.equal(t, NOTHING, `#${k}: ${describe(t)}`);
      assert.equal(hexOf(encodeUnknown(v, opts)), hexOf(want.bytes), `#${k}`);
    } else {
      faulted++;
      assert.ok(t instanceof SyrupError, `#${k}: expected ${want.code}, got ${describe(t)}`);
      assert.equal(t.code, want.code, `#${k} opts ${JSON.stringify(opts)}`);
      assert.equal(t.offset, undefined, 'SYRUP-ERR-4');
    }
  }
  assert.ok(faulted > 500, `only ${faulted} faulty cases`);
});

test('SYRUP-ENC-7: random strings and symbol names of surrogate boundary code units: LONE_SURROGATE iff not well-formed', () => {
  const rng = new Rng(4);
  const units = [0x61, 0xd7ff, 0xd800, 0xd801, 0xdbfe, 0xdbff, 0xdc00, 0xdc01, 0xdffe, 0xdfff, 0xe000, 0xfffd, 0xffff];
  const isWellFormed: unknown = Reflect.get(String.prototype, 'isWellFormed');
  let bad = 0;
  for (let k = 0; k < 3000; k++) {
    let s = '';
    const n = rng.range(1, 6);
    for (let i = 0; i < n; i++) s += String.fromCharCode(rng.pick(units));
    const wf = wellFormed(s);
    if (typeof isWellFormed === 'function') assert.equal(Reflect.apply(isWellFormed, s, []), wf, 'reference predicate');
    for (const v of [s, Symbol.for(s), [s], struct([[s, 1n]]), record(s)]) {
      if (wf) assert.equal(hexOf(encode(v)), hexOf(refBytes(v)));
      else {
        bad++;
        expectSyrupError(() => encode(v), 'LONE_SURROGATE', undefined, JSON.stringify(s));
      }
    }
  }
  assert.ok(bad > 1000);
});

test('SYRUP-ENC-5, SYRUP-ENC-6: strings and symbols encode as UTF-8 byte length, type byte, UTF-8 bytes', () => {
  const rng = new Rng(5);
  for (let k = 0; k < 1500; k++) {
    const s = randomString(rng, 20);
    const u = utf8(s);
    assert.equal(hexOf(encode(s)), hexOf(ascii(`${u.length}"`)) + hexOf(u));
    assert.equal(hexOf(encode(symbol(s))), hexOf(ascii(`${u.length}'`)) + hexOf(u));
    assert.equal(hexOf(encode(Symbol.for(s))), hexOf(ascii(`${u.length}'`)) + hexOf(u));
  }
  assert.equal(hexOf(encode('﻿x')), '3422efbbbf78', 'U+FEFF is content');
  assert.equal(hexOf(encode('\u0000\u0000')), '32220000');
});

test('SYRUP-ENC-2: integers are decimal digits without leading zeros, then + or -', () => {
  const rng = new Rng(6);
  const cases = [0n, 1n, -1n, 9n, 10n, -10n, 2n ** 64n, -(2n ** 64n), 10n ** 300n, -(10n ** 300n) + 1n];
  for (let k = 0; k < 1000; k++) cases.push(randomBigint(rng));
  for (const n of cases) {
    const want = n < 0n ? `${(-n).toString()}-` : `${n.toString()}+`;
    assert.equal(Buffer.from(encode(n)).toString('latin1'), want);
  }
});

test('SYRUP-ENC-3, SYRUP-ENC-4: random 8-byte patterns: every number encodes bit-exactly, every NaN canonically', () => {
  const rng = new Rng(7);
  for (let k = 0; k < 5000; k++) {
    const b = rng.bytes(8);
    if (k % 3 === 0) {
      // force a NaN or an infinity
      b[0] = ((b[0] ?? 0) & 0x80) | 0x7f;
      b[1] = (b[1] ?? 0) | 0xf0;
    }
    const x = new DataView(b.buffer).getFloat64(0);
    const out = encode(x);
    assert.equal(out.length, 9);
    assert.equal(out[0], 0x44);
    if (Number.isNaN(x)) assert.equal(hexOf(out.subarray(1)), '7ff8000000000000');
    else assert.equal(hexOf(out.subarray(1)), hexOf(floatBytes(x)));
  }
  assert.equal(hexOf(encode(-0)), '448000000000000000');
  assert.equal(hexOf(encode(Infinity)), '447ff0000000000000');
  assert.equal(hexOf(encode(-Infinity)), '44fff0000000000000');
  assert.equal(hexOf(encode(-NaN)), '447ff8000000000000');
});

test('SYRUP-ENC-8, SYRUP-ENC-16: byte arrays: exactly the view, from Buffers, pooled Buffers and subarrays; output shares nothing with the input', () => {
  const rng = new Rng(8);
  for (let k = 0; k < 500; k++) {
    const data = rng.bytes(rng.int(40));
    const big = new Uint8Array(data.length + 16);
    const off = rng.int(8);
    big.set(data, off);
    const views: Uint8Array[] = [data, big.subarray(off, off + data.length), Buffer.from(data), Buffer.from(big.buffer, off, data.length)];
    for (const view of views) {
      const before = hexOf(big) + hexOf(data);
      const out = encode(view);
      assertPlainOwned(out);
      assert.notEqual(out.buffer, view.buffer);
      assert.equal(hexOf(out), hexOf(ascii(`${data.length}:`)) + hexOf(data));
      assert.equal(hexOf(big) + hexOf(data), before, 'input not mutated');
      out.fill(0x7a);
      assert.equal(hexOf(view), hexOf(data), 'mutating the output does not change the input');
      const inList = encode([view, view]);
      assertPlainOwned(inList);
    }
  }
});

test('SYRUP-ENC-16: every call returns a new plain Uint8Array owning its buffer, even when the value holds Buffers', () => {
  const v: SyrupValue = [Buffer.from('abc'), struct([[Buffer.from('k'), Buffer.from('v')]])];
  const a = encode(v);
  const b = encode(v);
  assertPlainOwned(a);
  assertPlainOwned(b);
  assert.notEqual(a, b);
  assert.notEqual(a.buffer, b.buffer);
  assert.equal(hexOf(a), hexOf(b));
  for (const x of [true, 1n, 1.5, 'a', symbol('a'), hex(''), [], struct([]), record(1n)]) {
    const o1 = encode(x);
    const o2 = encode(x);
    assertPlainOwned(o1);
    assert.notEqual(o1.buffer, o2.buffer);
  }
});

test('SYRUP-ENC-12: keys are duplicates iff their encodings are byte-identical', () => {
  const dupPairs: Array<[SyrupValue, SyrupValue]> = [
    ['a', 'a'],
    [NaN, -NaN],
    [hex('0102'), Buffer.from([1, 2])],
    [hex('00010203').subarray(1, 3), hex('0102')],
    [[1n, 'x'], [1n, 'x']],
    [struct([['b', 1n], ['a', 2n]]), struct([['a', 2n], ['b', 1n]])],
    [record(symbol('r'), [1n]), record(symbol('r'), [1n])],
    [symbol('s'), Symbol.for('s')],
    [1n, 1n],
  ];
  for (const [k1, k2] of dupPairs) {
    expectSyrupError(() => encode(struct([[k1, 1n], [k2, 2n]])), 'DUPLICATE_KEY', undefined);
    expectSyrupError(() => encode(struct([['z', 0n], [k1, 1n], ['y', 0n], [k2, 2n]])), 'DUPLICATE_KEY', undefined);
    expectSyrupError(() => encode([struct([[k1, 1n], [k2, 1n]])]), 'DUPLICATE_KEY', undefined);
  }
  const distinct: Array<[SyrupValue, SyrupValue]> = [
    [0, -0],
    [1n, 1],
    ['a', symbol('a')],
    ['a', hex('61')],
    [[], struct([])],
    [true, false],
    [-1n, 1n],
  ];
  for (const [k1, k2] of distinct) {
    const out = encode(struct([[k1, 1n], [k2, 2n]]));
    assert.equal(hexOf(out), hexOf(refBytes(struct([[k1, 1n], [k2, 2n]]))));
  }
});

test('SYRUP-ENC-13: values that are none of the recognised types throw INVALID_VALUE, at any depth', () => {
  const bad: unknown[] = [
    undefined, null, {}, () => 1, new Map(), new Set(), new Date(0), Object(1n), Object('s'), { kind: 'list' }, { kind: 'Struct', entries: [] },
    { kind: 'struct', entries: [[1n, 2n, 3n]] }, { kind: 'struct', entries: [[]] }, { kind: 'struct', entries: {} }, { kind: 'struct', entries: [null] },
    { kind: 'record', label: 1n, fields: {} }, { kind: 'record', label: 1n, fields: 'ab' }, Symbol('x'), Symbol.asyncIterator, Symbol.hasInstance,
    new ArrayBuffer(1), new DataView(new ArrayBuffer(1)), new Uint16Array(1), new Int8Array(1),
  ];
  for (const b of bad) {
    for (const v of [b, [b], [1n, [b]], { kind: 'struct', entries: [['k', b]] }, { kind: 'struct', entries: [[b, 1n]] }, { kind: 'record', label: b, fields: [] }, { kind: 'record', label: 1n, fields: [1n, b] }]) {
      expectSyrupError(() => encodeUnknown(v), 'INVALID_VALUE', undefined, Object.prototype.toString.call(b));
    }
  }
  // array holes, and a pair with a hole
  expectSyrupError(() => encodeUnknown([1n, , 2n]), 'INVALID_VALUE', undefined);
  expectSyrupError(() => encodeUnknown({ kind: 'struct', entries: [[, 1n]] }), 'INVALID_VALUE', undefined);
  const sparse: unknown[] = [];
  sparse.length = 3;
  expectSyrupError(() => encodeUnknown(sparse), 'INVALID_VALUE', undefined);
  // recognised objects: kind with genuine shapes, including unfrozen object literals
  assert.equal(hexOf(encodeUnknown({ kind: 'struct', entries: [['a', 1n]] })), '7b3122613' + '12b7d');
  assert.equal(hexOf(encodeUnknown({ kind: 'record', label: 1n, fields: [] })), '3c312b3e');
});

test('SYRUP-ENC-14: depth counts every list, struct and record on the path, counting itself', () => {
  const v1: SyrupValue = struct([[0n, [record(symbol('r'), [[]])]]]); // struct > list > record > list: depth 4
  assert.equal(hexOf(encode(v1, { maxDepth: 4 })), hexOf(refBytes(v1)));
  expectSyrupError(() => encode(v1, { maxDepth: 3 }), 'LIMIT_DEPTH', undefined);
  const v2: SyrupValue = record(record(record(1n))); // labels count
  assert.equal(hexOf(encode(v2, { maxDepth: 3 })), '3c3c3c312b3e3e3e');
  expectSyrupError(() => encode(v2, { maxDepth: 2 }), 'LIMIT_DEPTH', undefined);
  const v3: SyrupValue = struct([[struct([[[], 1n]]), 1n]]); // keys count
  expectSyrupError(() => encode(v3, { maxDepth: 2 }), 'LIMIT_DEPTH', undefined);
  assert.equal(hexOf(encode(v3, { maxDepth: 3 })), hexOf(refBytes(v3)));
  // scalars are fine at depth 0; any container fails
  for (const s of [true, 0n, 0, '', symbol(''), hex('')]) assert.equal(hexOf(encode(s, { maxDepth: 0 })), hexOf(refBytes(s)));
  for (const c of [[], struct([]), record(1n)]) expectSyrupError(() => encode(c, { maxDepth: 0 }), 'LIMIT_DEPTH', undefined);
  // cycles through structs and records never loop
  const s: { kind: 'struct'; entries: Array<[SyrupValue, SyrupValue]> } = { kind: 'struct', entries: [] };
  s.entries.push([1n, s]);
  expectSyrupError(() => encode(s), 'LIMIT_DEPTH', undefined);
  const r: { kind: 'record'; label: SyrupValue; fields: SyrupValue[] } = { kind: 'record', label: 1n, fields: [] };
  r.fields.push(r);
  expectSyrupError(() => encode(r, { maxDepth: 1000 }), 'LIMIT_DEPTH', undefined);
  expectSyrupError(() => encode(r, { maxDepth: 1000, maxOutputBytes: 100 }), 'LIMIT_SIZE', undefined);
});

test('SYRUP-ENC-17: encode succeeds iff the encoding is at most maxOutputBytes; shared subvalues count each time', () => {
  const rng = new Rng(9);
  for (let k = 0; k < 600; k++) {
    const v = randomValue(rng, { maxDepth: 3, maxWidth: 4 });
    const n = refBytes(v).length;
    assert.equal(encode(v, { maxOutputBytes: n }).length, n);
    if (n > 1) expectSyrupError(() => encode(v, { maxOutputBytes: n - 1 }), 'LIMIT_SIZE', undefined);
  }
  const x = 'x'.repeat(100); // 104 bytes
  const shared: SyrupValue = [x, x, x];
  assert.equal(encode(shared, { maxOutputBytes: 314 }).length, 314);
  expectSyrupError(() => encode(shared, { maxOutputBytes: 313 }), 'LIMIT_SIZE', undefined);
  // the count is checked when each value is reached: a later fault is not reached
  expectSyrupError(() => encodeUnknown(['y'.repeat(20), undefined], { maxOutputBytes: 20 }), 'LIMIT_SIZE', undefined);
  expectSyrupError(() => encodeUnknown(['y'.repeat(20), undefined], { maxOutputBytes: 25 }), 'INVALID_VALUE', undefined);
  expectSyrupError(() => encodeUnknown([[[]], '\uD800'], { maxOutputBytes: 5 }), 'LIMIT_SIZE', undefined);
  expectSyrupError(() => encodeUnknown([[[]], '\uD800'], { maxOutputBytes: 6 }), 'LONE_SURROGATE', undefined);
});

test('SYRUP-ENC-17: exponentially shared values throw LIMIT_SIZE quickly instead of running out of memory', () => {
  let v: SyrupValue = 'z'.repeat(1000);
  for (let i = 0; i < 64; i++) v = [v, v, v];
  for (const L of [1, 1000, 2 ** 16, 2 ** 20]) expectSyrupError(() => encode(v, { maxOutputBytes: L }), 'LIMIT_SIZE', undefined);
});

test('SYRUP-ENC-1, SYRUP-DEC-17: every value round-trips: decode(encode(v)) re-encodes identically and deep-equals the normalised value', () => {
  const rng = new Rng(10);
  for (let k = 0; k < 1500; k++) {
    const v = randomValue(rng, { maxDepth: 4, maxWidth: 4 });
    const b = encode(v);
    const back = decode(b);
    assert.equal(hexOf(encode(back)), hexOf(b));
    const normalised = decodeRef(b);
    assert.deepStrictEqual(back, normalised);
  }
  assert.equal(hexOf(encode(false)), '66');
  assert.equal(hexOf(encode(true)), '74');
});

function decodeRef(b: Uint8Array): SyrupValue {
  const r = refDecode(b);
  if (!r.ok) throw new Error(r.code);
  return r.value;
}
