// Table M (decode throws) and the decoding algorithm SYRUP-DEC-1 .. SYRUP-DEC-16, SYRUP-ERR-2/3.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SyrupError, decode, decodePrefix, encode } from '../index.ts';
import type { DecodeOptions, SyrupErrorCode } from '../index.ts';
import { M } from './vectors.ts';
import type { MVector } from './vectors.ts';
import { ascii, assertDecodedEqual, catchError, concat, expectSyrupError, hex, toHex } from './util.ts';

function byCode(...codes: SyrupErrorCode[]): MVector[] {
  return M.filter((m) => codes.includes(m.code));
}
function pick(...ids: string[]): MVector[] {
  const out = M.filter((m) => ids.includes(m.id));
  assert.equal(out.length, ids.length);
  return out;
}

function runM(m: MVector): void {
  const b = hex(m.hex);
  expectSyrupError(() => decode(b, m.options), m.code, m.offset, m.id);
}

// ---------------------------------------------------------------------------
// Every M vector: decode throws exactly this code and offset

for (const m of M) {
  test(`SYRUP-ERR-2, SYRUP-ERR-3: ${m.id} decode throws ${m.code} at offset ${m.offset}`, () => {
    runM(m);
    const e = catchError(() => decode(hex(m.hex), m.options));
    assert.ok(e instanceof SyrupError);
    assert.equal(e.name, 'SyrupError');
    assert.ok(Number.isInteger(e.offset) && (e.offset ?? -1) >= 0, 'offset is a non-negative integer number');
  });
}

// Each requirement re-runs the M vectors that exercise it.
for (const m of byCode('TRUNCATED')) {
  test(`SYRUP-DEC-1: ${m.id} exhausted input makes decode throw TRUNCATED at the buffer length`, () => {
    runM(m);
    assert.equal(m.offset, hex(m.hex).length);
  });
}
for (const m of byCode('LIMIT_SIZE')) {
  test(`SYRUP-DEC-1, SYRUP-DEC-2, SYRUP-LIM-2: ${m.id} LIMIT_SIZE at s + M`, () => runM(m));
}
for (const m of byCode('UNEXPECTED_BYTE')) {
  test(`SYRUP-DEC-3: ${m.id} a byte that cannot start a value (or continue a token) is UNEXPECTED_BYTE`, () => runM(m));
}
for (const m of [...byCode('LEADING_ZERO'), ...byCode('LIMIT_DIGITS'), ...pick('M41')]) {
  test(`SYRUP-DEC-4: ${m.id} digit run checks`, () => runM(m));
}
for (const m of byCode('NEGATIVE_ZERO')) {
  test(`SYRUP-DEC-5: ${m.id} 0- is NEGATIVE_ZERO`, () => runM(m));
}
for (const m of pick('M15', 'M58', 'M10', 'M11', 'M53')) {
  test(`SYRUP-DEC-6: ${m.id} byte-array length prefix`, () => runM(m));
}
for (const m of [...byCode('INVALID_UTF8'), ...pick('M14')]) {
  test(`SYRUP-DEC-7: ${m.id} strings and symbols must be well-formed UTF-8, reported at the start of the token`, () => runM(m));
}
for (const m of [...byCode('NON_CANONICAL_NAN'), ...pick('M16', 'M17')]) {
  test(`SYRUP-DEC-8: ${m.id} float64: only the canonical NaN bit pattern is accepted`, () => runM(m));
}
for (const m of pick('M3', 'M4', 'M5', 'M7')) {
  test(`SYRUP-DEC-9: ${m.id} whitespace is never skipped`, () => runM(m));
}
for (const m of byCode('UNSUPPORTED_TYPE')) {
  test(`SYRUP-DEC-10: ${m.id} sets and single floats are UNSUPPORTED_TYPE wherever a value may begin`, () => runM(m));
}
for (const m of byCode('LIMIT_DEPTH')) {
  test(`SYRUP-DEC-11: ${m.id} LIMIT_DEPTH at the container byte that would exceed maxDepth`, () => runM(m));
}
for (const m of pick('M4', 'M5', 'M18', 'M39', 'M24', 'M31', 'M47')) {
  test(`SYRUP-DEC-12: ${m.id} list elements`, () => runM(m));
}
for (const m of [...byCode('RECORD_MISSING_LABEL'), ...pick('M20')]) {
  test(`SYRUP-DEC-13: ${m.id} record label`, () => runM(m));
}
for (const m of [...byCode('UNSORTED_KEYS', 'DUPLICATE_KEY', 'STRUCT_MISSING_VALUE'), ...pick('M19')]) {
  test(`SYRUP-DEC-14: ${m.id} struct keys strictly ascending by raw bytes, and every key has a value`, () => runM(m));
}
for (const m of [...byCode('TRAILING_BYTES'), ...pick('M1')]) {
  test(`SYRUP-DEC-16: ${m.id} decode needs exactly one value occupying the whole buffer`, () => runM(m));
}
for (const m of pick('M62')) {
  test(`SYRUP-LIM-3: ${m.id} a huge allowed length is TRUNCATED, never an allocation error`, () => runM(m));
}
for (const m of pick('M54', 'M53', 'M52')) {
  test(`SYRUP-LIM-4: ${m.id} maxIntegerDigits bounds integers and length prefixes`, () => runM(m));
}

