// Encoding requirements SYRUP-ENC-1..16.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { encode, decode, symbol, struct, record } from '../index.ts';
import type { SyrupValue, SyrupStruct } from '../index.ts';
import {
  hex,
  toHex,
  ascii,
  utf8,
  f64,
  f64bits,
  NaNp,
  Prng,
  callUnknown,
  expectSyrupError,
  assertOwnedPlainBytes,
  refEncode,
  randValue,
  nestedLists,
  catchError,
} from './helpers.ts';

const enc = (v: SyrupValue): string => toHex(encode(v));
const encA = (v: SyrupValue): string => Buffer.from(encode(v)).toString('latin1');

test('SYRUP-ENC-1: booleans', () => {
  assert.equal(enc(false), '66');
  assert.equal(enc(true), '74');
});

test('SYRUP-ENC-2: bigints as decimal digits with + or -', () => {
  assert.equal(encA(0n), '0+');
  assert.equal(encA(-0n), '0+');
  assert.equal(encA(7n), '7+');
  assert.equal(encA(10n), '10+');
  assert.equal(encA(-10n), '10-');
  assert.equal(encA(-1n), '1-');
  const big = 10n ** 400n + 12345n;
  assert.equal(encA(big), `${big}+`);
  assert.equal(encA(-big), `${big}-`);
  const r = new Prng(2);
  for (let i = 0; i < 500; i++) {
    let n = BigInt(r.u32()) * BigInt(r.u32()) * BigInt(r.u32());
    if (r.bool()) n = -n;
    assert.equal(encA(n), n < 0n ? `${-n}-` : `${n}+`);
  }
});

test('SYRUP-ENC-3: numbers as D + big-endian binary64', () => {
  assert.equal(enc(-0), '448000000000000000');
  assert.equal(enc(0), '440000000000000000');
  assert.equal(enc(Infinity), '447ff0000000000000');
  assert.equal(enc(-Infinity), '44fff0000000000000');
  assert.equal(enc(-5e-324), '448000000000000001');
  assert.equal(enc(1.5), '443ff8000000000000');
  const r = new Prng(3);
  for (let i = 0; i < 2000; i++) {
    const x = f64(toHex(r.bytes(8)));
    if (Number.isNaN(x)) continue;
    assert.equal(enc(x), `44${f64bits(x)}`);
  }
});

test('SYRUP-ENC-4: every NaN encodes canonically', () => {
  const nans = [NaN, NaNp, -NaN, f64('fff8000000000000'), f64('7ff0000000000001'), f64('fff0000000000001'), f64('7fffffffffffffff'), f64('ffffffffffffffff'), 0 / 0];
  const r = new Prng(4);
  for (let i = 0; i < 200; i++) {
    const b = r.bytes(8);
    b[0] = (b[0] ?? 0) | 0x7f;
    b[1] = (b[1] ?? 0) | 0xf0;
    if (((b[1] ?? 0) & 0x0f) === 0 && b.subarray(2).every((x) => x === 0)) b[7] = 1;
    nans.push(new DataView(b.buffer).getFloat64(0));
  }
  for (const x of nans) {
    assert.ok(Number.isNaN(x));
    assert.equal(enc(x), '447ff8000000000000');
  }
});

test('SYRUP-ENC-5: strings as UTF-8 byte length, ", bytes', () => {
  assert.equal(encA(''), '0"');
  assert.equal(enc('﻿a'), '3422efbbbf61');
  assert.equal(enc('\u0000\u0000'), '32220000');
  assert.equal(enc('\u{10FFFF}'), '3422f48fbfbf');
  const long = 'x'.repeat(1234);
  assert.equal(encA(long), `1234"${long}`);
  const r = new Prng(5);
  for (let i = 0; i < 300; i++) {
    let s = '';
    const n = r.int(30);
    for (let j = 0; j < n; j++) {
      let cp = r.int(0x110000);
      if (cp >= 0xd800 && cp <= 0xdfff) cp = 0x263a;
      s += String.fromCodePoint(cp);
    }
    const u = utf8(s);
    assert.equal(enc(s), toHex(ascii(`${u.length}"`)) + toHex(u));
  }
});

