// Table V (valid vectors) and the value-representation / per-type encoding requirements.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decode, decodePrefix, encode, isStruct, record, struct, symbol } from '../index.ts';
import type { SyrupValue } from '../index.ts';
import { V, V42_ENTRIES } from './vectors.ts';
import type { VVector } from './vectors.ts';
import {
  assertDecodedEqual,
  assertDecodedShape,
  bytesOfFloat,
  hex,
  refEncode,
  toHex,
  utf8,
} from './util.ts';

function pick(...ids: string[]): VVector[] {
  return V.filter((v) => ids.includes(v.id));
}

function range(from: number, to: number): string[] {
  const out: string[] = [];
  for (let i = from; i <= to; i++) out.push(`V${i}`);
  return out;
}

function assertPlainOwned(b: Uint8Array, label: string): void {
  assert.ok(b instanceof Uint8Array, `${label}: Uint8Array`);
  assert.equal(Object.getPrototypeOf(b), Uint8Array.prototype, `${label}: plain Uint8Array, not a subclass`);
  assert.equal(b.byteOffset, 0, `${label}: byteOffset 0`);
  assert.equal(b.byteLength, b.buffer.byteLength, `${label}: owns its buffer`);
}

/** Runs one V vector both ways. */
function checkV(v: VVector): void {
  // Self-check of the test's own reference encoder against the table.
  assert.equal(toHex(refEncode(v.value)), v.hex, `${v.id}: reference encoder agrees with table V (test self-check)`);
  const b = hex(v.hex);
  const d = decode(b);
  assertDecodedEqual(d, v.value, `${v.id}: decode`);
  assertDecodedShape(d, [b.buffer], v.id);
  const e = encode(v.value);
  assert.equal(toHex(e), v.hex, `${v.id}: encode`);
  assertPlainOwned(e, v.id);
}

// ---------------------------------------------------------------------------
// Every V vector, both directions

for (const v of V) {
  test(`SYRUP-DEC-17, SYRUP-TYPE-1: ${v.id} decode(bytes) deep-equals the value and encode(value) equals the bytes`, () => {
    checkV(v);
  });
  test(`SYRUP-DEC-17: ${v.id} encode(decode(b)) is byte-identical to b, and decode(encode(v)) re-encodes to b`, () => {
    const b = hex(v.hex);
    assert.equal(toHex(encode(decode(b))), v.hex);
    assert.equal(toHex(encode(decode(encode(v.value)))), v.hex);
  });
}

test('SYRUP-DEC-17: V53 zoo has the length stated in the node (198 bytes)', () => {
  const v = pick('V53')[0];
  assert.ok(v);
  assert.equal(hex(v.hex).length, 198);
});

// ---------------------------------------------------------------------------
// Encoding, per type (each test re-runs the vectors that exercise the requirement)

test('SYRUP-ENC-1: V1, V2 booleans encode as f / t', () => {
  for (const v of pick('V1', 'V2')) checkV(v);
  assert.equal(toHex(encode(false)), '66');
  assert.equal(toHex(encode(true)), '74');
});

test('SYRUP-ENC-2: V3-V7, V52 integers: decimal digits without leading zeros, then + or -', () => {
  for (const v of pick('V3', 'V4', 'V5', 'V6', 'V7', 'V52')) checkV(v);
  const cases: [bigint, string][] = [
    [0n, '0+'],
    [7n, '7+'],
    [10n, '10+'],
    [-10n, '10-'],
    [100n, '100+'],
    [-9007199254740993n, '9007199254740993-'],
    [10n ** 40n, `1${'0'.repeat(40)}+`],
  ];
  for (const [n, s] of cases) assert.equal(Buffer.from(encode(n)).toString('latin1'), s, String(n));
});

test('SYRUP-ENC-3: V8-V18 floats: D then 8 big-endian IEEE 754 bytes; -0 and ±Infinity exact', () => {
  for (const v of pick(...range(8, 18))) checkV(v);
  assert.equal(toHex(encode(-0)), '448000000000000000');
  assert.equal(toHex(encode(Infinity)), '447ff0000000000000');
  assert.equal(toHex(encode(-Infinity)), '44fff0000000000000');
  for (const x of [0.1, -2.5e-310, 123456789.123, -Number.MIN_VALUE, 2 ** 1023]) {
    assert.equal(toHex(encode(x)), `44${toHex(bytesOfFloat(x))}`, String(x));
  }
});