test('SYRUP-DEC-2, SYRUP-LIM-2: M56/M51/M60 with the limit one larger (notes under table M)', () => {
  assertDecodedEqual(decode(hex('5b312b322b5d'), { maxValueBytes: 6 }), [1n, 2n]);
  assertDecodedEqual(decode(hex('5b5b5d5d'), { maxDepth: 2 }), [[]]);
  expectSyrupError(() => decode(hex('5b313a61'), { maxValueBytes: 5 }), 'TRUNCATED', 4);
});

// ---------------------------------------------------------------------------
// SYRUP-DEC-1 / SYRUP-DEC-2: size checks

test('SYRUP-DEC-1: the size check runs before the availability check, at the first needed byte at relative index M', () => {
  expectSyrupError(() => decode(hex('5b'), { maxValueBytes: 1 }), 'LIMIT_SIZE', 1);
  expectSyrupError(() => decode(hex('5b5b'), { maxValueBytes: 2 }), 'LIMIT_SIZE', 2);
  expectSyrupError(() => decode(hex('31'), { maxValueBytes: 1 }), 'LIMIT_SIZE', 1);
  expectSyrupError(() => decode(hex('3132'), { maxValueBytes: 2 }), 'LIMIT_SIZE', 2);
  // the byte at index M exists, and is invalid: the size check wins
  expectSyrupError(() => decode(ascii('[1+x'), { maxValueBytes: 3 }), 'LIMIT_SIZE', 3);
  // without the limit the same bytes are exhausted
  expectSyrupError(() => decode(hex('5b'), { maxValueBytes: 2 }), 'TRUNCATED', 1);
  // a complete value of exactly M bytes is fine
  assertDecodedEqual(decode(ascii('[1+]'), { maxValueBytes: 4 }), [1n]);
  assertDecodedEqual(decode(ascii('[1+]'), { maxValueBytes: 5 }), [1n]);
});