test('SYRUP-ENC-6: symbols like strings with \'', () => {
  assert.equal(encA(symbol('')), "0'");
  assert.equal(encA(symbol('op:deliver')), "10'op:deliver");
  assert.equal(enc(symbol('ä')), toHex(ascii("2'")) + 'c3a4');
  assert.equal(enc({ kind: 'symbol', name: '﻿' }), toHex(ascii("3'")) + 'efbbbf');
});

test('SYRUP-ENC-7: lone surrogates throw LONE_SURROGATE', () => {
  for (const s of ['\uD800', '\uDFFF', 'a\uD83D', '\uDE00a', '\uDE00\uD83D', 'ok\uD800ok']) {
    expectSyrupError(() => encode(s), 'LONE_SURROGATE', undefined, JSON.stringify(s));
    expectSyrupError(() => encode(symbol(s)), 'LONE_SURROGATE', undefined, JSON.stringify(s));
    expectSyrupError(() => encode([1n, record(symbol('x'), [s])]), 'LONE_SURROGATE', undefined);
  }
  // a correctly paired surrogate is fine
  assert.equal(enc('😀'), '3422f09f9880');
});

test('SYRUP-ENC-8: any Uint8Array view encodes exactly its bytes', () => {
  assert.equal(encA(new Uint8Array(0)), '0:');
  const backing = hex('00112233445566778899');
  assert.equal(enc(backing.subarray(2, 5)), toHex(ascii('3:')) + '223344');
  assert.equal(enc(backing.subarray(9)), toHex(ascii('1:')) + '99');
  assert.equal(enc(backing.subarray(4, 4)), toHex(ascii('0:')));
  const buf = Buffer.from('hello world');
  assert.equal(encA(buf.subarray(6)), '5:world');
  class MyBytes extends Uint8Array {}
  const mine = new MyBytes(3);
  mine.set([1, 2, 3]);
  assert.equal(enc(mine), toHex(ascii('3:')) + '010203');
  const big = new Uint8Array(300).fill(0xab);
  assert.equal(enc(big), toHex(ascii('300:')) + 'ab'.repeat(300));
});

test('SYRUP-ENC-9: lists in array order', () => {
  assert.equal(encA([]), '[]');
  assert.equal(encA([3n, 1n, 2n]), '[3+1+2+]');
  assert.equal(encA([true, [false, []], 't']), '[t[f[]]1"t]');
});

test('SYRUP-ENC-10: records label then fields', () => {
  assert.equal(encA(record(symbol('x'))), "<1'x>");
  assert.equal(encA(record(2n, [1n, 'a', []])), '<2+1+1"a[]>');
  assert.equal(encA(record([], [record(true)])), '<[]<t>>');
  assert.equal(encA({ kind: 'record', label: 1n, fields: [3n, 2n] }), '<1+3+2+>');
});

test('SYRUP-ENC-11: struct entries sorted by encoded key bytes, whatever the input order', () => {
  assert.equal(encA(struct([['b', 1n], ['a', 2n]])), '{1"a2+1"b1+}');
  // length prefix takes part: "b" (1"b) < "aa" (2"aa)
  assert.equal(encA(struct([['aa', 2n], ['b', 1n]])), '{1"b1+2"aa2+}');
  // integers: 10+ < 2+ bytewise
  assert.equal(encA(struct([[2n, 0n], [10n, 0n]])), '{10+0+2+0+}');
  // values do not take part in ordering
  assert.equal(encA(struct([['a', 'z'], ['b', 'a']])), '{1"a1"z1"b1"a}');
  // plain object with mutable entries is not mutated (no function mutates its arguments)
  const entries: [SyrupValue, SyrupValue][] = [['c', 1n], ['a', 2n], ['b', 3n]];
  const s: SyrupStruct = { kind: 'struct', entries };
  assert.equal(encA(s), '{1"a2+1"b3+1"c1+}');
  assert.deepStrictEqual(entries, [['c', 1n], ['a', 2n], ['b', 3n]]);
  assert.equal(Object.isFrozen(entries), false);
});