test('SYRUP-ENC-4: V11 NaN encodes as the canonical 7ff8000000000000', () => {
  for (const v of pick('V11')) checkV(v);
  assert.equal(toHex(encode(NaN)), '447ff8000000000000');
  assert.equal(toHex(encode(0 / 0)), '447ff8000000000000');
});

test('SYRUP-ENC-5: V19-V26 strings: UTF-8 byte length, ", UTF-8 bytes; U+FEFF and U+0000 like any code point', () => {
  for (const v of pick(...range(19, 26))) checkV(v);
  const long = 'é'.repeat(6); // 12 UTF-8 bytes
  assert.equal(toHex(encode(long)), toHex(utf8(`12"${long}`)));
  assert.equal(toHex(encode('﻿a')), '3422efbbbf61');
  assert.equal(toHex(encode('a\u0000b')), '332261' + '00' + '62');
});

test("SYRUP-ENC-6: V27-V29 symbols encode like strings of their name with ' in place of \"", () => {
  for (const v of pick('V27', 'V28', 'V29')) checkV(v);
  assert.equal(toHex(encode(symbol('熊'))), '3327e7868a');
  assert.equal(toHex(encode({ kind: 'symbol', name: 'ab' })), '32276162');
});

test('SYRUP-ENC-8: V30-V32 byte arrays: byteLength, :, the bytes', () => {
  for (const v of pick('V30', 'V31', 'V32')) checkV(v);
  class MyBytes extends Uint8Array {}
  const sub = new MyBytes([9, 8, 7, 6]);
  assert.equal(toHex(encode(sub)), '343a09080706', 'a subclass of Uint8Array is encoded as a byte array');
  const big = new Uint8Array(20).fill(0x41);
  assert.equal(toHex(encode(big.subarray(5, 15))), toHex(utf8('10:AAAAAAAAAA')));
  assert.equal(toHex(encode(new Uint8Array(new ArrayBuffer(8), 8, 0))), '303a', 'empty view at the end of a buffer');
});

test('SYRUP-ENC-9: V33-V35, V51 lists: [ elements in order ]', () => {
  for (const v of pick('V33', 'V34', 'V35', 'V51')) checkV(v);
  assert.equal(toHex(encode([true, false, 'a'])), toHex(utf8('[tf1"a]')));
});

test('SYRUP-ENC-10: V45-V50 records: < label fields >', () => {
  for (const v of pick(...range(45, 50))) checkV(v);
  assert.equal(toHex(encode({ kind: 'record', label: true, fields: [false, 1n] })), toHex(utf8('<tf1+>')));
});

test('SYRUP-ENC-11: V36-V44 structs: entries in ascending compareBytes order of encoded keys', () => {
  for (const v of pick(...range(36, 44))) checkV(v);
  // V40, V41: the length prefix takes part in the comparison
  assert.equal(toHex(encode(struct([['aa', 2n], ['b', 1n]]))), '7b312262312b32226161322b7d');
  assert.equal(toHex(encode(struct([['bbbbbbbbb', 2n], ['aaaaaaaaaa', 1n]]))), '7b31302261616161616161616161312b3922626262626262626262322b7d');
});

// ---------------------------------------------------------------------------
// Value representation

test('SYRUP-TYPE-1: decoded integers are always bigint and floats always number', () => {
  const i = decode(hex('302b'));
  assert.equal(typeof i, 'bigint');
  assert.equal(i, 0n);
  const f = decode(hex('443ff0000000000000'));
  assert.equal(typeof f, 'number');
  assert.equal(f, 1);
  const l = decode(hex('5b312b443ff00000000000005d'));
  assert.deepStrictEqual(l, [1n, 1]);
  assert.equal(typeof decode(hex('3022')), 'string');
  assert.equal(typeof decode(hex('74')), 'boolean');
  assert.ok(decode(hex('303a')) instanceof Uint8Array);
  assert.ok(Array.isArray(decode(hex('5b5d'))));
});