test('SYRUP-DEC-2: fixed-size and length-prefixed payloads are size-checked before availability', () => {
  // float: e = index(D) + 9
  assert.equal(decode(hex('443ff0000000000000'), { maxValueBytes: 9 }), 1);
  expectSyrupError(() => decode(hex('443ff0000000000000'), { maxValueBytes: 8 }), 'LIMIT_SIZE', 8);
  expectSyrupError(() => decode(hex('5b44'), { maxValueBytes: 10 }), 'TRUNCATED', 2, 'e - s = 10 is allowed');
  expectSyrupError(() => decode(hex('5b44'), { maxValueBytes: 9 }), 'LIMIT_SIZE', 9);
  // byte array, string, symbol: e = t + 1 + L, with all payload bytes present
  for (const t of [':', '"', "'"]) {
    const b = ascii(`3${t}abc`);
    assert.ok(decode(b, { maxValueBytes: 5 }) !== undefined);
    expectSyrupError(() => decode(b, { maxValueBytes: 4 }), 'LIMIT_SIZE', 4, `terminator ${t}`);
    // none of the payload present
    expectSyrupError(() => decode(ascii(`3${t}`), { maxValueBytes: 4 }), 'LIMIT_SIZE', 4, `terminator ${t}, no payload`);
  }
  // L is compared exactly, however many digits it has
  const M = Number.MAX_SAFE_INTEGER; // 9007199254740991
  expectSyrupError(() => decode(ascii(`${'9'.repeat(40)}:`), { maxValueBytes: M }), 'LIMIT_SIZE', M);
  expectSyrupError(() => decode(ascii(`${'9'.repeat(40)}"`), { maxValueBytes: M }), 'LIMIT_SIZE', M);
  // 16 digits, t = 16: e = 17 + L. L = M - 17 is allowed (e = M), L = M - 16 is not.
  expectSyrupError(() => decode(ascii('9007199254740974:'), { maxValueBytes: M }), 'TRUNCATED', 17);
  expectSyrupError(() => decode(ascii('9007199254740975:'), { maxValueBytes: M }), 'LIMIT_SIZE', M);
  // 17 digits whose value is not exactly representable as a double
  expectSyrupError(() => decode(ascii('90071992547409930:'), { maxValueBytes: M }), 'LIMIT_SIZE', M);
  // nested: the limit is relative to the top-level start
  expectSyrupError(() => decode(ascii('[1+3:abc]'), { maxValueBytes: 7 }), 'LIMIT_SIZE', 7);
  assertDecodedEqual(decode(ascii('[1+3:abc]'), { maxValueBytes: 9 }), [1n, hex('616263')]);
  expectSyrupError(() => decode(ascii('[1+3:abc]'), { maxValueBytes: 8 }), 'LIMIT_SIZE', 8);
});

// ---------------------------------------------------------------------------
// SYRUP-DEC-3: value start, all 256 bytes, in each value-start position

const VALUE_START_OK = new Set([...'0123456789tfD[{<'].map((c) => c.charCodeAt(0)));

function startCode(byte: number): SyrupErrorCode | null {
  if (VALUE_START_OK.has(byte)) return null;
  if (byte === 0x46 || byte === 0x23) return 'UNSUPPORTED_TYPE';
  return 'UNEXPECTED_BYTE';
}

test('SYRUP-DEC-3, SYRUP-DEC-10: every byte at top level selects a type or throws at offset 0', () => {
  for (let x = 0; x < 256; x++) {
    const code = startCode(x);
    if (code === null) continue;
    expectSyrupError(() => decode(new Uint8Array([x])), code, 0, `byte ${x.toString(16)}`);
    expectSyrupError(() => decode(new Uint8Array([x, 0x74])), code, 0, `byte ${x.toString(16)} + t`);
  }
  // the listed ones explicitly
  for (const c of ' \t\r\n]}>$+-:"\'(lde') expectSyrupError(() => decode(ascii(`${c}`)), 'UNEXPECTED_BYTE', 0, JSON.stringify(c));
});

test('SYRUP-DEC-3, SYRUP-DEC-10, SYRUP-DEC-12, SYRUP-DEC-13, SYRUP-DEC-14: value-start bytes in nested positions', () => {
  // [prefix, the byte that closes the container at this position (or null), [byte, error] for a closer that is an error here]
  const positions: [string, string | null, [string, SyrupErrorCode] | null][] = [
    ['[', ']', null], // list element
    ['[1+', ']', null], // later list element
    ['<', null, ['>', 'RECORD_MISSING_LABEL']], // record label
    ['<1+', '>', null], // record field
    ['{', '}', null], // struct key
    ['{1"a', null, ['}', 'STRUCT_MISSING_VALUE']], // struct value
    ['{1"a1+', '}', null], // later struct key
  ];
  for (const [prefix, closer, special] of positions) {
    const p = ascii(prefix);
    for (let x = 0; x < 256; x++) {
      const ch = String.fromCharCode(x);
      const b = concat(p, new Uint8Array([x]));
      if (ch === closer) continue;
      if (special !== null && ch === special[0]) {
        expectSyrupError(() => decode(b), special[1], p.length, `${prefix} + ${ch}`);
        continue;
      }
      const code = startCode(x);
      if (code === null) continue;
      expectSyrupError(() => decode(b), code, p.length, `${prefix} + byte ${x.toString(16)}`);
    }
  }
});

