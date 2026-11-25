// Every vector table of spec/nodes/syrup.md (V, E, M, P, S, C, O), transcribed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { encode, decode, decodePrefix, createStreamDecoder, compareBytes, symbol, struct, record } from '../index.ts';
import type { DecodeOptions, SyrupErrorCode, SyrupValue } from '../index.ts';
import {
  hex,
  toHex,
  ascii,
  concat,
  NaNp,
  f64,
  callUnknown,
  expectSyrupError,
  assertDecodedShape,
  assertOwnedPlainBytes,
  nestedLists,
  catchError,
  isArr,
} from './helpers.ts';

// ---------------------------------------------------------------------------
// V

interface VVec {
  readonly id: string;
  readonly hex: string;
  readonly value: () => SyrupValue;
}

const V42 = (): SyrupValue =>
  struct([
    ['a', 0n],
    [symbol('a'), 1n],
    [1n, 2n],
    [-1n, 3n],
    [hex('61'), 4n],
    [record(symbol('a')), 5n],
    [0, 6n],
    [[], 7n],
    [false, 8n],
    [true, 9n],
    [struct([]), 10n],
  ]);
const V42_HEX =
  '7b312261302b312761312b312b322b312d332b313a61342b3c3127613e352b440000000000000000362b5b5d372b66382b74392b7b7d31302b7d';
const V44_HEX = '7b440000000000000000322b448000000000000000312b7d';

export const V53_HEX =
  '3c333a7a6f6f313922546865204772616e64204d656e6167657269655b7b332761676531322b3427656174735b343a6d696365343a66697368363a6b6962626c655d34276e616d653722546162617468613627616c6976653f743627776569676874444020666666666666372773706563696573333a6361747d7b332761676531322d3427656174735b5d34276e616d6536224361737065723627616c6976653f66362777656967687444c041400000000000372773706563696573353a67686f73747d5d3e';
export const V53 = (): SyrupValue =>
  record(hex('7a6f6f'), [
    'The Grand Menagerie',
    [
      struct([
        [symbol('age'), 12n],
        [symbol('eats'), [hex('6d696365'), hex('66697368'), hex('6b6962626c65')]],
        [symbol('name'), 'Tabatha'],
        [symbol('alive?'), true],
        [symbol('weight'), 8.2],
        [symbol('species'), hex('636174')],
      ]),
      struct([
        [symbol('age'), -12n],
        [symbol('eats'), []],
        [symbol('name'), 'Casper'],
        [symbol('alive?'), false],
        [symbol('weight'), -34.5],
        [symbol('species'), hex('67686f7374')],
      ]),
    ],
  ]);

