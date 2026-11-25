// Decoding requirements SYRUP-TYPE-1..5 and SYRUP-DEC-1..17.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { decode, decodePrefix, createStreamDecoder, encode, symbol, struct, record } from '../index.ts';
import type { SyrupValue } from '../index.ts';
import { hex, toHex, ascii, concat, f64, f64bits, Prng, expectSyrupError, assertDecodedShape, refEncode } from './helpers.ts';

const dA = (s: string): SyrupValue => decode(ascii(s));
const errA = (s: string, code: Parameters<typeof expectSyrupError>[1], offset: number, opts?: Parameters<typeof decode>[1]): void => {
  expectSyrupError(() => decode(ascii(s), opts), code, offset, s.length < 60 ? s : undefined);
};

// ---------------------------------------------------------------------------
// TYPE

test('SYRUP-TYPE-1: each Syrup type has exactly one JS representation', () => {
  const v = dA('[t f0+1-D\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u00001"a1\'a1:a[]{}<t>]'.replace(/ /g, ''));
  assert.ok(Array.isArray(v));
  const [b1, b2, i0, i1, fl, st, sy, by, li, sc, rc] = v;
  assert.equal(typeof b1, 'boolean');
  assert.equal(typeof b2, 'boolean');
  assert.equal(typeof i0, 'bigint');
  assert.equal(i0, 0n);
  assert.equal(typeof i1, 'bigint');
  assert.equal(typeof fl, 'number');
  assert.equal(typeof st, 'string');
  assert.deepStrictEqual(sy, { kind: 'symbol', name: 'a' });
  assert.ok(by instanceof Uint8Array);
  assert.ok(Array.isArray(li));
  assert.deepStrictEqual(sc, { kind: 'struct', entries: [] });
  assert.deepStrictEqual(rc, { kind: 'record', label: true, fields: [] });
  // small integers are still bigint; integral floats are still number
  assert.equal(typeof dA('5+'), 'bigint');
  assert.equal(typeof decode(hex('443ff0000000000000')), 'number');
});

test('SYRUP-TYPE-2: own enumerable properties and prototypes of decoded objects', () => {
  const bytes = ascii('[1\'s{1"a<1\'r1+[]>}<{}[t]>2:ab]');
  const v = decode(bytes);
  assertDecodedShape(v, bytes);
  assert.ok(Array.isArray(v));
  const sym = v[0];
  if (typeof sym !== 'object' || sym === null) assert.fail('symbol expected');
  assert.deepEqual(Object.keys(sym).sort(), ['kind', 'name']);
  assert.deepEqual(Reflect.ownKeys(sym).filter((k) => typeof k === 'string').sort(), ['kind', 'name']);
  assert.equal(Object.getPrototypeOf(v[3]), Uint8Array.prototype);
  assert.ok(!Buffer.isBuffer(v[3]));
});

test('SYRUP-TYPE-3: decoded containers are frozen; byte arrays are not', () => {
  const bytes = ascii('<1\'x[1+{1"k[2:ab]}]{}>');
  for (const v of [decode(bytes), (() => { const r = decodePrefix(bytes); return r.status === 'ok' ? r.value : null; })(), createStreamDecoder().push(bytes)[0]]) {
    if (v === null || v === undefined) assert.fail('no value');
    assertDecodedShape(v, bytes);
    assert.ok(Object.isFrozen(v));
  }
  const b = decode(ascii('3:abc'));
  assert.ok(b instanceof Uint8Array);
  assert.equal(Object.isFrozen(b), false);
  b[0] = 0x7a; // writable
  assert.equal(b[0], 0x7a);
});