test('SYRUP-ENC-11: determinism — every permutation of entries gives the same bytes', () => {
  const r = new Prng(11);
  for (let i = 0; i < 100; i++) {
    const v = randValue(r, 3);
    const keys: SyrupValue[] = [];
    for (let j = 0; j < 6; j++) keys.push(`k${j}${r.int(1000)}`, BigInt(j * 1000 + r.int(1000)));
    const entries = [...new Set(keys.map((k) => toHex(refEncode(k))))].map((h, j): readonly [SyrupValue, SyrupValue] => [hex(h), j === 0 ? v : BigInt(j)]);
    const want = enc(struct(entries));
    assert.equal(want, toHex(refEncode(struct(entries))));
    for (let p = 0; p < 5; p++) {
      const shuffled = [...entries];
      for (let k = shuffled.length - 1; k > 0; k--) {
        const m = r.int(k + 1);
        const a = shuffled[k];
        const b = shuffled[m];
        if (a === undefined || b === undefined) continue;
        shuffled[k] = b;
        shuffled[m] = a;
      }
      assert.equal(enc(struct(shuffled)), want);
    }
  }
});

test('SYRUP-ENC-12: byte-identical encoded keys throw DUPLICATE_KEY', () => {
  expectSyrupError(() => encode(struct([['a', 1n], ['a', 1n]])), 'DUPLICATE_KEY', undefined);
  expectSyrupError(() => encode(struct([[NaN, 1n], [f64('fff8000000000000'), 2n]])), 'DUPLICATE_KEY', undefined);
  expectSyrupError(() => encode(struct([[hex('0102'), 1n], [Buffer.from([1, 2]), 2n]])), 'DUPLICATE_KEY', undefined);
  expectSyrupError(() => encode(struct([[[1n], 1n], [[1n], 2n]])), 'DUPLICATE_KEY', undefined);
  // keys equal after canonical sorting of nested structs
  expectSyrupError(
    () => encode(struct([[struct([['a', 1n], ['b', 2n]]), 1n], [struct([['b', 2n], ['a', 1n]]), 2n]])),
    'DUPLICATE_KEY',
    undefined,
  );
  // non-adjacent duplicates in input order
  expectSyrupError(() => encode(struct([['a', 1n], ['b', 1n], ['a', 2n]])), 'DUPLICATE_KEY', undefined);
  // nested struct with duplicates
  expectSyrupError(() => encode([1n, struct([[1n, 1n], [1n, 1n]])]), 'DUPLICATE_KEY', undefined);
  // distinct: 0 vs -0, string vs symbol vs bytes of same text, 1n vs 1
  assert.equal(enc(struct([[0, 1n], [-0, 2n]])), '7b440000000000000000312b448000000000000000322b7d');
  assert.equal(encA(struct([['a', 1n], [symbol('a'), 2n], [hex('61'), 3n]])), '{1"a1+1\'a2+1:a3+}');
});