const VVECS: readonly VVec[] = [
  { id: 'V1', hex: '66', value: () => false },
  { id: 'V2', hex: '74', value: () => true },
  { id: 'V3', hex: '302b', value: () => 0n },
  { id: 'V4', hex: '34322b', value: () => 42n },
  { id: 'V5', hex: '312d', value: () => -1n },
  { id: 'V6', hex: '31383434363734343037333730393535313631362b', value: () => 18446744073709551616n },
  { id: 'V7', hex: '31383434363734343037333730393535313631362d', value: () => -18446744073709551616n },
  { id: 'V8', hex: '440000000000000000', value: () => 0 },
  { id: 'V9', hex: '448000000000000000', value: () => -0 },
  { id: 'V10', hex: '443ff0000000000000', value: () => 1 },
  { id: 'V11', hex: '447ff8000000000000', value: () => NaN },
  { id: 'V12', hex: '447ff0000000000000', value: () => Infinity },
  { id: 'V13', hex: '44fff0000000000000', value: () => -Infinity },
  { id: 'V14', hex: '444020666666666666', value: () => 8.2 },
  { id: 'V15', hex: '44c041400000000000', value: () => -34.5 },
  { id: 'V16', hex: '4440313d70a3d70a3d', value: () => 17.24 },
  { id: 'V17', hex: '440000000000000001', value: () => 5e-324 },
  { id: 'V18', hex: '447fefffffffffffff', value: () => Number.MAX_VALUE },
  { id: 'V19', hex: '3022', value: () => '' },
  { id: 'V20', hex: '35227477696e65', value: () => 'twine' },
  { id: 'V21', hex: '3622626ac3b6726e', value: () => 'björn' },
  { id: 'V22', hex: '3322e7868a', value: () => '熊' },
  { id: 'V23', hex: '3422f09f9880', value: () => '\u{1F600}' },
  { id: 'V24', hex: '3322efbbbf', value: () => '﻿' },
  { id: 'V25', hex: '3322efbfbe', value: () => '￾' },
  { id: 'V26', hex: '312200', value: () => '\u0000' },
  { id: 'V27', hex: '313227666c6575722d64652d6c6973', value: () => symbol('fleur-de-lis') },
  { id: 'V28', hex: '3027', value: () => symbol('') },
  { id: 'V29', hex: '362768c3a46d7461', value: () => symbol('hämta') },
  { id: 'V30', hex: '303a', value: () => hex('') },
  { id: 'V31', hex: '383ab0b5c0ffeefacade', value: () => hex('b0b5c0ffeefacade') },
  { id: 'V32', hex: '333a636174', value: () => hex('636174') },
  { id: 'V33', hex: '5b5d', value: () => [] },
  { id: 'V34', hex: '5b312b322b332b5d', value: () => [1n, 2n, 3n] },
  { id: 'V35', hex: '5b5b5b5d5d5d', value: () => [[[]]] },
  { id: 'V36', hex: '7b7d', value: () => struct([]) },
  { id: 'V37', hex: '7b31226131302b312262322b7d', value: () => struct([['a', 10n], ['b', 2n]]) },
  { id: 'V38', hex: '7b31276131302b312762322b7d', value: () => struct([[symbol('a'), 10n], [symbol('b'), 2n]]) },
  {
    id: 'V39',
    hex: '7b332261676533302b34226e616d653522416c69636537226973416c697665747d',
    value: () => struct([['age', 30n], ['name', 'Alice'], ['isAlive', true]]),
  },
  { id: 'V40', hex: '7b312262312b32226161322b7d', value: () => struct([['b', 1n], ['aa', 2n]]) },
  {
    id: 'V41',
    hex: '7b31302261616161616161616161312b3922626262626262626262322b7d',
    value: () => struct([['aaaaaaaaaa', 1n], ['bbbbbbbbb', 2n]]),
  },
  { id: 'V42', hex: V42_HEX, value: V42 },
  { id: 'V43', hex: '7b3c3127613e312b5b5d302b7d', value: () => struct([[record(symbol('a')), 1n], [[], 0n]]) },
  { id: 'V44', hex: V44_HEX, value: () => struct([[0, 2n], [-0, 1n]]) },
  { id: 'V45', hex: '3c3327666f6f312b322b332b3e', value: () => record(symbol('foo'), [1n, 2n, 3n]) },
  { id: 'V46', hex: '3c3322666f6f312b322b332b3e', value: () => record('foo', [1n, 2n, 3n]) },
  { id: 'V47', hex: '3c302b3e', value: () => record(0n) },
  { id: 'V48', hex: '3c3127613e', value: () => record(symbol('a')) },
  {
    id: 'V49',
    hex: '3c3627706572736f6e3522416c69636533302b743e',
    value: () => record(symbol('person'), ['Alice', 30n, true]),
  },
  { id: 'V50', hex: '3c3c3127613e3e', value: () => record(record(symbol('a'))) },
  { id: 'V51', hex: '5b'.repeat(128) + '5d'.repeat(128), value: () => nestedLists(128) },
  { id: 'V52', hex: '31'.repeat(1024) + '2b', value: () => BigInt('1'.repeat(1024)) },
  { id: 'V53', hex: V53_HEX, value: V53 },
];

test('SYRUP-DEC-17: V53 transcription sanity (198 bytes, zoo without sets)', () => {
  assert.equal(hex(V53_HEX).length, 198);
});

for (const v of VVECS) {
  test(`SYRUP-DEC-17, SYRUP-TYPE-1, SYRUP-TYPE-2, SYRUP-TYPE-3: ${v.id} decode(bytes) deep-equals value`, () => {
    const bytes = hex(v.hex);
    const got = decode(bytes);
    assert.deepStrictEqual(got, v.value());
    assertDecodedShape(got, bytes);
  });
  test(`SYRUP-DEC-17, SYRUP-ENC-16: ${v.id} encode(value) equals bytes`, () => {
    const out = encode(v.value());
    assert.equal(toHex(out), v.hex);
    assertOwnedPlainBytes(out);
  });
  test(`SYRUP-PREFIX-1: ${v.id} decodePrefix with trailing junk`, () => {
    const bytes = hex(v.hex);
    const r = decodePrefix(concat(bytes, ascii(' x]')));
    assert.deepStrictEqual(r, { status: 'ok', value: v.value(), consumed: bytes.length });
  });
  test(`SYRUP-STREAM-1, SYRUP-STREAM-2: ${v.id} stream decoder, whole and in two chunks`, () => {
    const bytes = hex(v.hex);
    const d1 = createStreamDecoder();
    assert.deepStrictEqual(d1.push(bytes), [v.value()]);
    assert.equal(d1.pending, 0);
    const cut = Math.floor(bytes.length / 2);
    const d2 = createStreamDecoder();
    const first = d2.push(bytes.subarray(0, cut));
    assert.deepStrictEqual(first, cut === bytes.length ? [v.value()] : []);
    assert.equal(d2.pending, cut);
    assert.deepStrictEqual(d2.push(bytes.subarray(cut)), cut === bytes.length ? [] : [v.value()]);
    assert.equal(d2.pending, 0);
  });
}