test('SYRUP-TYPE-4: decoded byte arrays own their memory, independent of the input', () => {
  const input = concat(ascii('[3:abc'), ascii('0:'), ascii('2:xy]'));
  const v = decode(input);
  assertDecodedShape(v, input);
  assert.ok(Array.isArray(v));
  input.fill(0x30);
  assert.deepStrictEqual(v, [hex('616263'), hex(''), hex('7879')]);
  // from an offset view of a larger buffer
  const big = concat(ascii('zz'), ascii('4:abcd'), ascii('zz'));
  const w = decode(big.subarray(2, 8));
  if (!(w instanceof Uint8Array)) assert.fail('bytes expected');
  assert.equal(w.byteOffset, 0);
  assert.equal(w.byteLength, w.buffer.byteLength);
  assert.equal(w.buffer.byteLength, 4);
  big.fill(0);
  assert.equal(toHex(w), '61626364');
  // decodePrefix and stream too
  const p = ascii('3:abcTRAILING');
  const r = decodePrefix(p);
  if (r.status !== 'ok' || !(r.value instanceof Uint8Array)) assert.fail('ok bytes expected');
  assert.equal(r.value.buffer.byteLength, 3);
  p.fill(0);
  assert.equal(toHex(r.value), '616263');
});

test('SYRUP-TYPE-5: struct entries in input (canonical) order', () => {
  const v = dA('{10+0+2+0+}');
  assert.deepStrictEqual(v, struct([[10n, 0n], [2n, 0n]]));
  const w = dA('{1"b0+1\'a0+2"aa0+}');
  assert.deepStrictEqual(w, struct([['b', 0n], [symbol('a'), 0n], ['aa', 0n]]));
});

// ---------------------------------------------------------------------------
// DEC-1 / DEC-2

test('SYRUP-DEC-1: LIMIT_SIZE is checked before availability, before reading byte s+M', () => {
  errA('[', 'LIMIT_SIZE', 1, { maxValueBytes: 1 });
  errA('[', 'TRUNCATED', 1, { maxValueBytes: 2 });
  errA('[x', 'LIMIT_SIZE', 1, { maxValueBytes: 1 }); // the faulty byte is never read
  expectSyrupError(() => decodePrefix(ascii('[['), { maxValueBytes: 2 }), 'LIMIT_SIZE', 2);
  assert.deepStrictEqual(decodePrefix(ascii('[['), { maxValueBytes: 3 }), { status: 'incomplete' });
  assert.deepStrictEqual(decode(ascii('[]'), { maxValueBytes: 2 }), []);
  // LIMIT_SIZE before LIMIT_DIGITS at the same index
  errA('1111111+', 'LIMIT_DIGITS', 3, { maxValueBytes: 5, maxIntegerDigits: 3 });
  errA('1111111+', 'LIMIT_SIZE', 3, { maxValueBytes: 3, maxIntegerDigits: 3 });
  // TRUNCATED offset is the buffer length
  errA('[1+[', 'TRUNCATED', 4);
  errA('{', 'TRUNCATED', 1);
  errA('<1+', 'TRUNCATED', 3);
  errA('12', 'TRUNCATED', 2);
});

test('SYRUP-DEC-2: payload end is size-checked before availability', () => {
  errA('5"he', 'LIMIT_SIZE', 6, { maxValueBytes: 6 });
  errA('5"he', 'TRUNCATED', 4, { maxValueBytes: 7 });
  assert.equal(decode(ascii('5"hello'), { maxValueBytes: 7 }), 'hello');
  errA('5:he', 'LIMIT_SIZE', 6, { maxValueBytes: 6 });
  errA("5'he", 'LIMIT_SIZE', 6, { maxValueBytes: 6 });
  // nested, relative to s = 0
  errA('[3"abc]', 'LIMIT_SIZE', 5, { maxValueBytes: 5 });
  errA('[3"abc]', 'LIMIT_SIZE', 6, { maxValueBytes: 6 }); // payload fits; then ']' at index 6
  assert.deepStrictEqual(decode(ascii('[3"abc]'), { maxValueBytes: 7 }), ['abc']);
  // float
  expectSyrupError(() => decode(hex('44'), { maxValueBytes: 8 }), 'LIMIT_SIZE', 8);
  expectSyrupError(() => decode(hex('44'), { maxValueBytes: 9 }), 'TRUNCATED', 1);
  expectSyrupError(() => decode(hex('5b44'), { maxValueBytes: 9 }), 'LIMIT_SIZE', 9);
  expectSyrupError(() => decode(hex('5b4400000000000000005d'), { maxValueBytes: 10 }), 'LIMIT_SIZE', 10);
  assert.deepStrictEqual(decode(hex('5b4400000000000000005d'), { maxValueBytes: 11 }), [0]);
  // L compared exactly, however many digits
  errA('9'.repeat(40) + ':', 'LIMIT_SIZE', 16777216);
  errA('9'.repeat(40) + '"', 'LIMIT_SIZE', 16777216);
  expectSyrupError(() => decodePrefix(ascii('9'.repeat(40) + "'")), 'LIMIT_SIZE', 16777216);
  // boundary at the default M: "16777207:" is 9 bytes, e = 9 + 16777207 = M
  errA('16777207:', 'TRUNCATED', 9);
  errA('16777208:', 'LIMIT_SIZE', 16777216);
  // e - s compared to M exactly with a huge M
  assert.deepStrictEqual(decodePrefix(ascii('99999999999999:'), { maxValueBytes: Number.MAX_SAFE_INTEGER }), { status: 'incomplete' });
  expectSyrupError(() => decodePrefix(ascii('9007199254740991:'), { maxValueBytes: Number.MAX_SAFE_INTEGER }), 'LIMIT_SIZE', Number.MAX_SAFE_INTEGER);
  expectSyrupError(() => decodePrefix(ascii('99999999999999999999:'), { maxValueBytes: Number.MAX_SAFE_INTEGER }), 'LIMIT_SIZE', Number.MAX_SAFE_INTEGER);
});