test('SYRUP-ENC-13: type dispatch order and validity conditions', () => {
  // 5 before 7: a Uint8Array with a kind property is a byte array
  const u = Object.assign(new Uint8Array([0x41]), { kind: 'symbol', name: 'x' });
  assert.equal(encA(u), '1:A');
  // 6 before 7: an array with a kind property is a list
  const a = Object.assign([1n], { kind: 'symbol', name: 'x' });
  assert.equal(encA(a), '[1+]');
  const ar = Object.assign([], { kind: 'record', label: 1n, fields: [] });
  assert.equal(encA(ar), '[]');
  // Array subclass is a list (Array.isArray)
  class MyList extends Array<SyrupValue> {}
  const ml = new MyList();
  ml.push(1n, 2n);
  assert.equal(encA(ml), '[1+2+]');
  // Buffer is a Uint8Array
  assert.equal(encA(Buffer.from('ab')), '2:ab');
  // objects with a recognised kind, any extra properties or prototype
  const extra = { kind: 'symbol', name: 'x', extra: 1 } as const;
  assert.equal(encA(extra), "1'x");
  class Sym {
    readonly kind = 'symbol';
    readonly name = 'yz';
  }
  assert.equal(encA(new Sym()), "2'yz");
  assert.equal(encA({ kind: 'struct', entries: [] }), '{}');
  assert.equal(encA({ kind: 'record', label: 1n, fields: [] }), '<1+>');
  // invalid values
  const bad: readonly [string, unknown][] = [
    ['undefined', undefined],
    ['null', null],
    ['function', () => 1],
    ['js symbol', Symbol('x')],
    ['boxed string', new String('a')],
    ['boxed boolean', new Boolean(true)],
    ['boxed bigint', Object(1n)],
    ['boxed number', new Number(1)],
    ['plain object', { a: 1 }],
    ['kind other', { kind: 'list' }],
    ['kind not a string', { kind: 1 }],
    ['Map', new Map()],
    ['Set', new Set()],
    ['Int8Array', new Int8Array(2)],
    ['Uint16Array', new Uint16Array(2)],
    ['Uint8ClampedArray', new Uint8ClampedArray(2)],
    ['DataView', new DataView(new ArrayBuffer(2))],
    ['ArrayBuffer', new ArrayBuffer(2)],
    ['symbol without name', { kind: 'symbol' }],
    ['symbol name boxed', { kind: 'symbol', name: new String('x') }],
    ['struct entries not array', { kind: 'struct', entries: 'ab' }],
    ['struct entry not array', { kind: 'struct', entries: ['ab'] }],
    ['struct entry length 3', { kind: 'struct', entries: [[1n, 2n, 3n]] }],
    ['struct entry length 1', { kind: 'struct', entries: [[1n]] }],
    ['struct entry length 0', { kind: 'struct', entries: [[]] }],
    ['record fields not array', { kind: 'record', label: 1n, fields: 'x' }],
    ['record label undefined', { kind: 'record', label: undefined, fields: [] }],
    ['record label invalid', { kind: 'record', label: null, fields: [] }],
    ['nested undefined in list', [1n, [undefined]]],
    ['nested in record field', { kind: 'record', label: 1n, fields: [null] }],
    ['nested in struct value', { kind: 'struct', entries: [['a', null]] }],
    ['nested in struct key', { kind: 'struct', entries: [[null, 1n]] }],
    ['number inside object wrapper', { kind: 'number', value: 1 }],
  ];
  for (const [what, v] of bad) expectSyrupError(() => callUnknown(encode, v), 'INVALID_VALUE', undefined, what);
  // hole
  // eslint-disable-next-line no-sparse-arrays
  expectSyrupError(() => callUnknown(encode, [1n, , 2n]), 'INVALID_VALUE', undefined, 'hole');
  const sparse: unknown[] = [];
  sparse.length = 2;
  expectSyrupError(() => callUnknown(encode, sparse), 'INVALID_VALUE', undefined, 'length-only array');
});

test('SYRUP-ENC-14: depth counts lists, structs and records, including keys and labels', () => {
  assert.equal(encA(nestedLists(2)), '[[]]');
  assert.equal(toHex(encode(nestedLists(3), { maxDepth: 3 })), '5b5b5b5d5d5d');
  expectSyrupError(() => encode(nestedLists(4), { maxDepth: 3 }), 'LIMIT_DEPTH', undefined);
  expectSyrupError(() => encode(struct([]), { maxDepth: 0 }), 'LIMIT_DEPTH', undefined);
  expectSyrupError(() => encode(record(1n), { maxDepth: 0 }), 'LIMIT_DEPTH', undefined);
  assert.equal(toHex(encode('x', { maxDepth: 0 })), toHex(ascii('1"x')));
  assert.equal(toHex(encode(hex('00'), { maxDepth: 0 })), toHex(ascii('1:')) + '00');
  assert.equal(toHex(encode(symbol('s'), { maxDepth: 0 })), toHex(ascii("1's")));
  // scalars inside a container do not add depth
  assert.equal(toHex(encode([1n, 'a', symbol('b')], { maxDepth: 1 })), toHex(ascii('[1+1"a1\'b]')));
  // struct key container
  expectSyrupError(() => encode(struct([[[], 1n]]), { maxDepth: 1 }), 'LIMIT_DEPTH', undefined);
  assert.equal(toHex(encode(struct([[[], 1n]]), { maxDepth: 2 })), toHex(ascii('{[]1+}')));
  // record label container
  expectSyrupError(() => encode(record([]), { maxDepth: 1 }), 'LIMIT_DEPTH', undefined);
  assert.equal(toHex(encode(record([]), { maxDepth: 2 })), toHex(ascii('<[]>')));
  // struct value / record field
  expectSyrupError(() => encode(struct([['a', struct([])]]), { maxDepth: 1 }), 'LIMIT_DEPTH', undefined);
  expectSyrupError(() => encode(record(1n, [record(1n)]), { maxDepth: 1 }), 'LIMIT_DEPTH', undefined);
  // siblings do not add depth
  assert.equal(toHex(encode([[], [], []], { maxDepth: 2 })), toHex(ascii('[[][][]]')));
});