// ---------------------------------------------------------------------------
// SYRUP-DEC-4 / SYRUP-DEC-5: digit runs

test('SYRUP-DEC-4: the first non-digit ends a run; only + - : " \' terminate it', () => {
  const terms = new Set([0x2b, 0x2d, 0x3a, 0x22, 0x27]);
  for (let x = 0; x < 256; x++) {
    if (x >= 0x30 && x <= 0x39) continue;
    if (terms.has(x)) continue;
    expectSyrupError(() => decode(new Uint8Array([0x31, x])), 'UNEXPECTED_BYTE', 1, `1 + byte ${x.toString(16)}`);
    expectSyrupError(() => decode(new Uint8Array([0x5b, 0x31, 0x32, x])), 'UNEXPECTED_BYTE', 3, `[12 + byte ${x.toString(16)}`);
    expectSyrupError(() => decode(new Uint8Array([0x30, x])), 'UNEXPECTED_BYTE', 1, `0 + byte ${x.toString(16)}`);
  }
  // 0 with each terminator is fine (except 0- below)
  assert.equal(decode(ascii('0+')), 0n);
  assertDecodedEqual(decode(ascii('0:')), hex(''));
  assert.equal(decode(ascii('0"')), '');
});

test('SYRUP-DEC-4: LEADING_ZERO at r on the second digit; LIMIT_DIGITS at the (K+1)th digit; LEADING_ZERO first', () => {
  expectSyrupError(() => decode(ascii('00')), 'LEADING_ZERO', 0);
  expectSyrupError(() => decode(ascii('[1+007+]')), 'LEADING_ZERO', 3);
  expectSyrupError(() => decode(ascii('09"')), 'LEADING_ZERO', 0);
  expectSyrupError(() => decode(ascii("01'a")), 'LEADING_ZERO', 0);
  expectSyrupError(() => decode(ascii('00+'), { maxIntegerDigits: 1 }), 'LEADING_ZERO', 0);
  assert.equal(decode(ascii('123+'), { maxIntegerDigits: 3 }), 123n);
  expectSyrupError(() => decode(ascii('1234+'), { maxIntegerDigits: 3 }), 'LIMIT_DIGITS', 3);
  expectSyrupError(() => decode(ascii('[1234+]'), { maxIntegerDigits: 3 }), 'LIMIT_DIGITS', 4);
  expectSyrupError(() => decode(ascii('12'), { maxIntegerDigits: 1 }), 'LIMIT_DIGITS', 1, 'before the terminator is seen');
  assert.equal(decode(ascii('9+'), { maxIntegerDigits: 1 }), 9n);
  expectSyrupError(() => decode(ascii('10:aaaaaaaaaa'), { maxIntegerDigits: 1 }), 'LIMIT_DIGITS', 1);
  assert.equal(decode(ascii('10"aaaaaaaaaa'), { maxIntegerDigits: 2 }), 'aaaaaaaaaa');
  // a run of exactly K digits with the default K = 1024 (V52) and K+1 (M52)
  assert.equal(decode(ascii(`${'9'.repeat(1024)}-`)), -BigInt('9'.repeat(1024)));
});