// ---------------------------------------------------------------------------
// DEC-3 value start

test('SYRUP-DEC-3: the first byte selects the type; every other byte is UNEXPECTED_BYTE', () => {
  for (let b = 0; b < 256; b++) {
    const one = Uint8Array.of(b);
    const c = String.fromCharCode(b);
    if (b >= 0x30 && b <= 0x39) assert.deepStrictEqual(decodePrefix(one), { status: 'incomplete' }, c);
    else if (c === 't') assert.deepStrictEqual(decodePrefix(one), { status: 'ok', value: true, consumed: 1 });
    else if (c === 'f') assert.deepStrictEqual(decodePrefix(one), { status: 'ok', value: false, consumed: 1 });
    else if (c === 'D' || c === '[' || c === '{' || c === '<') assert.deepStrictEqual(decodePrefix(one), { status: 'incomplete' }, c);
    else if (c === 'F' || c === '#') expectSyrupError(() => decodePrefix(one), 'UNSUPPORTED_TYPE', 0, c);
    else {
      expectSyrupError(() => decodePrefix(one), 'UNEXPECTED_BYTE', 0, `byte ${b}`);
      expectSyrupError(() => decode(one), 'UNEXPECTED_BYTE', 0, `byte ${b}`);
      if (c !== ']') expectSyrupError(() => decode(Uint8Array.of(0x5b, b, 0x5d)), 'UNEXPECTED_BYTE', 1, `nested byte ${b}`);
    }
  }
  for (const c of [' ', '\t', '\r', '\n', ']', '}', '>', '$', '+', '-', ':', '"', "'", '(', 'l', 'd', 'e', 'T', 'i', 'n']) {
    errA(c, 'UNEXPECTED_BYTE', 0);
  }
});

// ---------------------------------------------------------------------------
// DEC-4..7 digit runs

test('SYRUP-DEC-4: LEADING_ZERO on the second digit after a 0', () => {
  expectSyrupError(() => decodePrefix(ascii('00')), 'LEADING_ZERO', 0);
  expectSyrupError(() => decodePrefix(ascii('01')), 'LEADING_ZERO', 0);
  errA('[01+]', 'LEADING_ZERO', 1);
  errA('{1"a007+}', 'LEADING_ZERO', 4);
  errA('05"hello', 'LEADING_ZERO', 0);
  errA("01'a", 'LEADING_ZERO', 0);
  assert.equal(dA('0+'), 0n);
  assert.equal(dA('100+'), 100n);
  assert.deepStrictEqual(dA('0:'), hex(''));
  assert.equal(dA('0"'), '');
  assert.deepStrictEqual(dA("0'"), symbol(''));
});