test('SYRUP-TYPE-2: decoded symbol/struct/record have exactly kind+name / kind+entries / kind+label+fields in that order', () => {
  const sym = decode(hex('313227666c6575722d64652d6c6973'));
  const st = decode(hex('7b31226131302b312262322b7d'));
  const rec = decode(hex('3c3327666f6f312b322b332b3e'));
  for (const [x, keys] of [
    [sym, ['kind', 'name']],
    [st, ['kind', 'entries']],
    [rec, ['kind', 'label', 'fields']],
  ] as const) {
    assert.equal(typeof x, 'object');
    assert.deepStrictEqual(Object.keys(Object(x)), keys);
    assert.equal(Object.getPrototypeOf(x), Object.prototype);
  }
  assert.equal(Reflect.get(Object(sym), 'kind'), 'symbol');
  assert.equal(Reflect.get(Object(st), 'kind'), 'struct');
  assert.equal(Reflect.get(Object(rec), 'kind'), 'record');
  const b = decode(hex('333a636174'));
  assert.equal(Object.getPrototypeOf(b), Uint8Array.prototype);
  // full recursive shape check on the zoo (lists, entries, pairs, fields, byte arrays)
  const zoo = pick('V53')[0];
  assert.ok(zoo);
  const zb = hex(zoo.hex);
  assertDecodedShape(decode(zb), [zb.buffer]);
});

test('SYRUP-TYPE-3: every decoded container, pair, symbol, struct and record is frozen; Uint8Arrays are not', () => {
  const zoo = pick('V53')[0];
  assert.ok(zoo);
  const d = decode(hex(zoo.hex));
  assertDecodedShape(d, []);
  const v42 = pick('V42')[0];
  assert.ok(v42);
  const s = decode(hex(v42.hex));
  assert.ok(isStruct(s));
  assert.ok(Object.isFrozen(s));
  assert.ok(Object.isFrozen(s.entries));
  for (const e of s.entries) assert.ok(Object.isFrozen(e));
  const bytes = decode(hex('333a636174'));
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(!Object.isFrozen(bytes));
  bytes[0] = 0; // writable
  assert.equal(bytes[0], 0);
});

test('SYRUP-TYPE-4: decoded Uint8Arrays own their buffer and do not alias the input', () => {
  const input = hex('5b333a636174313a785d');
  const before = toHex(input);
  const d = decode(input);
  assert.equal(toHex(input), before, 'decode does not mutate its input');
  assert.ok(Array.isArray(d));
  const [a, b] = d;
  assert.ok(a instanceof Uint8Array && b instanceof Uint8Array);
  for (const x of [a, b]) {
    assert.equal(x.byteOffset, 0);
    assert.equal(x.byteLength, x.buffer.byteLength);
    assert.ok(x.buffer !== input.buffer);
  }
  input.fill(0);
  assert.equal(toHex(a), '636174');
  assert.equal(toHex(b), '78');
  // through a view, and through decodePrefix
  const view = hex('00333a616263ff').subarray(1, 6);
  const r = decodePrefix(view);
  assert.equal(r.status, 'ok');
  if (r.status === 'ok') {
    assert.ok(r.value instanceof Uint8Array);
    assert.equal(r.value.byteOffset, 0);
    assert.equal(r.value.byteLength, r.value.buffer.byteLength);
    assert.ok(r.value.buffer !== view.buffer);
    view.fill(0);
    assert.equal(toHex(r.value), '616263');
  }
  // the empty byte array too
  const e = decode(hex('303a'));
  assert.ok(e instanceof Uint8Array);
  assert.equal(e.byteLength, e.buffer.byteLength);
});

test('SYRUP-TYPE-5: decoded struct entries are in input (= canonical) order', () => {
  const v42 = pick('V42')[0];
  assert.ok(v42);
  const s = decode(hex(v42.hex));
  assert.ok(isStruct(s));
  assert.equal(s.entries.length, V42_ENTRIES.length);
  // V42's entries are listed in canonical order; the decoded keys must come in the same order.
  s.entries.forEach((e, i) => {
    const want = V42_ENTRIES[i];
    assert.ok(want);
    assert.equal(toHex(encode(e[0])), toHex(encode(want[0])), `entry ${i}`);
    assert.equal(toHex(encode(e[1])), toHex(encode(want[1])), `value ${i}`);
  });
  const s40 = decode(hex('7b312262312b32226161322b7d'));
  assert.ok(isStruct(s40));
  assert.deepStrictEqual(
    s40.entries.map((e) => e[0]),
    ['b', 'aa'],
  );
});

test('SYRUP-TYPE-1: record label may be any value (record, string, integer)', () => {
  const vals: SyrupValue[] = [record(record(symbol('a'))), record('foo', [1n]), record(0n)];
  for (const v of vals) assertDecodedEqual(decode(encode(v)), v);
});