test('SYRUP-DEC-5: + gives the bigint, - its negation; 0- is NEGATIVE_ZERO at r', () => {
  assert.equal(decode(ascii('5-')), -5n);
  assert.equal(decode(ascii('5+')), 5n);
  assert.equal(decode(ascii('9007199254740993+')), 9007199254740993n);
  assert.equal(decode(ascii('9007199254740993-')), -9007199254740993n);
  expectSyrupError(() => decode(ascii('[1+0-]')), 'NEGATIVE_ZERO', 3);
  expectSyrupError(() => decode(ascii('{0-1+}')), 'NEGATIVE_ZERO', 1);
  assertDecodedEqual(decode(ascii('[0+10-]')), [0n, -10n]);
});

// ---------------------------------------------------------------------------
// SYRUP-DEC-6 / SYRUP-DEC-7: payloads

test('SYRUP-DEC-6: a byte array is exactly the next L bytes', () => {
  assertDecodedEqual(decode(ascii('0:')), hex(''));
  assertDecodedEqual(decode(hex('333a00ff7f')), hex('00ff7f'));
  assertDecodedEqual(decode(concat(ascii('12:'), hex('5b5d7b7d3c3e2b2d3a22277f'))), hex('5b5d7b7d3c3e2b2d3a22277f'));
  assertDecodedEqual(decode(ascii('[2:]]1:[]')), [hex('5d5d'), hex('5b')]);
  expectSyrupError(() => decode(ascii('3:ab')), 'TRUNCATED', 4);
  expectSyrupError(() => decode(ascii('2:abc')), 'TRAILING_BYTES', 4);
});

test('SYRUP-DEC-7: UTF-8 validity per the Unicode Standard; INVALID_UTF8 at the start r of the digit run', () => {
  const ok: [string, string][] = [
    ['f48fbfbf', '\u{10FFFF}'],
    ['ed9fbf', '퟿'],
    ['ee8080', ''],
    ['efbfbf', '￿'],
    ['efbbbf61', '﻿a'],
    ['00', '\u0000'],
    ['7f', '\u007F'],
    ['c280', '\u0080'],
    ['e0a080', 'ࠀ'],
    ['f0908080', '\u{10000}'],
  ];
  for (const [h, s] of ok) {
    const n = h.length / 2;
    assert.equal(decode(concat(ascii(`${n}"`), hex(h))), s, h);
    const sym = decode(concat(ascii(`${n}'`), hex(h)));
    assert.deepStrictEqual(sym, { kind: 'symbol', name: s });
  }
  const bad = ['80', 'bf', 'c0af', 'c1bf', 'e08080', 'e09fbf', 'eda080', 'edbfbf', 'f08f bfbf', 'f4908080', 'f5808080', 'ff', 'fe', 'c3', 'e282', 'f09f98', 'c3c3', 'e2 28a1', 'f8888080 80'];
  for (const h0 of bad) {
    const h = h0.replace(/ /g, '');
    const n = h.length / 2;
    expectSyrupError(() => decode(concat(ascii(`${n}"`), hex(h))), 'INVALID_UTF8', 0, `string ${h}`);
    expectSyrupError(() => decode(concat(ascii(`${n}'`), hex(h))), 'INVALID_UTF8', 0, `symbol ${h}`);
    expectSyrupError(() => decode(concat(ascii(`[t${n}"`), hex(h), ascii(']'))), 'INVALID_UTF8', 2, `nested ${h}`);
  }
  // a multi-digit length: offset is the first digit
  expectSyrupError(() => decode(concat(ascii('[10"'), ascii('aaaaaaaaa'), hex('ff'), ascii(']'))), 'INVALID_UTF8', 1);
  // the bad byte early in the payload but the payload is truncated: TRUNCATED, since all L bytes must be available first
  expectSyrupError(() => decode(concat(ascii('5"'), hex('ff61'))), 'TRUNCATED', 4);
  // BOM is kept
  const bom = decode(hex('3622efbbbf616263'));
  assert.equal(bom, '﻿abc');
  assert.equal(typeof bom === 'string' ? bom.length : -1, 4);
});

// ---------------------------------------------------------------------------
// SYRUP-DEC-8: float64