// ---------------------------------------------------------------------------
// E

type EResult = { readonly hex: string } | { readonly code: SyrupErrorCode };
interface EVec {
  readonly id: string;
  readonly value: () => unknown;
  readonly opts?: unknown;
  readonly result: EResult;
}

function v42Reversed(): SyrupValue {
  const v = V42();
  if (typeof v !== 'object' || v instanceof Uint8Array || isArr(v) || v.kind !== 'struct') throw new Error('V42 not a struct');
  return struct([...v.entries].reverse());
}

function cyclic(): unknown {
  const a: SyrupValue[] = [];
  a.push(a);
  return a;
}

const EVECS: readonly EVec[] = [
  { id: 'E1', value: () => struct([['b', 1n], ['a', 2n]]), result: { hex: '7b312261322b312262312b7d' } },
  { id: 'E2', value: v42Reversed, result: { hex: V42_HEX } },
  { id: 'E3', value: () => NaNp, result: { hex: '447ff8000000000000' } },
  { id: 'E4', value: () => f64('fff8000000000000'), result: { hex: '447ff8000000000000' } },
  { id: 'E5', value: () => hex('01020304').subarray(1, 3), result: { hex: '323a0203' } },
  { id: 'E6', value: () => Buffer.from('hi'), result: { hex: '323a6869' } },
  { id: 'E7', value: () => struct([[-0, 1n], [0, 2n]]), result: { hex: V44_HEX } },
  { id: 'E8', value: () => struct([['a', 'x'], ['a', 'y']]), result: { code: 'DUPLICATE_KEY' } },
  { id: 'E9', value: () => struct([[NaN, 1n], [NaNp, 2n]]), result: { code: 'DUPLICATE_KEY' } },
  { id: 'E10', value: () => struct([[struct([]), 1n], [struct([]), 2n]]), result: { code: 'DUPLICATE_KEY' } },
  { id: 'E11', value: () => '\uD800', result: { code: 'LONE_SURROGATE' } },
  { id: 'E12', value: () => 'a\uDC00b', result: { code: 'LONE_SURROGATE' } },
  { id: 'E13', value: () => symbol('\uD83D'), result: { code: 'LONE_SURROGATE' } },
  { id: 'E14', value: () => struct([['\uD800', 1n]]), result: { code: 'LONE_SURROGATE' } },
  { id: 'E15 undefined', value: () => undefined, result: { code: 'INVALID_VALUE' } },
  { id: 'E15 null', value: () => null, result: { code: 'INVALID_VALUE' } },
  { id: 'E15 {}', value: () => ({}), result: { code: 'INVALID_VALUE' } },
  { id: 'E15 new Number(1)', value: () => new Number(1), result: { code: 'INVALID_VALUE' } },
  { id: 'E15 Symbol("x")', value: () => Symbol('x'), result: { code: 'INVALID_VALUE' } },
  { id: 'E15 () => 1', value: () => () => 1, result: { code: 'INVALID_VALUE' } },
  { id: 'E15 new Map()', value: () => new Map(), result: { code: 'INVALID_VALUE' } },
  { id: 'E15 new Int8Array(1)', value: () => new Int8Array(1), result: { code: 'INVALID_VALUE' } },
  { id: 'E15 new Uint8ClampedArray(1)', value: () => new Uint8ClampedArray(1), result: { code: 'INVALID_VALUE' } },
  { id: 'E16 symbol name 1', value: () => ({ kind: 'symbol', name: 1 }), result: { code: 'INVALID_VALUE' } },
  { id: 'E16 struct entries [[1n]]', value: () => ({ kind: 'struct', entries: [[1n]] }), result: { code: 'INVALID_VALUE' } },
  { id: 'E16 struct no entries', value: () => ({ kind: 'struct' }), result: { code: 'INVALID_VALUE' } },
  { id: 'E16 record no fields', value: () => ({ kind: 'record', label: 1n }), result: { code: 'INVALID_VALUE' } },
  { id: 'E16 record no label', value: () => ({ kind: 'record', fields: [] }), result: { code: 'INVALID_VALUE' } },
  { id: 'E16 kind other', value: () => ({ kind: 'other' }), result: { code: 'INVALID_VALUE' } },
  // eslint-disable-next-line no-sparse-arrays
  { id: 'E17', value: () => [1n, , 2n], result: { code: 'INVALID_VALUE' } },
  { id: 'E18', value: () => callUnknown(struct, [['a', undefined], ['a', 1n]]), result: { code: 'INVALID_VALUE' } },
  { id: 'E19', value: () => [undefined, '\uD800'], result: { code: 'INVALID_VALUE' } },
  { id: 'E20', value: () => [[]], opts: { maxDepth: 1 }, result: { code: 'LIMIT_DEPTH' } },
  { id: 'E21', value: () => [], opts: { maxDepth: 0 }, result: { code: 'LIMIT_DEPTH' } },
  { id: 'E22', value: () => 1n, opts: { maxDepth: 0 }, result: { hex: '312b' } },
  { id: 'E23', value: cyclic, result: { code: 'LIMIT_DEPTH' } },
  { id: 'E24', value: () => nestedLists(1000), opts: { maxDepth: 1000 }, result: { hex: '5b'.repeat(1000) + '5d'.repeat(1000) } },
  { id: 'E25', value: () => [-0, 0n, 0], result: { hex: '5b448000000000000000302b4400000000000000005d' } },
];