test('SYRUP-DEC-4: LIMIT_DIGITS at the first digit beyond K', () => {
  const K = 5;
  assert.equal(decode(ascii('12345+'), { maxIntegerDigits: K }), 12345n);
  errA('123456+', 'LIMIT_DIGITS', 5, { maxIntegerDigits: K });
  errA('[123456+]', 'LIMIT_DIGITS', 6, { maxIntegerDigits: K });
  assert.deepStrictEqual(decodePrefix(ascii('12345'), { maxIntegerDigits: K }), { status: 'incomplete' });
  expectSyrupError(() => decodePrefix(ascii('123456'), { maxIntegerDigits: K }), 'LIMIT_DIGITS', 5);
  assert.equal(decode(ascii('7+'), { maxIntegerDigits: 1 }), 7n);
  errA('10+', 'LIMIT_DIGITS', 1, { maxIntegerDigits: 1 });
  // default K = 1024: the run is bounded before its terminator
  assert.deepStrictEqual(decodePrefix(ascii('1'.repeat(1024))), { status: 'incomplete' });
  expectSyrupError(() => decodePrefix(ascii('1'.repeat(1025))), 'LIMIT_DIGITS', 1024);
  errA('[' + '9'.repeat(2000), 'LIMIT_DIGITS', 1025);
});

test('SYRUP-DEC-4: a run ended by a byte other than + - : " \' is UNEXPECTED_BYTE', () => {
  for (const c of ['t', 'f', 'D', '[', ']', '{', '}', '<', '>', ' ', 'F', '#', '$', 'x', '\n', 'e']) {
    errA(`12${c}`, 'UNEXPECTED_BYTE', 2);
    errA(`[0${c}`, 'UNEXPECTED_BYTE', 2);
  }
  expectSyrupError(() => decode(Uint8Array.of(0x31, 0x00)), 'UNEXPECTED_BYTE', 1);
  expectSyrupError(() => decode(Uint8Array.of(0x31, 0xff)), 'UNEXPECTED_BYTE', 1);
});

test('SYRUP-DEC-5: integers with + and -, NEGATIVE_ZERO for 0-', () => {
  assert.equal(dA('0+'), 0n);
  assert.equal(dA('9-'), -9n);
  assert.equal(dA('10-'), -10n);
  const big = '123456789012345678901234567890123456789';
  assert.equal(dA(`${big}-`), -BigInt(big));
  assert.equal(dA(`${big}+`), BigInt(big));
  errA('0-', 'NEGATIVE_ZERO', 0);
  errA('[1+0-]', 'NEGATIVE_ZERO', 3);
  errA('<0->', 'NEGATIVE_ZERO', 1);
  expectSyrupError(() => decodePrefix(ascii('0-')), 'NEGATIVE_ZERO', 0);
});

test('SYRUP-DEC-6: byte arrays', () => {
  assert.deepStrictEqual(dA('0:'), new Uint8Array(0));
  assert.deepStrictEqual(dA('3:a:b'), ascii('a:b'));
  const payload = new Prng(6).bytes(300);
  assert.deepStrictEqual(decode(concat(ascii('300:'), payload)), payload);
  errA('3:ab', 'TRUNCATED', 4);
  errA('[0:3:ab', 'TRUNCATED', 7);
  assert.deepStrictEqual(dA('[0:0:]'), [hex(''), hex('')]);
});