test('SYRUP-DEC-8: -0, ±Infinity and subnormals decode with exactly their bits', () => {
  assert.ok(Object.is(decode(hex('448000000000000000')), -0));
  assert.ok(Object.is(decode(hex('440000000000000000')), 0));
  assert.equal(decode(hex('447ff0000000000000')), Infinity);
  assert.equal(decode(hex('44fff0000000000000')), -Infinity);
  assert.equal(decode(hex('440000000000000001')), 5e-324);
  assert.equal(decode(hex('448000000000000001')), -5e-324);
  assert.equal(decode(hex('44000fffffffffffff')), 2.225073858507201e-308);
  assert.ok(Number.isNaN(decode(hex('447ff8000000000000'))));
  expectSyrupError(() => decode(hex('5b312b447ff00000000000ff5d')), 'NON_CANONICAL_NAN', 3);
  // the canonical NaN as a struct value
  assertDecodedEqual(decode(concat(ascii('{1"a'), hex('447ff8000000000000'), ascii('}'))), { kind: 'struct', entries: [['a', NaN]] });
});

// ---------------------------------------------------------------------------
// SYRUP-DEC-9: whitespace

test('SYRUP-DEC-9: SP, HT, CR, LF are rejected everywhere', () => {
  for (const ws of [' ', '\t', '\r', '\n']) {
    const cases: [string, SyrupErrorCode, number][] = [
      [`${ws}t`, 'UNEXPECTED_BYTE', 0],
      [`t${ws}`, 'TRAILING_BYTES', 1],
      [`[${ws}]`, 'UNEXPECTED_BYTE', 1],
      [`[t${ws}f]`, 'UNEXPECTED_BYTE', 2],
      [`1${ws}+`, 'UNEXPECTED_BYTE', 1],
      [`{1"a${ws}1+}`, 'UNEXPECTED_BYTE', 4],
      [`{1"a1+${ws}}`, 'UNEXPECTED_BYTE', 6],
      [`<${ws}1'a>`, 'UNEXPECTED_BYTE', 1],
      [`<1'a${ws}>`, 'UNEXPECTED_BYTE', 4],
      [`D${ws}`, 'TRUNCATED', 2],
    ];
    for (const [s, code, off] of cases) expectSyrupError(() => decode(ascii(s)), code, off, JSON.stringify(s));
  }
  // whitespace inside a payload is content
  assert.equal(decode(ascii('3" a ')), ' a ');
});

// ---------------------------------------------------------------------------
// SYRUP-DEC-10: sets and single floats, nested

test('SYRUP-DEC-10: F and # throw UNSUPPORTED_TYPE in every value position', () => {
  for (const c of ['F', '#']) {
    const cases: [string, number][] = [
      [`${c}`, 0],
      [`[${c}`, 1],
      [`[t${c}`, 2],
      [`<${c}`, 1],
      [`<t${c}`, 2],
      [`{${c}`, 1],
      [`{1"a${c}`, 4],
      [`{1"a1+${c}`, 6],
      [`[[[${c}`, 3],
    ];
    for (const [s, off] of cases) expectSyrupError(() => decode(ascii(s)), 'UNSUPPORTED_TYPE', off, s);
  }
  // inside payloads F and # are content
  assert.equal(decode(ascii('2"F#')), 'F#');
});

// ---------------------------------------------------------------------------
// SYRUP-DEC-11: depth

test('SYRUP-DEC-11: depth counts open lists, structs and records; siblings do not accumulate; D = 0 accepts scalars', () => {
  expectSyrupError(() => decode(ascii("<<1'a>>"), { maxDepth: 1 }), 'LIMIT_DEPTH', 1);
  expectSyrupError(() => decode(ascii('{0+[]}'), { maxDepth: 1 }), 'LIMIT_DEPTH', 3);
  expectSyrupError(() => decode(ascii('{[]0+}'), { maxDepth: 1 }), 'LIMIT_DEPTH', 1);
  expectSyrupError(() => decode(ascii('<[]>'), { maxDepth: 1 }), 'LIMIT_DEPTH', 1);
  expectSyrupError(() => decode(ascii('{'), { maxDepth: 0 }), 'LIMIT_DEPTH', 0);
  expectSyrupError(() => decode(ascii('<'), { maxDepth: 0 }), 'LIMIT_DEPTH', 0);
  assertDecodedEqual(decode(ascii('[[][][]]'), { maxDepth: 2 }), [[], [], []]);
  assertDecodedEqual(decode(ascii('{[]0+}'), { maxDepth: 2 }), { kind: 'struct', entries: [[[], 0n]] });
  for (const s of ['t', 'f', '1+', '1-', '1:a', '1"a', "1'a", 'D\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000']) {
    assert.ok(decode(ascii(s), { maxDepth: 0 }) !== undefined, s);
  }
  expectSyrupError(() => decode(ascii('t['), { maxDepth: 0 }), 'TRAILING_BYTES', 1);
});