test('SYRUP-ENC-14: cyclic values throw LIMIT_DEPTH without looping or overflowing', () => {
  const a: SyrupValue[] = [];
  a.push(1n, a);
  expectSyrupError(() => encode(a), 'LIMIT_DEPTH', undefined);
  expectSyrupError(() => encode(a, { maxDepth: 1000 }), 'LIMIT_DEPTH', undefined);
  const fields: SyrupValue[] = [];
  const rec: SyrupValue = { kind: 'record', label: 1n, fields };
  fields.push(rec);
  expectSyrupError(() => encode(rec), 'LIMIT_DEPTH', undefined);
  const entries: [SyrupValue, SyrupValue][] = [];
  const st: SyrupValue = { kind: 'struct', entries };
  entries.push(['k', st]);
  expectSyrupError(() => encode(st, { maxDepth: 1000 }), 'LIMIT_DEPTH', undefined);
  const keyEntries: [SyrupValue, SyrupValue][] = [];
  const st2: SyrupValue = { kind: 'struct', entries: keyEntries };
  keyEntries.push([st2, 1n]);
  expectSyrupError(() => encode(st2), 'LIMIT_DEPTH', undefined);
  const lab: { kind: 'record'; label: SyrupValue; fields: SyrupValue[] } = { kind: 'record', label: 1n, fields: [] };
  lab.label = lab;
  expectSyrupError(() => encode(lab), 'LIMIT_DEPTH', undefined);
});

test('SYRUP-ENC-15: first fault in a depth-first, left-to-right walk', () => {
  // list elements in index order
  expectSyrupError(() => callUnknown(encode, [undefined, '\uD800']), 'INVALID_VALUE', undefined);
  expectSyrupError(() => callUnknown(encode, ['\uD800', undefined]), 'LONE_SURROGATE', undefined);
  expectSyrupError(() => callUnknown(encode, [['\uD800'], undefined]), 'LONE_SURROGATE', undefined);
  // record label before fields
  expectSyrupError(() => callUnknown(encode, { kind: 'record', label: '\uD800', fields: [undefined] }), 'LONE_SURROGATE', undefined);
  expectSyrupError(() => callUnknown(encode, { kind: 'record', label: null, fields: ['\uD800'] }), 'INVALID_VALUE', undefined);
  expectSyrupError(() => callUnknown(encode, { kind: 'record', label: 1n, fields: ['\uD800', null] }), 'LONE_SURROGATE', undefined);
  expectSyrupError(() => callUnknown(encode, { kind: 'record', label: 1n, fields: [null, '\uD800'] }), 'INVALID_VALUE', undefined);
  // struct entries in entries order (not sorted order), key before value
  expectSyrupError(() => callUnknown(encode, { kind: 'struct', entries: [['b', null], ['a', '\uD800']] }), 'INVALID_VALUE', undefined);
  expectSyrupError(() => callUnknown(encode, { kind: 'struct', entries: [['b', '\uD800'], ['a', null]] }), 'LONE_SURROGATE', undefined);
  expectSyrupError(() => callUnknown(encode, { kind: 'struct', entries: [['\uD800', null]] }), 'LONE_SURROGATE', undefined);
  expectSyrupError(() => callUnknown(encode, { kind: 'struct', entries: [[null, '\uD800']] }), 'INVALID_VALUE', undefined);
  // LIMIT_DEPTH on reaching a container, before its children
  expectSyrupError(() => callUnknown(encode, [[undefined]], { maxDepth: 1 }), 'LIMIT_DEPTH', undefined);
  expectSyrupError(() => callUnknown(encode, [['\uD800']], { maxDepth: 1 }), 'LIMIT_DEPTH', undefined);
  expectSyrupError(() => callUnknown(encode, [undefined, []], { maxDepth: 1 }), 'INVALID_VALUE', undefined);
  expectSyrupError(() => callUnknown(encode, ['\uD800', []], { maxDepth: 1 }), 'LONE_SURROGATE', undefined);
  expectSyrupError(() => encode([[], ['\uD800']], { maxDepth: 1 }), 'LIMIT_DEPTH', undefined);
  expectSyrupError(() => encode(['\uD800', [[]]], { maxDepth: 1 }), 'LONE_SURROGATE', undefined);
  expectSyrupError(() => encode(struct([['a', 1n], ['a', []]]), { maxDepth: 1 }), 'LIMIT_DEPTH', undefined);
  // an invalid struct (branch 8 fails) is reported on reaching it
  expectSyrupError(() => callUnknown(encode, [{ kind: 'struct', entries: [[1n]] }, '\uD800']), 'INVALID_VALUE', undefined);
  // DUPLICATE_KEY only after all entries walked without error
  expectSyrupError(() => encode(struct([['a', 1n], ['a', 2n], ['b', '\uD800']])), 'LONE_SURROGATE', undefined);
  expectSyrupError(() => callUnknown(encode, { kind: 'struct', entries: [['a', 1n], ['a', 2n], ['b', null]] }), 'INVALID_VALUE', undefined);
  expectSyrupError(() => encode(struct([['a', 1n], ['a', 2n], ['b', []]]), { maxDepth: 1 }), 'LIMIT_DEPTH', undefined);
  // ... but before faults later in the walk outside that struct
  expectSyrupError(() => callUnknown(encode, [struct([['a', 1n], ['a', 2n]]), undefined]), 'DUPLICATE_KEY', undefined);
  expectSyrupError(() => encode([struct([['a', 1n], ['a', 2n]]), '\uD800']), 'DUPLICATE_KEY', undefined);
  // a nested struct's duplicate is met (at the end of that struct's walk) before a later sibling fault
  expectSyrupError(
    () => callUnknown(encode, { kind: 'struct', entries: [['x', struct([[1n, 1n], [1n, 2n]])], ['y', undefined]] }),
    'DUPLICATE_KEY',
    undefined,
  );
});