for (const e of EVECS) {
  test(`SYRUP-ENC-15, SYRUP-ERR-4: ${e.id} encode`, () => {
    const call = (): unknown => (e.opts === undefined ? callUnknown(encode, e.value()) : callUnknown(encode, e.value(), e.opts));
    const r = e.result;
    if ('hex' in r) {
      const out = call();
      if (!(out instanceof Uint8Array)) assert.fail('encode must return a Uint8Array');
      assert.equal(toHex(out), r.hex);
      assertOwnedPlainBytes(out);
    } else {
      expectSyrupError(call, r.code, undefined);
    }
  });
}

test('SYRUP-ENC-11, SYRUP-ENC-14: E1/E7/E24 outputs decode back to canonical values', () => {
  assert.deepStrictEqual(decode(hex('7b312261322b312262312b7d')), struct([['a', 2n], ['b', 1n]]));
  assert.deepStrictEqual(decode(hex(V44_HEX)), struct([[0, 2n], [-0, 1n]]));
  assert.deepStrictEqual(decode(hex('5b'.repeat(1000) + '5d'.repeat(1000)), { maxDepth: 1000 }), nestedLists(1000));
});

// ---------------------------------------------------------------------------
// M

interface MVec {
  readonly id: string;
  readonly hex: string;
  readonly opts?: DecodeOptions;
  readonly code: SyrupErrorCode;
  readonly offset: number;
}