// ---------------------------------------------------------------------------
// SYRUP-DEC-12 .. 14: containers

test('SYRUP-DEC-12: ] closes a list; any other byte starts a value', () => {
  assertDecodedEqual(decode(ascii('[[]t[f]]')), [[], true, [false]]);
  expectSyrupError(() => decode(ascii('[>')), 'UNEXPECTED_BYTE', 1);
  expectSyrupError(() => decode(ascii('[}')), 'UNEXPECTED_BYTE', 1);
});

test('SYRUP-DEC-13: > at the label position is RECORD_MISSING_LABEL; after the label > closes', () => {
  expectSyrupError(() => decode(ascii('[<>]')), 'RECORD_MISSING_LABEL', 2);
  expectSyrupError(() => decode(ascii("<1'a<>>")), 'RECORD_MISSING_LABEL', 5);
  assertDecodedEqual(decode(ascii("<1'a>")), { kind: 'record', label: { kind: 'symbol', name: 'a' }, fields: [] });
  expectSyrupError(() => decode(ascii('<]')), 'UNEXPECTED_BYTE', 1);
  expectSyrupError(() => decode(ascii('<t]')), 'UNEXPECTED_BYTE', 2);
});

test('SYRUP-DEC-14: keys compared only with the previous key of the same struct, before the value is read', () => {
  // inner struct keys are not compared with outer keys
  assertDecodedEqual(decode(ascii('{1"b{1"a1+}}')), { kind: 'struct', entries: [['b', { kind: 'struct', entries: [['a', 1n]] }]] });
  assertDecodedEqual(decode(ascii('{1"a{1"z1+}1"b2+}')), {
    kind: 'struct',
    entries: [
      ['a', { kind: 'struct', entries: [['z', 1n]] }],
      ['b', 2n],
    ],
  });
  // comparison before the value position: UNSORTED_KEYS rather than STRUCT_MISSING_VALUE or a value error
  expectSyrupError(() => decode(ascii('{1"b1+1"a}')), 'UNSORTED_KEYS', 6);
  expectSyrupError(() => decode(ascii('{1"b1+1"ax')), 'UNSORTED_KEYS', 6);
  expectSyrupError(() => decode(ascii('{1"a1+1"a}')), 'DUPLICATE_KEY', 6);
  // raw bytes of container keys
  expectSyrupError(() => decode(ascii('{[1+]t[1+]f}')), 'DUPLICATE_KEY', 6);
  expectSyrupError(() => decode(ascii('{[2+]t[1+]f}')), 'UNSORTED_KEYS', 6);
  assertDecodedEqual(decode(ascii('{[1+]t[2+]f}')), { kind: 'struct', entries: [[[1n], true], [[2n], false]] });
  // a proper prefix sorts first: 1"a < 2"aa (length prefix) and 1:a < 1:a? (bytes) are byte-wise
  expectSyrupError(() => decode(ascii('{2"aa1+1"b2+}')), 'UNSORTED_KEYS', 7);
  // keys compared per struct level when nested in keys
  expectSyrupError(() => decode(ascii('{{1"b1+1"a2+}t}')), 'UNSORTED_KEYS', 7);
  // the third key is compared with the second, not the first
  expectSyrupError(() => decode(ascii('{1"a1+1"c2+1"b3+}')), 'UNSORTED_KEYS', 11);
  // STRUCT_MISSING_VALUE at the closing brace's offset
  expectSyrupError(() => decode(ascii('{1"a1+1"b}')), 'STRUCT_MISSING_VALUE', 9);
  expectSyrupError(() => decode(ascii('{[]}')), 'STRUCT_MISSING_VALUE', 3);
});