test('SYRUP-DEC-7: strings and symbols must be well-formed UTF-8; payload must be complete first', () => {
  // payload incomplete: TRUNCATED / incomplete, never INVALID_UTF8
  expectSyrupError(() => decode(hex('3322ff')), 'TRUNCATED', 3);
  assert.deepStrictEqual(decodePrefix(hex('3322ff')), { status: 'incomplete' });
  assert.deepStrictEqual(decodePrefix(hex('3227c0')), { status: 'incomplete' });
  // invalid sequences report the token start r
  const bad = ['80', 'bf', 'c0af', 'c1bf', 'e080af', 'eda080', 'edbfbf', 'f08f8080', 'f4908080', 'f5808080', 'ff', 'fe', 'c3', 'e282', 'f09f98', 'c328', '61c3'];
  for (const h of bad) {
    const n = h.length / 2;
    expectSyrupError(() => decode(concat(ascii(`${n}"`), hex(h))), 'INVALID_UTF8', 0, `string ${h}`);
    expectSyrupError(() => decode(concat(ascii(`${n}'`), hex(h))), 'INVALID_UTF8', 0, `symbol ${h}`);
    expectSyrupError(() => decode(concat(ascii(`[t${n}"`), hex(h), ascii(']'))), 'INVALID_UTF8', 2, `nested ${h}`);
    expectSyrupError(() => decode(concat(ascii(`{1"a0+${n}'`), hex(h), ascii('0+}'))), 'INVALID_UTF8', 6, `key ${h}`);
  }
  // accepted
  assert.equal(decode(hex('3322efbbbf')), '﻿');
  assert.equal(decode(hex('3622efbbbfefbbbf')), '﻿﻿');
  assert.equal(decode(hex('3322efbfbf')), '￿');
  assert.equal(decode(hex('3422f48fbfbf')), '\u{10FFFF}');
  assert.equal(decode(hex('3322ed9fbf')), '퟿');
  assert.equal(decode(hex('3322ee8080')), '');
  assert.equal(decode(hex('32220000')), '\u0000\u0000');
  assert.deepStrictEqual(decode(hex('3327efbbbf')), symbol('﻿'));
  assert.deepStrictEqual(decode(hex('312700')), symbol('\u0000'));
  // random valid strings round trip
  const r = new Prng(7);
  for (let i = 0; i < 300; i++) {
    let s = '';
    for (let j = r.int(20); j > 0; j--) {
      let cp = r.int(0x110000);
      if (cp >= 0xd800 && cp <= 0xdfff) cp -= 0x800;
      s += String.fromCodePoint(cp);
    }
    const u = new TextEncoder().encode(s);
    assert.equal(decode(concat(ascii(`${u.length}"`), u)), s);
    assert.deepStrictEqual(decode(concat(ascii(`${u.length}'`), u)), { kind: 'symbol', name: s });
  }
});

// ---------------------------------------------------------------------------
// DEC-8 float

test('SYRUP-DEC-8: float64 bit patterns; only the canonical NaN', () => {
  assert.ok(Number.isNaN(decode(hex('447ff8000000000000'))));
  assert.ok(Object.is(decode(hex('448000000000000000')), -0));
  assert.equal(decode(hex('44fff0000000000000')), -Infinity);
  assert.equal(decode(hex('448000000000000001')), -5e-324);
  assert.equal(decode(hex('44000fffffffffffff')), f64('000fffffffffffff'));
  for (const h of ['7ff8000000000001', 'fff8000000000000', '7ff0000000000001', 'fff0000000000001', '7fffffffffffffff', 'ffffffffffffffff', '7ff4000000000000', '7ff8000000000100', '7ff8000800000000', '7ff8000080000000', '7ff8000000800000', 'fff8000000000001']) {
    expectSyrupError(() => decode(hex(`44${h}`)), 'NON_CANONICAL_NAN', 0, h);
    expectSyrupError(() => decode(hex(`5b747444${h}5d`)), 'NON_CANONICAL_NAN', 3, h);
  }
  const r = new Prng(8);
  for (let i = 0; i < 2000; i++) {
    const b = r.bytes(8);
    if (i % 4 === 0) {
      b[0] = (b[0] ?? 0) | 0x7f;
      b[1] = (b[1] ?? 0) | 0xf0;
    }
    const x = new DataView(b.buffer).getFloat64(0);
    const bytes = concat(hex('44'), b);
    if (Number.isNaN(x)) {
      if (toHex(b) === '7ff8000000000000') assert.ok(Number.isNaN(decode(bytes)));
      else expectSyrupError(() => decode(bytes), 'NON_CANONICAL_NAN', 0, toHex(b));
    } else {
      const got = decode(bytes);
      if (typeof got !== 'number') assert.fail('number expected');
      assert.equal(f64bits(got), toHex(b));
    }
  }
});

// ---------------------------------------------------------------------------
// DEC-9, DEC-10

