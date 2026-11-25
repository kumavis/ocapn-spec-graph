// Vector tables V, E, M, P, S, C, H(in helpers.test.ts), O(in options.test.ts) of spec/nodes/syrup.md,
// transcribed as data. Expressions are built exactly as the table writes them.

import { record, struct, symbol } from '../index.ts';
import type { DecodeOptions, SyrupErrorCode, SyrupStructEntry, SyrupValue } from '../index.ts';
import { applyUnknown, ascii, floatOfHex, hex, nestLists } from './util.ts';

/** `NaNp`: the number read from bytes 7ff8000000000001. */
export const NaNp: number = new DataView(hex('7ff8000000000001').buffer).getFloat64(0);

// ---------------------------------------------------------------------------
// V — valid

export interface VVector {
  readonly id: string;
  readonly hex: string;
  readonly value: SyrupValue;
}

export const V42_ENTRIES: readonly SyrupStructEntry[] = [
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
];

export const V53_HEX =
  '3c333a7a6f6f313922546865204772616e64204d656e6167657269655b7b332761676531322b3427656174735b343a6d696365343a66697368363a6b6962626c655d34276e616d653722546162617468613627616c6976653f743627776569676874444020666666666666372773706563696573333a6361747d7b332761676531322d3427656174735b5d34276e616d6536224361737065723627616c6976653f66362777656967687444c041400000000000372773706563696573353a67686f73747d5d3e';