// ---------------------------------------------------------------------------
// SYRUP-DEC-16

test('SYRUP-DEC-16: errors inside the value take precedence over trailing bytes; trailing test is not a read', () => {
  expectSyrupError(() => decode(ascii('[xtt')), 'UNEXPECTED_BYTE', 1);
  expectSyrupError(() => decode(ascii('tx')), 'TRAILING_BYTES', 1);
  expectSyrupError(() => decode(ascii('t ')), 'TRAILING_BYTES', 1);
  expectSyrupError(() => decode(ascii('[]]')), 'TRAILING_BYTES', 2);
  expectSyrupError(() => decode(ascii('1+1+')), 'TRAILING_BYTES', 2);
  expectSyrupError(() => decode(ascii('[t]t'), { maxValueBytes: 3 }), 'TRAILING_BYTES', 3);
  expectSyrupError(() => decode(new Uint8Array(0)), 'TRUNCATED', 0);
  expectSyrupError(() => decode(new Uint8Array(0), { maxValueBytes: 1 }), 'TRUNCATED', 0);
});

// ---------------------------------------------------------------------------
// SYRUP-ERR-2: first fault met left to right

test('SYRUP-ERR-2: with several faults, the first met reading left to right is reported', () => {
  const cases: [string, DecodeOptions | undefined, SyrupErrorCode, number][] = [
    ['[01+x', undefined, 'LEADING_ZERO', 1],
    ['[x01+', undefined, 'UNEXPECTED_BYTE', 1],
    ['{1"b1+1"a<>}', undefined, 'UNSORTED_KEYS', 6],
    ['[0-F', undefined, 'NEGATIVE_ZERO', 1],
    ['[F0-', undefined, 'UNSUPPORTED_TYPE', 1],
    ['[[[', { maxDepth: 2, maxValueBytes: 3 }, 'LIMIT_DEPTH', 2],
    ['[[[', { maxDepth: 2, maxValueBytes: 2 }, 'LIMIT_SIZE', 2],
    ['1234567', { maxIntegerDigits: 3, maxValueBytes: 3 }, 'LIMIT_SIZE', 3],
    ['1234567', { maxIntegerDigits: 3, maxValueBytes: 4 }, 'LIMIT_DIGITS', 3],
    ['01234', { maxIntegerDigits: 1 }, 'LEADING_ZERO', 0],
  ];
  for (const [s, o, code, off] of cases) expectSyrupError(() => decode(ascii(s), o), code, off, s);
  // invalid UTF-8 inside a key that would also be unsorted: the key's own error comes first
  expectSyrupError(() => decode(concat(ascii('{2"zz1+1"'), hex('ff'), ascii('1+}'))), 'INVALID_UTF8', 7);
  // NaN check is on the 8 bytes before anything after them
  expectSyrupError(() => decode(concat(ascii('['), hex('447ff8000000000001'), ascii('x'))), 'NON_CANONICAL_NAN', 1);
});

test('SYRUP-ERR-3: offsets are relative to the view for decode', () => {
  const backing = concat(ascii('xxxx'), ascii('[1+y]'), ascii('zz'));
  const view = backing.subarray(4, 9);
  expectSyrupError(() => decode(view), 'UNEXPECTED_BYTE', 3);
  const view2 = backing.subarray(4, 7);
  expectSyrupError(() => decode(view2), 'TRUNCATED', 3);
  assert.equal(toHex(encode(decode(backing.subarray(5, 7)))), toHex(ascii('1+')));
  const r = catchError(() => decodePrefix(backing.subarray(4)));
  assert.ok(r instanceof SyrupError);
  assert.equal(r.offset, 3);
});