test('SYRUP-DEC-9: no whitespace is skipped anywhere', () => {
  for (const ws of [' ', '\t', '\r', '\n']) {
    errA(`${ws}t`, 'UNEXPECTED_BYTE', 0);
    errA(`t${ws}`, 'TRAILING_BYTES', 1);
    errA(`[${ws}]`, 'UNEXPECTED_BYTE', 1);
    errA(`[t${ws}]`, 'UNEXPECTED_BYTE', 2);
    errA(`{${ws}1"a1+}`, 'UNEXPECTED_BYTE', 1);
    errA(`{1"a${ws}1+}`, 'UNEXPECTED_BYTE', 4);
    errA(`{1"a1+${ws}}`, 'UNEXPECTED_BYTE', 6);
    errA(`<${ws}1'a>`, 'UNEXPECTED_BYTE', 1);
    errA(`<1'a${ws}1+>`, 'UNEXPECTED_BYTE', 4);
    errA(`<1'a${ws}>`, 'UNEXPECTED_BYTE', 4);
    errA(`1${ws}+`, 'UNEXPECTED_BYTE', 1);
    errA(`1${ws}:a`, 'UNEXPECTED_BYTE', 1);
    errA(`D${ws}`, 'TRUNCATED', 2);
  }
  // inside a payload, whitespace is content
  assert.equal(dA('3" a '), ' a ');
  assert.deepStrictEqual(dA('1: '), hex('20'));
  // decodePrefix stops before trailing whitespace
  assert.deepStrictEqual(decodePrefix(ascii('t ')), { status: 'ok', value: true, consumed: 1 });
});

test('SYRUP-DEC-10: F and # are UNSUPPORTED_TYPE wherever a value may begin', () => {
  for (const c of ['F', '#']) {
    errA(`${c}`, 'UNSUPPORTED_TYPE', 0);
    errA(`[t${c}`, 'UNSUPPORTED_TYPE', 2);
    errA(`{${c}`, 'UNSUPPORTED_TYPE', 1);
    errA(`{1"a${c}`, 'UNSUPPORTED_TYPE', 4);
    errA(`<${c}`, 'UNSUPPORTED_TYPE', 1);
    errA(`<t${c}`, 'UNSUPPORTED_TYPE', 2);
    errA(`[[[${c}]]]`, 'UNSUPPORTED_TYPE', 3);
    expectSyrupError(() => decodePrefix(ascii(`[${c}`)), 'UNSUPPORTED_TYPE', 1);
    // not at a value start: a digit run terminator position
    errA(`1${c}`, 'UNEXPECTED_BYTE', 1);
  }
  expectSyrupError(() => decode(hex('463f800000')), 'UNSUPPORTED_TYPE', 0);
  expectSyrupError(() => decode(hex('3c3127732324')), 'UNSUPPORTED_TYPE', 4);
});

// ---------------------------------------------------------------------------
// DEC-11 depth

test('SYRUP-DEC-11: maxDepth bounds simultaneously open containers', () => {
  for (const d of [0, 1, 2, 5, 17]) {
    const ok = '['.repeat(d) + ']'.repeat(d);
    if (d > 0) assert.deepStrictEqual(decode(ascii(ok), { maxDepth: d }), JSON.parse(ok));
    errA('['.repeat(d + 1) + ']'.repeat(d + 1), 'LIMIT_DEPTH', d, { maxDepth: d });
    expectSyrupError(() => decodePrefix(ascii('['.repeat(d + 1)), { maxDepth: d }), 'LIMIT_DEPTH', d);
  }
  // siblings are not simultaneously open
  assert.deepStrictEqual(decode(ascii('[[][][]]'), { maxDepth: 2 }), [[], [], []]);
  // structs and records count, including keys, labels, values and fields
  errA('{}', 'LIMIT_DEPTH', 0, { maxDepth: 0 });
  errA('<t>', 'LIMIT_DEPTH', 0, { maxDepth: 0 });
  errA('{[]0+}', 'LIMIT_DEPTH', 1, { maxDepth: 1 });
  errA('{1"a[]}', 'LIMIT_DEPTH', 4, { maxDepth: 1 });
  errA('<[]>', 'LIMIT_DEPTH', 1, { maxDepth: 1 });
  errA('<t<t>>', 'LIMIT_DEPTH', 2, { maxDepth: 1 });
  assert.deepStrictEqual(decode(ascii('<t<t>>'), { maxDepth: 2 }), record(true, [record(true)]));
  errA('[{<t>0+}]', 'LIMIT_DEPTH', 2, { maxDepth: 2 });
  errA('[{0+<t>}]', 'LIMIT_DEPTH', 4, { maxDepth: 2 });
  // D = 0 still accepts scalars
  for (const s of ['t', 'f', '1+', '1-', '3:abc', '1"x', "1'y"]) assert.doesNotThrow(() => decode(ascii(s), { maxDepth: 0 }), s);
  assert.equal(decode(hex('443ff0000000000000'), { maxDepth: 0 }), 1);
  // LIMIT_DEPTH at the opener, before anything inside it is read
  errA('[[x', 'LIMIT_DEPTH', 1, { maxDepth: 1 });
});