const MVECS: readonly MVec[] = [
  { id: 'M1', hex: '', code: 'TRUNCATED', offset: 0 },
  { id: 'M2', hex: '78', code: 'UNEXPECTED_BYTE', offset: 0 },
  { id: 'M3', hex: '2074', code: 'UNEXPECTED_BYTE', offset: 0 },
  { id: 'M4', hex: '5b20312b5d', code: 'UNEXPECTED_BYTE', offset: 1 },
  { id: 'M5', hex: '5b312b205d', code: 'UNEXPECTED_BYTE', offset: 3 },
  { id: 'M6', hex: '7474', code: 'TRAILING_BYTES', offset: 1 },
  { id: 'M7', hex: '740a', code: 'TRAILING_BYTES', offset: 1 },
  { id: 'M8', hex: '30312b', code: 'LEADING_ZERO', offset: 0 },
  { id: 'M9', hex: '302d', code: 'NEGATIVE_ZERO', offset: 0 },
  { id: 'M10', hex: '30333a616263', code: 'LEADING_ZERO', offset: 0 },
  { id: 'M11', hex: '30303a', code: 'LEADING_ZERO', offset: 0 },
  { id: 'M12', hex: '30312b', opts: { maxIntegerDigits: 1 }, code: 'LEADING_ZERO', offset: 0 },
  { id: 'M13', hex: '31', code: 'TRUNCATED', offset: 1 },
  { id: 'M14', hex: '3522616263', code: 'TRUNCATED', offset: 5 },
  { id: 'M15', hex: '313a', code: 'TRUNCATED', offset: 2 },
  { id: 'M16', hex: '44', code: 'TRUNCATED', offset: 1 },
  { id: 'M17', hex: '447ff8', code: 'TRUNCATED', offset: 3 },
  { id: 'M18', hex: '5b312b322b', code: 'TRUNCATED', offset: 5 },
  { id: 'M19', hex: '7b312261312b', code: 'TRUNCATED', offset: 6 },
  { id: 'M20', hex: '3c312761', code: 'TRUNCATED', offset: 4 },
  { id: 'M21', hex: '447ff8000000000001', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M22', hex: '44fff8000000000000', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M23', hex: '447ff0000000000001', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M24', hex: '5b447ff80000000000015d', code: 'NON_CANONICAL_NAN', offset: 1 },
  { id: 'M25', hex: '3222c328', code: 'INVALID_UTF8', offset: 0 },
  { id: 'M26', hex: '3322eda080', code: 'INVALID_UTF8', offset: 0 },
  { id: 'M27', hex: '3222c080', code: 'INVALID_UTF8', offset: 0 },
  { id: 'M28', hex: '3422f4908080', code: 'INVALID_UTF8', offset: 0 },
  { id: 'M29', hex: '3122c3', code: 'INVALID_UTF8', offset: 0 },
  { id: 'M30', hex: '3127ff', code: 'INVALID_UTF8', offset: 0 },
  { id: 'M31', hex: '5b3122c35d', code: 'INVALID_UTF8', offset: 1 },
  { id: 'M32', hex: '7b312262312b312261322b7d', code: 'UNSORTED_KEYS', offset: 6 },
  { id: 'M33', hex: '7b32226161312b312262322b7d', code: 'UNSORTED_KEYS', offset: 7 },
  { id: 'M34', hex: '7b313a61302b312261312b7d', code: 'UNSORTED_KEYS', offset: 6 },
  { id: 'M35', hex: '7b312261312b312261322b7d', code: 'DUPLICATE_KEY', offset: 6 },
  { id: 'M36', hex: '7b7b7d302b7b7d312b7d', code: 'DUPLICATE_KEY', offset: 5 },
  { id: 'M37', hex: '7b3122617d', code: 'STRUCT_MISSING_VALUE', offset: 4 },
  { id: 'M38', hex: '3c3e', code: 'RECORD_MISSING_LABEL', offset: 1 },
  { id: 'M39', hex: '5b312b7d', code: 'UNEXPECTED_BYTE', offset: 3 },
  { id: 'M40', hex: '5d', code: 'UNEXPECTED_BYTE', offset: 0 },
  { id: 'M41', hex: '3378', code: 'UNEXPECTED_BYTE', offset: 1 },
  { id: 'M42', hex: '2b', code: 'UNEXPECTED_BYTE', offset: 0 },
  { id: 'M43', hex: '2d312b', code: 'UNEXPECTED_BYTE', offset: 0 },
  { id: 'M44', hex: '28333a7a6f6f29', code: 'UNEXPECTED_BYTE', offset: 0 },
  { id: 'M45', hex: '463f800000', code: 'UNSUPPORTED_TYPE', offset: 0 },
  { id: 'M46', hex: '2324', code: 'UNSUPPORTED_TYPE', offset: 0 },
  { id: 'M47', hex: '5b23312b245d', code: 'UNSUPPORTED_TYPE', offset: 1 },
  // M48 (syrup/test-data/zoo.bin, 290 bytes) is not reproduced in the spec; see report.
  { id: 'M49', hex: '5b'.repeat(129) + '5d'.repeat(129), code: 'LIMIT_DEPTH', offset: 128 },
  { id: 'M50', hex: '5b5d', opts: { maxDepth: 0 }, code: 'LIMIT_DEPTH', offset: 0 },
  { id: 'M51', hex: '5b5b5d5d', opts: { maxDepth: 1 }, code: 'LIMIT_DEPTH', offset: 1 },
  { id: 'M52', hex: '31'.repeat(1025) + '2b', code: 'LIMIT_DIGITS', offset: 1024 },
  { id: 'M53', hex: '31'.repeat(1025) + '3a', code: 'LIMIT_DIGITS', offset: 1024 },
  { id: 'M54', hex: '3130303a', opts: { maxIntegerDigits: 2 }, code: 'LIMIT_DIGITS', offset: 2 },
  { id: 'M55', hex: '352268656c6c6f', opts: { maxValueBytes: 4 }, code: 'LIMIT_SIZE', offset: 4 },
  { id: 'M56', hex: '5b312b322b5d', opts: { maxValueBytes: 5 }, code: 'LIMIT_SIZE', offset: 5 },
  { id: 'M57', hex: '44', opts: { maxValueBytes: 8 }, code: 'LIMIT_SIZE', offset: 8 },
  { id: 'M58', hex: '31363737373231373a', code: 'LIMIT_SIZE', offset: 16777216 },
  { id: 'M59', hex: '31313131312b', opts: { maxValueBytes: 3 }, code: 'LIMIT_SIZE', offset: 3 },
];

for (const m of MVECS) {
  test(`SYRUP-ERR-2, SYRUP-ERR-3: ${m.id} decode throws ${m.code}@${m.offset}`, () => {
    expectSyrupError(() => decode(hex(m.hex), m.opts), m.code, m.offset);
  });
  test(`SYRUP-PREFIX-2, SYRUP-PREFIX-3, SYRUP-DEC-15: ${m.id} via decodePrefix`, () => {
    const bytes = hex(m.hex);
    if (m.code === 'TRUNCATED') {
      assert.deepStrictEqual(decodePrefix(bytes, m.opts), { status: 'incomplete' });
    } else if (m.code === 'TRAILING_BYTES') {
      const r = decodePrefix(bytes, m.opts);
      assert.equal(r.status, 'ok');
      if (r.status === 'ok') assert.equal(r.consumed, m.offset);
    } else {
      expectSyrupError(() => decodePrefix(bytes, m.opts), m.code, m.offset);
      // monotone: any extension throws the same
      expectSyrupError(() => decodePrefix(concat(bytes, ascii('t]}>x')), m.opts), m.code, m.offset);
    }
  });
  if (m.code !== 'TRAILING_BYTES') {
    test(`SYRUP-STREAM-3, SYRUP-STREAM-5: ${m.id} via stream decoder`, () => {
      const bytes = hex(m.hex);
      const d = createStreamDecoder(m.opts);
      if (m.code === 'TRUNCATED') {
        assert.deepStrictEqual(d.push(bytes), []);
        assert.equal(d.pending, bytes.length);
      } else {
        const e1 = expectSyrupError(() => d.push(bytes), m.code, m.offset);
        assert.equal(d.pending, 0);
        const e2 = catchError(() => d.push(ascii('t')));
        assert.equal(e2, e1);
      }
    });
  }
}

test('SYRUP-LIM-2, SYRUP-DEC-11: M56 and M51 succeed when the limit is one larger', () => {
  assert.deepStrictEqual(decode(hex('5b312b322b5d'), { maxValueBytes: 6 }), [1n, 2n]);
  assert.deepStrictEqual(decode(hex('5b5b5d5d'), { maxDepth: 2 }), [[]]);
});

// ---------------------------------------------------------------------------
// P

type PResult =
  | { readonly kind: 'incomplete' }
  | { readonly kind: 'ok'; readonly value: SyrupValue; readonly consumed: number }
  | { readonly kind: 'throws'; readonly code: SyrupErrorCode; readonly offset: number };
interface PVec {
  readonly id: string;
  readonly hex: string;
  readonly opts?: DecodeOptions;
  readonly result: PResult;
}

const INC: PResult = { kind: 'incomplete' };
const PVECS: readonly PVec[] = [
  { id: 'P1', hex: '', result: INC },
  { id: 'P2', hex: '74', result: { kind: 'ok', value: true, consumed: 1 } },
  { id: 'P3', hex: '74312b', result: { kind: 'ok', value: true, consumed: 1 } },
  { id: 'P4', hex: '312b5b', result: { kind: 'ok', value: 1n, consumed: 2 } },
  { id: 'P5', hex: '5b5d5b5d', result: { kind: 'ok', value: [], consumed: 2 } },
  { id: 'P6', hex: '7478', result: { kind: 'ok', value: true, consumed: 1 } },
  { id: 'P7', hex: '31', result: INC },
  { id: 'P8', hex: '30', result: INC },
  { id: 'P9', hex: '3030', result: { kind: 'throws', code: 'LEADING_ZERO', offset: 0 } },
  { id: 'P10', hex: '3522616263', result: INC },
  { id: 'P11', hex: '3222c3', result: INC },
  { id: 'P12', hex: '3122c3', result: { kind: 'throws', code: 'INVALID_UTF8', offset: 0 } },
  { id: 'P13', hex: '5b', result: INC },
  { id: 'P14', hex: '7b312261', result: INC },
  { id: 'P15', hex: '7b312262312b312261', result: { kind: 'throws', code: 'UNSORTED_KEYS', offset: 6 } },
  { id: 'P16', hex: '447ff8', result: INC },
  { id: 'P17', hex: '31363737373231373a', result: { kind: 'throws', code: 'LIMIT_SIZE', offset: 16777216 } },
  { id: 'P18', hex: '5b'.repeat(129), result: { kind: 'throws', code: 'LIMIT_DEPTH', offset: 128 } },
  { id: 'P19', hex: '78', result: { kind: 'throws', code: 'UNEXPECTED_BYTE', offset: 0 } },
  { id: 'P20', hex: '2074', result: { kind: 'throws', code: 'UNEXPECTED_BYTE', offset: 0 } },
  { id: 'P21', hex: '74', opts: { maxValueBytes: 1 }, result: { kind: 'ok', value: true, consumed: 1 } },
  { id: 'P22', hex: '31', opts: { maxValueBytes: 1 }, result: { kind: 'throws', code: 'LIMIT_SIZE', offset: 1 } },
];

for (const p of PVECS) {
  test(`SYRUP-PREFIX-1, SYRUP-PREFIX-2, SYRUP-PREFIX-3: ${p.id} decodePrefix`, () => {
    const bytes = hex(p.hex);
    const r = p.result;
    if (r.kind === 'incomplete') assert.deepStrictEqual(decodePrefix(bytes, p.opts), { status: 'incomplete' });
    else if (r.kind === 'ok') {
      const got = decodePrefix(bytes, p.opts);
      assert.deepStrictEqual(got, { status: 'ok', value: r.value, consumed: r.consumed });
      if (got.status === 'ok') assertDecodedShape(got.value, bytes);
    } else expectSyrupError(() => decodePrefix(bytes, p.opts), r.code, r.offset);
  });
}

// ---------------------------------------------------------------------------
// S

type SStep =
  | { readonly chunk: Uint8Array; readonly returns: readonly SyrupValue[]; readonly pending: number }
  | { readonly chunk: Uint8Array; readonly code: SyrupErrorCode; readonly offset: number; readonly same?: boolean; readonly pending: number };
interface SVec {
  readonly id: string;
  readonly opts?: DecodeOptions;
  readonly steps: () => readonly SStep[];
}

const SVECS: readonly SVec[] = [
  {
    id: 'S1',
    steps: () => [
      { chunk: ascii('t1'), returns: [true], pending: 1 },
      { chunk: ascii('+'), returns: [1n], pending: 0 },
      { chunk: ascii('5"ab'), returns: [], pending: 4 },
      { chunk: ascii('c'), returns: [], pending: 5 },
      { chunk: ascii('de[]'), returns: ['abcde', []], pending: 0 },
    ],
  },
  {
    id: 'S2',
    steps: () => {
      const b = hex(V53_HEX);
      const out: SStep[] = [];
      for (let i = 0; i < b.length; i++) {
        const last = i === b.length - 1;
        out.push({ chunk: b.subarray(i, i + 1), returns: last ? [V53()] : [], pending: last ? 0 : i + 1 });
      }
      return out;
    },
  },
  {
    id: 'S3',
    steps: () => [
      { chunk: hex('3222c3'), returns: [], pending: 3 },
      { chunk: hex('b6'), returns: ['ö'], pending: 0 },
    ],
  },
  {
    id: 'S4',
    steps: () => [
      { chunk: ascii('t'), returns: [true], pending: 0 },
      { chunk: ascii('x'), code: 'UNEXPECTED_BYTE', offset: 1, pending: 0 },
      { chunk: ascii('t'), code: 'UNEXPECTED_BYTE', offset: 1, same: true, pending: 0 },
    ],
  },
  { id: 'S5', steps: () => [{ chunk: ascii('tx'), code: 'UNEXPECTED_BYTE', offset: 1, pending: 0 }] },
  {
    id: 'S6',
    steps: () => [
      { chunk: ascii('{1"b1+'), returns: [], pending: 6 },
      { chunk: ascii('1"a'), code: 'UNSORTED_KEYS', offset: 6, pending: 6 },
    ],
  },
  {
    id: 'S7',
    opts: { maxValueBytes: 4 },
    steps: () => [
      { chunk: ascii('t'), returns: [true], pending: 0 },
      { chunk: ascii('5"he'), code: 'LIMIT_SIZE', offset: 5, pending: 0 },
    ],
  },
  {
    id: 'S8',
    steps: () => [
      { chunk: new Uint8Array(0), returns: [], pending: 0 },
      { chunk: ascii('t'), returns: [true], pending: 0 },
    ],
  },
  {
    id: 'S9',
    steps: () => [
      { chunk: ascii('['), returns: [], pending: 1 },
      { chunk: ascii(']'), returns: [[]], pending: 0 },
    ],
  },
];

for (const s of SVECS) {
  test(`SYRUP-STREAM-1, SYRUP-STREAM-2, SYRUP-STREAM-3, SYRUP-STREAM-5: ${s.id} stream decoder`, () => {
    const d = createStreamDecoder(s.opts);
    assert.equal(d.pending, 0);
    let lastErr: unknown = undefined;
    for (const [i, st] of s.steps().entries()) {
      if ('returns' in st) {
        const got = d.push(st.chunk);
        assert.deepStrictEqual(got, st.returns, `push #${i}`);
        assert.ok(Object.isFrozen(got), `push #${i} result must be frozen`);
        for (const v of got) assertDecodedShape(v, st.chunk);
      } else {
        const e = expectSyrupError(() => d.push(st.chunk), st.code, st.offset, `push #${i}`);
        if (st.same === true) assert.equal(e, lastErr, 'later push must throw the identical error object');
        lastErr = e;
      }
      assert.equal(d.pending, st.pending, `pending after push #${i}`);
    }
  });
}

// ---------------------------------------------------------------------------
// C

const CVECS: readonly (readonly [() => Uint8Array, () => Uint8Array, -1 | 0 | 1])[] = [
  [() => hex(''), () => hex(''), 0],
  [() => hex('01'), () => hex('02'), -1],
  [() => hex('02'), () => hex('01'), 1],
  [() => hex('01'), () => hex('0100'), -1],
  [() => hex('0100'), () => hex('01'), 1],
  [() => hex('ff'), () => hex('0000'), 1],
  [() => hex('000102').subarray(1), () => hex('0102'), 0],
];

for (const [i, [a, b, want]] of CVECS.entries()) {
  test(`SYRUP-HELP-1: C${i + 1} compareBytes`, () => {
    assert.equal(compareBytes(a(), b()), want);
  });
}

// ---------------------------------------------------------------------------
// O

const T = (): Uint8Array => hex('74');

test('SYRUP-OPT-2: O1 maxDepth -1, 1001, 1.5, NaN throw RangeError', () => {
  for (const maxDepth of [-1, 1001, 1.5, NaN]) assert.throws(() => decode(T(), { maxDepth }), RangeError, String(maxDepth));
});

test('SYRUP-OPT-2: O2 maxIntegerDigits 0, maxValueBytes 0, maxValueBytes 2**53 throw RangeError', () => {
  assert.throws(() => decode(T(), { maxIntegerDigits: 0 }), RangeError);
  assert.throws(() => decode(T(), { maxValueBytes: 0 }), RangeError);
  assert.throws(() => decode(T(), { maxValueBytes: 2 ** 53 }), RangeError);
});

test("SYRUP-OPT-2: O3 maxDepth '5' throws RangeError", () => {
  assert.throws(() => callUnknown(decode, T(), { maxDepth: '5' }), RangeError);
});

test('SYRUP-OPT-2: O4 createStreamDecoder({ maxDepth: -1 }) throws at creation', () => {
  assert.throws(() => createStreamDecoder({ maxDepth: -1 }), RangeError);
});

test('SYRUP-OPT-2: O5 encode(1n, { maxDepth: 1001 }) throws RangeError', () => {
  assert.throws(() => encode(1n, { maxDepth: 1001 }), RangeError);
});

test('SYRUP-OPT-2: O6 options validated before the input', () => {
  assert.throws(() => decode(new Uint8Array(0), { maxDepth: -1 }), RangeError);
});

test('SYRUP-OPT-3: O7 decode([0x74]) throws TypeError', () => {
  assert.throws(() => callUnknown(decode, [0x74]), TypeError);
});

test('SYRUP-OPT-3, SYRUP-ENC-8: O8 decode(Buffer.from("t")) is true', () => {
  assert.equal(decode(Buffer.from('t')), true);
});

test('SYRUP-OPT-2: O9 maximal options accepted', () => {
  assert.equal(decode(T(), { maxDepth: 1000, maxIntegerDigits: 100000, maxValueBytes: Number.MAX_SAFE_INTEGER }), true);
});

test('SYRUP-OPT-1: O10 { maxDepth: undefined } is the default', () => {
  assert.equal(callUnknown(decode, T(), { maxDepth: undefined }), true);
});

test('SYRUP-OPT-2: O11 null options throw RangeError', () => {
  assert.throws(() => callUnknown(decode, T(), null), RangeError);
});

test('SYRUP-OPT-2: O12 unknown options are ignored', () => {
  assert.equal(callUnknown(decode, T(), { unknownOption: 1 }), true);
});