test('SYRUP-ENC-16: encode returns a new plain, exclusively-owned Uint8Array', () => {
  const input = hex('00aabbcc');
  const view = input.subarray(1, 3);
  const out = encode(view);
  assertOwnedPlainBytes(out, input);
  assert.equal(toHex(out), toHex(ascii('2:')) + 'aabb');
  out.fill(0);
  assert.equal(toHex(input), '00aabbcc', 'mutating output must not change input');
  const out2 = encode(view);
  assert.notEqual(out2, out);
  assert.notEqual(out2.buffer, out.buffer);
  assert.equal(toHex(out2), toHex(ascii('2:')) + 'aabb');
  const buf = Buffer.from('xyz');
  const o3 = encode([buf, buf]);
  assertOwnedPlainBytes(o3, buf);
  for (const v of [true, 1n, 1.5, 's', symbol('s'), [], struct([]), record(1n)] as const) assertOwnedPlainBytes(encode(v));
});

test('SYRUP-ENC-1, SYRUP-ENC-2, SYRUP-ENC-3, SYRUP-ENC-5, SYRUP-ENC-6, SYRUP-ENC-8, SYRUP-ENC-9, SYRUP-ENC-10, SYRUP-ENC-11: random values match the reference encoder', () => {
  const r = new Prng(1234);
  for (let i = 0; i < 1500; i++) {
    const v = randValue(r, 4, { exoticBytes: true });
    assert.equal(toHex(encode(v)), toHex(refEncode(v)), `value #${i}`);
  }
});

test('SYRUP-ENC-13: encode does not mutate or freeze its argument', () => {
  const fields: SyrupValue[] = [1n, 'a'];
  const entries: [SyrupValue, SyrupValue][] = [['z', 1n], ['a', fields]];
  const list: SyrupValue[] = [{ kind: 'struct', entries }, { kind: 'record', label: 1n, fields }];
  const bytes = hex('0102');
  list.push(bytes);
  encode(list);
  assert.deepStrictEqual(entries, [['z', 1n], ['a', [1n, 'a']]]);
  assert.equal(Object.isFrozen(list), false);
  assert.equal(Object.isFrozen(entries), false);
  assert.equal(Object.isFrozen(fields), false);
  assert.equal(toHex(bytes), '0102');
  // decode(encode(v)) leaves the argument intact as well
  assert.deepStrictEqual(decode(encode(list)), [struct([['a', [1n, 'a']], ['z', 1n]]), record(1n, [1n, 'a']), hex('0102')]);
  const e = catchError(() => callUnknown(encode, [1n, undefined]));
  assert.ok(e instanceof Error);
});