export const V53_VALUE: SyrupValue = record(hex('7a6f6f'), [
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

export const V: readonly VVector[] = [
  { id: 'V1', hex: '66', value: false },
  { id: 'V2', hex: '74', value: true },
  { id: 'V3', hex: '302b', value: 0n },
  { id: 'V4', hex: '34322b', value: 42n },
  { id: 'V5', hex: '312d', value: -1n },
  { id: 'V6', hex: '31383434363734343037333730393535313631362b', value: 18446744073709551616n },
  { id: 'V7', hex: '31383434363734343037333730393535313631362d', value: -18446744073709551616n },
  { id: 'V8', hex: '440000000000000000', value: 0 },
  { id: 'V9', hex: '448000000000000000', value: -0 },
  { id: 'V10', hex: '443ff0000000000000', value: 1 },
  { id: 'V11', hex: '447ff8000000000000', value: NaN },
  { id: 'V12', hex: '447ff0000000000000', value: Infinity },
  { id: 'V13', hex: '44fff0000000000000', value: -Infinity },
  { id: 'V14', hex: '444020666666666666', value: 8.2 },
  { id: 'V15', hex: '44c041400000000000', value: -34.5 },
  { id: 'V16', hex: '4440313d70a3d70a3d', value: 17.24 },
  { id: 'V17', hex: '440000000000000001', value: 5e-324 },
  { id: 'V18', hex: '447fefffffffffffff', value: Number.MAX_VALUE },
  { id: 'V19', hex: '3022', value: '' },
  { id: 'V20', hex: '35227477696e65', value: 'twine' },
  { id: 'V21', hex: '3622626ac3b6726e', value: 'björn' },
  { id: 'V22', hex: '3322e7868a', value: '熊' },
  { id: 'V23', hex: '3422f09f9880', value: '\u{1F600}' },
  { id: 'V24', hex: '3322efbbbf', value: '﻿' },
  { id: 'V25', hex: '3322efbfbe', value: '￾' },
  { id: 'V26', hex: '312200', value: '\u0000' },
  { id: 'V27', hex: '313227666c6575722d64652d6c6973', value: symbol('fleur-de-lis') },
  { id: 'V28', hex: '3027', value: symbol('') },
  { id: 'V29', hex: '362768c3a46d7461', value: symbol('hämta') },
  { id: 'V30', hex: '303a', value: hex('') },
  { id: 'V31', hex: '383ab0b5c0ffeefacade', value: hex('b0b5c0ffeefacade') },
  { id: 'V32', hex: '333a636174', value: hex('636174') },
  { id: 'V33', hex: '5b5d', value: [] },
  { id: 'V34', hex: '5b312b322b332b5d', value: [1n, 2n, 3n] },
  { id: 'V35', hex: '5b5b5b5d5d5d', value: [[[]]] },
  { id: 'V36', hex: '7b7d', value: struct([]) },
  { id: 'V37', hex: '7b31226131302b312262322b7d', value: struct([['a', 10n], ['b', 2n]]) },
  { id: 'V38', hex: '7b31276131302b312762322b7d', value: struct([[symbol('a'), 10n], [symbol('b'), 2n]]) },
  {
    id: 'V39',
    hex: '7b332261676533302b34226e616d653522416c69636537226973416c697665747d',
    value: struct([['age', 30n], ['name', 'Alice'], ['isAlive', true]]),
  },
  { id: 'V40', hex: '7b312262312b32226161322b7d', value: struct([['b', 1n], ['aa', 2n]]) },
  {
    id: 'V41',
    hex: '7b31302261616161616161616161312b3922626262626262626262322b7d',
    value: struct([['aaaaaaaaaa', 1n], ['bbbbbbbbb', 2n]]),
  },
  {
    id: 'V42',
    hex: '7b312261302b312761312b312b322b312d332b313a61342b3c3127613e352b440000000000000000362b5b5d372b66382b74392b7b7d31302b7d',
    value: struct(V42_ENTRIES),
  },
  { id: 'V43', hex: '7b3c3127613e312b5b5d302b7d', value: struct([[record(symbol('a')), 1n], [[], 0n]]) },
  { id: 'V44', hex: '7b440000000000000000322b448000000000000000312b7d', value: struct([[0, 2n], [-0, 1n]]) },
  { id: 'V45', hex: '3c3327666f6f312b322b332b3e', value: record(symbol('foo'), [1n, 2n, 3n]) },
  { id: 'V46', hex: '3c3322666f6f312b322b332b3e', value: record('foo', [1n, 2n, 3n]) },
  { id: 'V47', hex: '3c302b3e', value: record(0n) },
  { id: 'V48', hex: '3c3127613e', value: record(symbol('a')) },
  { id: 'V49', hex: '3c3627706572736f6e3522416c69636533302b743e', value: record(symbol('person'), ['Alice', 30n, true]) },
  { id: 'V50', hex: '3c3c3127613e3e', value: record(record(symbol('a'))) },
  { id: 'V51', hex: '5b'.repeat(128) + '5d'.repeat(128), value: nestLists(128) },
  { id: 'V52', hex: '31'.repeat(1024) + '2b', value: BigInt('1'.repeat(1024)) },
  { id: 'V53', hex: V53_HEX, value: V53_VALUE },
];

// ---------------------------------------------------------------------------
// E — encode-only

export type EExpect = { readonly bytes: string } | { readonly code: SyrupErrorCode };

export interface EVector {
  readonly id: string;
  /** Each is encoded separately; most rows have one. Passed through `unknown`. */
  readonly values: () => readonly unknown[];
  /** The options argument, or absent for a one-argument call. */
  readonly options?: unknown;
  readonly expect: EExpect;
}

function hole(): unknown[] {
  // `[1n, , 2n]`
  // eslint-disable-next-line no-sparse-arrays
  return [1n, , 2n];
}

export const E: readonly EVector[] = [
  { id: 'E1', values: () => [struct([['b', 1n], ['a', 2n]])], expect: { bytes: '7b312261322b312262312b7d' } },
  {
    id: 'E2',
    values: () => [struct([...V42_ENTRIES].reverse())],
    expect: { bytes: '7b312261302b312761312b312b322b312d332b313a61342b3c3127613e352b440000000000000000362b5b5d372b66382b74392b7b7d31302b7d' },
  },
  { id: 'E3', values: () => [NaNp], expect: { bytes: '447ff8000000000000' } },
  { id: 'E4', values: () => [new DataView(hex('fff8000000000000').buffer).getFloat64(0)], expect: { bytes: '447ff8000000000000' } },
  { id: 'E5', values: () => [hex('01020304').subarray(1, 3)], expect: { bytes: '323a0203' } },
  { id: 'E6', values: () => [Buffer.from('hi')], expect: { bytes: '323a6869' } },
  { id: 'E7', values: () => [struct([[-0, 1n], [0, 2n]])], expect: { bytes: '7b440000000000000000322b448000000000000000312b7d' } },
  { id: 'E8', values: () => [struct([['a', 'x'], ['a', 'y']])], expect: { code: 'DUPLICATE_KEY' } },
  { id: 'E9', values: () => [struct([[NaN, 1n], [NaNp, 2n]])], expect: { code: 'DUPLICATE_KEY' } },
  { id: 'E10', values: () => [struct([[struct([]), 1n], [struct([]), 2n]])], expect: { code: 'DUPLICATE_KEY' } },
  { id: 'E11', values: () => ['\uD800'], expect: { code: 'LONE_SURROGATE' } },
  { id: 'E12', values: () => ['a\uDC00b'], expect: { code: 'LONE_SURROGATE' } },
  { id: 'E13', values: () => [symbol('\uD83D')], expect: { code: 'LONE_SURROGATE' } },
  { id: 'E14', values: () => [struct([['\uD800', 1n]])], expect: { code: 'LONE_SURROGATE' } },
  {
    id: 'E15',
    values: () => [undefined, null, {}, new Number(1), Symbol('x'), () => 1, new Map(), new Int8Array(1), new Uint8ClampedArray(1)],
    expect: { code: 'INVALID_VALUE' },
  },
  {
    id: 'E16',
    values: () => [
      { kind: 'symbol', name: 1 },
      { kind: 'struct', entries: [[1n]] },
      { kind: 'struct' },
      { kind: 'record', label: 1n },
      { kind: 'record', fields: [] },
      { kind: 'other' },
    ],
    expect: { code: 'INVALID_VALUE' },
  },
  { id: 'E17', values: () => [hole()], expect: { code: 'INVALID_VALUE' } },
  // E18 calls the struct helper with an `undefined` value (through `unknown`): the helper copies it as given.
  { id: 'E18', values: () => [applyUnknown(struct, [[['a', undefined], ['a', 1n]]])], expect: { code: 'INVALID_VALUE' } },
  { id: 'E19', values: () => [[undefined, '\uD800']], expect: { code: 'INVALID_VALUE' } },
  { id: 'E20', values: () => [[[]]], options: { maxDepth: 1 }, expect: { code: 'LIMIT_DEPTH' } },
  { id: 'E21', values: () => [[]], options: { maxDepth: 0 }, expect: { code: 'LIMIT_DEPTH' } },
  { id: 'E22', values: () => [1n], options: { maxDepth: 0 }, expect: { bytes: '312b' } },
  {
    id: 'E23',
    values: () => {
      const a: SyrupValue[] = [];
      a.push(a);
      return [a];
    },
    expect: { code: 'LIMIT_DEPTH' },
  },
  { id: 'E24', values: () => [nestLists(1000)], options: { maxDepth: 1000 }, expect: { bytes: '5b'.repeat(1000) + '5d'.repeat(1000) } },
  { id: 'E25', values: () => [[-0, 0n, 0]], expect: { bytes: '5b448000000000000000302b4400000000000000005d' } },
  { id: 'E26', values: () => [{ kind: 'struct', entries: [['a', '\uD800'], [1n]] }], expect: { code: 'INVALID_VALUE' } },
  { id: 'E27', values: () => [[{ kind: 'struct' }]], options: { maxDepth: 1 }, expect: { code: 'INVALID_VALUE' } },
  { id: 'E28', values: () => [{ kind: 'struct' }], options: { maxDepth: 0 }, expect: { code: 'INVALID_VALUE' } },
  { id: 'E29', values: () => [[[undefined]]], options: { maxDepth: 1 }, expect: { code: 'LIMIT_DEPTH' } },
  // E30 as written (`Object.assign(() => 1, { kind: 'symbol', name: 'a' })`) throws TypeError in JS itself:
  // a function's own `name` is read-only. The intended value (a function with kind 'symbol' and name 'a')
  // is built with defineProperty instead. Reported as a vector defect.
  {
    id: 'E30',
    values: () => [Object.defineProperty(Object.assign(() => 1, { kind: 'symbol' }), 'name', { value: 'a', enumerable: true })],
    expect: { code: 'INVALID_VALUE' },
  },
  { id: 'E31', values: () => [Object.assign(new Map(), { kind: 'symbol', name: 'a' })], expect: { bytes: '312761' } },
  { id: 'E32', values: () => [Object.create(symbol('a'))], expect: { bytes: '312761' } },
  { id: 'E33', values: () => [Object.assign([1n], { kind: 'symbol', name: 'a' })], expect: { bytes: '5b312b5d' } },
  { id: 'E34', values: () => [Object.assign(hex('01'), { kind: 'symbol', name: 'a' })], expect: { bytes: '313a01' } },
  { id: 'E35', values: () => [Object.assign(new Number(1), { kind: 'record', label: 1n, fields: [] })], expect: { bytes: '3c312b3e' } },
  {
    id: 'E36',
    values: () => {
      // `{ kind: 'struct', entries: [ , ["a", 1n]] }`
      // eslint-disable-next-line no-sparse-arrays
      const entries: unknown[] = [, ['a', 1n]];
      return [{ kind: 'struct', entries }];
    },
    expect: { code: 'INVALID_VALUE' },
  },
  { id: 'E37', values: () => [[struct([['a', 1n], ['a', 2n]]), undefined]], expect: { code: 'DUPLICATE_KEY' } },
  { id: 'E38', values: () => [record('\uD800', [[]])], options: { maxDepth: 1 }, expect: { code: 'LONE_SURROGATE' } },
  { id: 'E39', values: () => [struct([[1n, '\uD800'], [1n, 2n]])], expect: { code: 'LONE_SURROGATE' } },
];

// ---------------------------------------------------------------------------
// M — malformed (decode throws)

export interface MVector {
  readonly id: string;
  readonly hex: string;
  readonly options?: DecodeOptions;
  readonly code: SyrupErrorCode;
  readonly offset: number;
  /** For LIMIT_SIZE: the SYRUP-PREFIX-4 trigger index (DEC-1: s+M-1; DEC-2: the D or terminator). */
  readonly sizeTrigger?: number;
}

export const M48_HEX =
  '3c333a7a6f6f313922546865204772616e64204d656e6167657269655b7b332761676531322b34276561747323343a66697368343a6d696365363a6b6962626c652434276e616d653722546162617468613627616c6976653f743627776569676874444020666666666666372773706563696573333a6361747d7b3327616765362b34276561747323373a62616e616e6173373a696e73656374732434276e616d65362247656f7267653627616c6976653f6636277765696768744440313d70a3d70a3d372773706563696573363a6d6f6e6b65797d7b332761676531322d342765617473232434276e616d6536224361737065723627616c6976653f66362777656967687444c041400000000000372773706563696573353a67686f73747d5d3e';

export const M: readonly MVector[] = [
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
  { id: 'M12', hex: '30312b', options: { maxIntegerDigits: 1 }, code: 'LEADING_ZERO', offset: 0 },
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
  { id: 'M48', hex: M48_HEX, code: 'UNSUPPORTED_TYPE', offset: 44 },
  { id: 'M49', hex: '5b'.repeat(129) + '5d'.repeat(129), code: 'LIMIT_DEPTH', offset: 128 },
  { id: 'M50', hex: '5b5d', options: { maxDepth: 0 }, code: 'LIMIT_DEPTH', offset: 0 },
  { id: 'M51', hex: '5b5b5d5d', options: { maxDepth: 1 }, code: 'LIMIT_DEPTH', offset: 1 },
  { id: 'M52', hex: '31'.repeat(1025) + '2b', code: 'LIMIT_DIGITS', offset: 1024 },
  { id: 'M53', hex: '31'.repeat(1025) + '3a', code: 'LIMIT_DIGITS', offset: 1024 },
  { id: 'M54', hex: '3130303a', options: { maxIntegerDigits: 2 }, code: 'LIMIT_DIGITS', offset: 2 },
  { id: 'M55', hex: '352268656c6c6f', options: { maxValueBytes: 4 }, code: 'LIMIT_SIZE', offset: 4, sizeTrigger: 1 },
  { id: 'M56', hex: '5b312b322b5d', options: { maxValueBytes: 5 }, code: 'LIMIT_SIZE', offset: 5, sizeTrigger: 4 },
  { id: 'M57', hex: '44', options: { maxValueBytes: 8 }, code: 'LIMIT_SIZE', offset: 8, sizeTrigger: 0 },
  { id: 'M58', hex: '31363737373231373a', code: 'LIMIT_SIZE', offset: 16777216, sizeTrigger: 8 },
  { id: 'M59', hex: '31313131312b', options: { maxValueBytes: 3 }, code: 'LIMIT_SIZE', offset: 3, sizeTrigger: 2 },
  { id: 'M60', hex: '5b313a61', options: { maxValueBytes: 4 }, code: 'LIMIT_SIZE', offset: 4, sizeTrigger: 3 },
  { id: 'M61', hex: '7474', options: { maxValueBytes: 1 }, code: 'TRAILING_BYTES', offset: 1 },
  {
    id: 'M62',
    hex: '3939393939393939393939393939393a',
    options: { maxValueBytes: Number.MAX_SAFE_INTEGER },
    code: 'TRUNCATED',
    offset: 16,
  },
  { id: 'M63', hex: '447ffc000000000000', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M64', hex: '447ff9000000000000', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M65', hex: '447ff8080000000000', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M66', hex: '447ff8000800000000', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M67', hex: '447ff8000008000000', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M68', hex: '447ff8000000080000', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M69', hex: '447ff8000000000800', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M70', hex: '447ff8000000000008', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M71', hex: '44fff0000000000001', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M72', hex: '44fff8000000000001', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M73', hex: '447fffffffffffffff', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M74', hex: '44ffffffffffffffff', code: 'NON_CANONICAL_NAN', offset: 0 },
  { id: 'M75', hex: '5b447ff80000000000085d', code: 'NON_CANONICAL_NAN', offset: 1 },
];

// ---------------------------------------------------------------------------
// P — decodePrefix

export type PExpect =
  | { readonly status: 'ok'; readonly value: SyrupValue; readonly consumed: number }
  | { readonly status: 'incomplete' }
  | { readonly status: 'throws'; readonly code: SyrupErrorCode; readonly offset: number; readonly sizeTrigger?: number };

export interface PVector {
  readonly id: string;
  readonly hex: string;
  readonly options?: DecodeOptions;
  readonly expect: PExpect;
}

export const P: readonly PVector[] = [
  { id: 'P1', hex: '', expect: { status: 'incomplete' } },
  { id: 'P2', hex: '74', expect: { status: 'ok', value: true, consumed: 1 } },
  { id: 'P3', hex: '74312b', expect: { status: 'ok', value: true, consumed: 1 } },
  { id: 'P4', hex: '312b5b', expect: { status: 'ok', value: 1n, consumed: 2 } },
  { id: 'P5', hex: '5b5d5b5d', expect: { status: 'ok', value: [], consumed: 2 } },
  { id: 'P6', hex: '7478', expect: { status: 'ok', value: true, consumed: 1 } },
  { id: 'P7', hex: '31', expect: { status: 'incomplete' } },
  { id: 'P8', hex: '30', expect: { status: 'incomplete' } },
  { id: 'P9', hex: '3030', expect: { status: 'throws', code: 'LEADING_ZERO', offset: 0 } },
  { id: 'P10', hex: '3522616263', expect: { status: 'incomplete' } },
  { id: 'P11', hex: '3222c3', expect: { status: 'incomplete' } },
  { id: 'P12', hex: '3122c3', expect: { status: 'throws', code: 'INVALID_UTF8', offset: 0 } },
  { id: 'P13', hex: '5b', expect: { status: 'incomplete' } },
  { id: 'P14', hex: '7b312261', expect: { status: 'incomplete' } },
  { id: 'P15', hex: '7b312262312b312261', expect: { status: 'throws', code: 'UNSORTED_KEYS', offset: 6 } },
  { id: 'P16', hex: '447ff8', expect: { status: 'incomplete' } },
  { id: 'P17', hex: '31363737373231373a', expect: { status: 'throws', code: 'LIMIT_SIZE', offset: 16777216, sizeTrigger: 8 } },
  { id: 'P18', hex: '5b'.repeat(129), expect: { status: 'throws', code: 'LIMIT_DEPTH', offset: 128 } },
  { id: 'P19', hex: '78', expect: { status: 'throws', code: 'UNEXPECTED_BYTE', offset: 0 } },
  { id: 'P20', hex: '2074', expect: { status: 'throws', code: 'UNEXPECTED_BYTE', offset: 0 } },
  { id: 'P21', hex: '74', options: { maxValueBytes: 1 }, expect: { status: 'ok', value: true, consumed: 1 } },
  { id: 'P22', hex: '31', options: { maxValueBytes: 1 }, expect: { status: 'throws', code: 'LIMIT_SIZE', offset: 1, sizeTrigger: 0 } },
  { id: 'P23', hex: '5b313a61', options: { maxValueBytes: 4 }, expect: { status: 'throws', code: 'LIMIT_SIZE', offset: 4, sizeTrigger: 3 } },
  { id: 'P24', hex: '3939393939393939393939393939393a', options: { maxValueBytes: Number.MAX_SAFE_INTEGER }, expect: { status: 'incomplete' } },
  { id: 'P25', hex: '447ff800000000000178', expect: { status: 'throws', code: 'NON_CANONICAL_NAN', offset: 0 } },
  { id: 'P26', hex: '3122c378', expect: { status: 'throws', code: 'INVALID_UTF8', offset: 0 } },
  { id: 'P27', hex: '7b312261312b312261', expect: { status: 'throws', code: 'DUPLICATE_KEY', offset: 6 } },
];

// ---------------------------------------------------------------------------
// S — stream decoder

export type SStep =
  | { readonly chunk: unknown; readonly returns: readonly SyrupValue[]; readonly pending: number }
  | { readonly chunk: unknown; readonly throws: SyrupErrorCode; readonly offset: number; readonly pending: number }
  /** throws the same object as the previous failing push */
  | { readonly chunk: unknown; readonly throwsSame: true; readonly pending: number }
  | { readonly chunk: unknown; readonly typeError: true; readonly pending: number };

export interface SVector {
  readonly id: string;
  readonly options?: DecodeOptions;
  /** S15: mutate the options object after creation. */
  readonly afterCreate?: (o: { maxDepth?: number }) => void;
  readonly steps: () => readonly SStep[];
}

export const S: readonly SVector[] = [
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
      const steps: SStep[] = [];
      for (let i = 0; i < b.length; i++) {
        const last = i === b.length - 1;
        steps.push({ chunk: b.subarray(i, i + 1), returns: last ? [V53_VALUE] : [], pending: last ? 0 : i + 1 });
      }
      return steps;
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
      { chunk: ascii('x'), throws: 'UNEXPECTED_BYTE', offset: 1, pending: 0 },
      { chunk: ascii('t'), throwsSame: true, pending: 0 },
    ],
  },
  { id: 'S5', steps: () => [{ chunk: ascii('tx'), throws: 'UNEXPECTED_BYTE', offset: 1, pending: 0 }] },
  {
    id: 'S6',
    steps: () => [
      { chunk: ascii('{1"b1+'), returns: [], pending: 6 },
      { chunk: ascii('1"a'), throws: 'UNSORTED_KEYS', offset: 6, pending: 6 },
    ],
  },
  {
    id: 'S7',
    options: { maxValueBytes: 4 },
    steps: () => [
      { chunk: ascii('t'), returns: [true], pending: 0 },
      { chunk: ascii('5"he'), throws: 'LIMIT_SIZE', offset: 5, pending: 0 },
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
  {
    id: 'S10',
    steps: () => [
      { chunk: ascii('1'), returns: [], pending: 1 },
      { chunk: '+', typeError: true, pending: 1 },
      { chunk: ascii('+'), returns: [1n], pending: 0 },
    ],
  },
  {
    id: 'S11',
    steps: () => [
      { chunk: ascii('x'), throws: 'UNEXPECTED_BYTE', offset: 0, pending: 0 },
      { chunk: null, throwsSame: true, pending: 0 },
      { chunk: ascii('t'), throwsSame: true, pending: 0 },
    ],
  },
  {
    id: 'S12',
    options: { maxValueBytes: 4 },
    steps: () => [
      { chunk: ascii('[1:'), returns: [], pending: 3 },
      { chunk: ascii('a'), throws: 'LIMIT_SIZE', offset: 4, pending: 3 },
    ],
  },
  {
    id: 'S13',
    options: { maxValueBytes: 4 },
    steps: () => [
      { chunk: ascii('t'), returns: [true], pending: 0 },
      { chunk: ascii('[1:a'), throws: 'LIMIT_SIZE', offset: 5, pending: 0 },
    ],
  },
  {
    id: 'S14',
    options: { maxValueBytes: Number.MAX_SAFE_INTEGER },
    steps: () => [
      { chunk: ascii('999999999999999:'), returns: [], pending: 16 },
      { chunk: ascii('ab'), returns: [], pending: 18 },
    ],
  },
  {
    id: 'S15',
    options: { maxDepth: 1 },
    afterCreate: (o) => {
      o.maxDepth = 0;
    },
    steps: () => [{ chunk: ascii('[]'), returns: [[]], pending: 0 }],
  },
];

// ---------------------------------------------------------------------------
// C — compareBytes

export interface CVector {
  readonly id: string;
  readonly a: () => Uint8Array;
  readonly b: () => Uint8Array;
  readonly result: -1 | 0 | 1;
}

export const C: readonly CVector[] = [
  { id: 'C1', a: () => hex(''), b: () => hex(''), result: 0 },
  { id: 'C2', a: () => hex('01'), b: () => hex('02'), result: -1 },
  { id: 'C3', a: () => hex('02'), b: () => hex('01'), result: 1 },
  { id: 'C4', a: () => hex('01'), b: () => hex('0100'), result: -1 },
  { id: 'C5', a: () => hex('0100'), b: () => hex('01'), result: 1 },
  { id: 'C6', a: () => hex('ff'), b: () => hex('0000'), result: 1 },
  { id: 'C7', a: () => hex('000102').subarray(1), b: () => hex('0102'), result: 0 },
  { id: 'C8', a: () => hex('80'), b: () => hex('7f'), result: 1 },
];

/** Re-exported for the float vectors. */
export { floatOfHex };