// ---------------------------------------------------------------------------
// DEC-12..14 containers

test('SYRUP-DEC-12: list closers and element starts', () => {
  assert.deepStrictEqual(dA('[]'), []);
  assert.deepStrictEqual(dA('[t[f]1+]'), [true, [false], 1n]);
  errA('[}', 'UNEXPECTED_BYTE', 1);
  errA('[>', 'UNEXPECTED_BYTE', 1);
  errA('[t}', 'UNEXPECTED_BYTE', 2);
  errA('[1+', 'TRUNCATED', 3);
});

test('SYRUP-DEC-13: records need a label; > closes after the label', () => {
  errA('<>', 'RECORD_MISSING_LABEL', 1);
  errA('[<>]', 'RECORD_MISSING_LABEL', 2);
  errA('<<>>', 'RECORD_MISSING_LABEL', 2);
  errA('{1"a<>}', 'RECORD_MISSING_LABEL', 5);
  assert.deepStrictEqual(dA('<t>'), record(true));
  assert.deepStrictEqual(dA('<[]>'), record([]));
  assert.deepStrictEqual(dA('<{}{}>'), record(struct([]), [struct([])]));
  assert.deepStrictEqual(dA('<1+2+3+>'), record(1n, [2n, 3n]));
  errA('<]', 'UNEXPECTED_BYTE', 1);
  errA('<}', 'UNEXPECTED_BYTE', 1);
  errA("<1'a]", 'UNEXPECTED_BYTE', 4);
  errA("<1'a}", 'UNEXPECTED_BYTE', 4);
  errA('<', 'TRUNCATED', 1);
  errA('<t', 'TRUNCATED', 2);
});

test('SYRUP-DEC-14: struct keys strictly ascending by raw encoded bytes', () => {
  assert.deepStrictEqual(dA('{}'), struct([]));
  assert.deepStrictEqual(dA('{1"a1+1"b2+1"c3+}'), struct([['a', 1n], ['b', 2n], ['c', 3n]]));
  errA('{1"a1+1"c2+1"b3+}', 'UNSORTED_KEYS', 11);
  errA('{2+0+10+0+}', 'UNSORTED_KEYS', 5);
  errA("{1'a0+1\"a0+}", 'UNSORTED_KEYS', 6); // " < '
  errA('{[]0+<1\'a>1+}', 'UNSORTED_KEYS', 5);
  errA('{1"a1+1"a}', 'DUPLICATE_KEY', 6); // comparison before the value position
  errA('{1"b1+1"a}', 'UNSORTED_KEYS', 6);
  errA('{1"b1+1"a', 'UNSORTED_KEYS', 6);
  expectSyrupError(() => decodePrefix(ascii('{1"a1+1"a')), 'DUPLICATE_KEY', 6);
  errA('{[]0+[]1+}', 'DUPLICATE_KEY', 5);
  errA('{<t>0+<t>1+}', 'DUPLICATE_KEY', 6);
  // only the previous key of the same struct is compared
  assert.deepStrictEqual(dA('{1"b{1"a0+}1"c{1"a0+}}'), struct([['b', struct([['a', 0n]])], ['c', struct([['a', 0n]])]]));
  assert.deepStrictEqual(dA('[{1"b0+}{1"a0+}]'), [struct([['b', 0n]]), struct([['a', 0n]])]);
  // value position
  errA('{1"a}', 'STRUCT_MISSING_VALUE', 4);
  errA('{1"a1+1"b}', 'STRUCT_MISSING_VALUE', 9);
  errA('{1"a]', 'UNEXPECTED_BYTE', 4);
  errA('{1"a>', 'UNEXPECTED_BYTE', 4);
  errA('{]', 'UNEXPECTED_BYTE', 1);
  errA('{1"a1+]', 'UNEXPECTED_BYTE', 6);
  errA('{1"a', 'TRUNCATED', 4);
  // key errors are found before the comparison (they happen inside the key)
  errA('{1"b1+0-0+}', 'NEGATIVE_ZERO', 6);
});

// ---------------------------------------------------------------------------
// DEC-15..17

test('SYRUP-DEC-16: decode requires exactly one value', () => {
  errA('', 'TRUNCATED', 0);
  errA('tt', 'TRAILING_BYTES', 1);
  errA('[]]', 'TRAILING_BYTES', 2);
  errA('1+1+', 'TRAILING_BYTES', 2);
  errA('3:abcd', 'TRAILING_BYTES', 5);
  expectSyrupError(() => decode(concat(hex('440000000000000000'), hex('00'))), 'TRAILING_BYTES', 9);
  // errors inside the value come first
  errA('[01+]x', 'LEADING_ZERO', 1);
  errA('[x]]', 'UNEXPECTED_BYTE', 1);
  // the trailing bytes are not inspected
  errA('t\u0000', 'TRAILING_BYTES', 1);
  errA('t[', 'TRAILING_BYTES', 1);
  errA('t0-', 'TRAILING_BYTES', 1);
  assert.equal(decode(ascii('t')), true);
});

test('SYRUP-DEC-17: encode(decode(b)) is byte-identical for accepted inputs (random canonical and mutated inputs)', () => {
  const r = new Prng(17);
  let accepted = 0;
  for (let i = 0; i < 1500; i++) {
    const b = refEncode(normalizeForWire(r));
    assert.equal(toHex(encode(decode(b))), toHex(b));
    // random single-byte mutation: whenever decode accepts, re-encoding is identical
    const m = Uint8Array.from(b);
    const at = r.int(m.length);
    m[at] = r.int(3) === 0 ? r.int(256) : (m[at] ?? 0) ^ (1 << r.int(8));
    let v: SyrupValue | undefined;
    try {
      v = decode(m);
    } catch {
      v = undefined;
    }
    if (v !== undefined) {
      accepted++;
      assert.equal(toHex(encode(v)), toHex(m), `mutated input ${toHex(m)}`);
    }
  }
  assert.ok(accepted > 0);
});

function normalizeForWire(r: Prng): SyrupValue {
  // any valid value; refEncode produces its canonical bytes
  return randomWire(r, 4);
}

function randomWire(r: Prng, depth: number): SyrupValue {
  const k = r.int(depth > 0 ? 9 : 6);
  if (k === 0) return r.bool();
  if (k === 1) return BigInt(r.int(2001) - 1000) * (r.bool() ? 1n : 10n ** 30n);
  if (k === 2) return r.pick([0, -0, NaN, Infinity, 1.25, -7e300, 5e-324]);
  if (k === 3) return r.pick(['', 'a', 'é', '\u{1F600}', '﻿', 'longer text']);
  if (k === 4) return symbol(r.pick(['', 'a', 'op:deliver', 'é']));
  if (k === 5) return r.bytes(r.int(5));
  if (k === 6) return Array.from({ length: r.int(4) }, () => randomWire(r, depth - 1));
  if (k === 7) {
    const seen = new Set<string>();
    const es: (readonly [SyrupValue, SyrupValue])[] = [];
    for (let i = r.int(5); i > 0; i--) {
      const key = randomWire(r, depth - 1);
      const h = toHex(refEncode(key));
      if (seen.has(h)) continue;
      seen.add(h);
      es.push([key, randomWire(r, depth - 1)]);
    }
    return struct(es);
  }
  return record(randomWire(r, depth - 1), Array.from({ length: r.int(3) }, () => randomWire(r, depth - 1)));
}
