// Decoding requirements beyond tables M and P: value representation, every
// byte at a value start, float bit patterns, UTF-8, struct order, views and
// aliasing, and mutation fuzz in which all three decoders must agree with each
// other and with the reference model.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decode, decodePrefix, encode, SyrupError } from '../index.ts';
import type { DecodeOptions, SyrupValue } from '../index.ts';
import { assertIncomplete, assertDecodedShape, assertPlainOwned, describe, expectSyrupError, hexOf, NOTHING, Rng, randomChunking, randomValue, splitBy, thrownBy } from './helpers.ts';
import { ascii, concat, hex, isListV, isRecordV, isStructV } from './notation.ts';
import { checkChunking, planByDecodePrefix, runPushes } from './oracle.ts';
import { refBytes, refCompare, refDecode, refDecodePrefix, refStreamPlan } from './ref.ts';

test('SYRUP-TYPE-1: integers always decode to bigint and floats always to number', () => {
  for (const [h, v] of [['302b', 0n], ['312b', 1n], ['312d', -1n], ['440000000000000000', 0], ['443ff0000000000000', 1], ['444000000000000000', 2]] as const) {
    const got = decode(hex(h));
    assert.equal(typeof got, typeof v, h);
    assert.ok(Object.is(got, v), h);
  }
  const rng = new Rng(20);
  for (let k = 0; k < 500; k++) {
    const v = randomValue(rng, { maxDepth: 3, maxWidth: 3 });
    const got = decode(refBytes(v));
    const walk = (a: SyrupValue, b: SyrupValue): void => {
      if (typeof b === 'bigint') assert.equal(typeof a, 'bigint');
      else if (typeof b === 'number') assert.equal(typeof a, 'number');
      else if (typeof b === 'symbol') assert.equal(a, Symbol.for(Symbol.keyFor(b) ?? ''));
      else if (b instanceof Uint8Array) assert.ok(a instanceof Uint8Array);
      else if (Array.isArray(b)) assert.ok(Array.isArray(a));
    };
    walk(got, v);
  }
});

test('SYRUP-TYPE-2, SYRUP-TYPE-3, SYRUP-TYPE-5: random decoded values have frozen, hole-free containers with exact keys, entries in wire order', () => {
  const rng = new Rng(21);
  for (let k = 0; k < 800; k++) {
    const b = refBytes(randomValue(rng, { maxDepth: 4, maxWidth: 4 }));
    const v = decode(b);
    assertDecodedShape(v, [b]);
    // struct entries in ascending order of encoded keys
    const stack: SyrupValue[] = [v];
    while (stack.length > 0) {
      const x = stack.pop();
      if (x === undefined) continue;
      if (isListV(x)) stack.push(...x);
      else if (isRecordV(x)) stack.push(x.label, ...x.fields);
      else if (isStructV(x)) {
        const keys = x.entries.map((e) => refBytes(e[0]));
        for (let i = 1; i < keys.length; i++) assert.equal(refCompare(keys[i - 1] ?? hex(''), keys[i] ?? hex('')), -1);
        for (const e of x.entries) stack.push(e[0], e[1]);
      }
    }
  }
});

test('SYRUP-TYPE-4, SYRUP-TYPE-2: decoding from Buffers (pooled, offset) and views: byte arrays are plain, owned, unaliased, and survive input mutation', () => {
  const rng = new Rng(22);
  for (let k = 0; k < 400; k++) {
    const v = randomValue(rng, { maxDepth: 3, maxWidth: 3 });
    const b = refBytes(v);
    const padded = (): Uint8Array => {
      const pad = new Uint8Array(b.length + 8);
      pad.set(b, 3);
      return pad;
    };
    const makers: Array<() => Uint8Array> = [() => Buffer.from(b), () => padded().subarray(3, 3 + b.length), () => Buffer.from(padded().buffer, 3, b.length), () => b.slice()];
    for (const make of makers) {
      const input = make();
      const pad = input;
      const want = hexOf(b);
      const d1 = decode(input);
      const p = decodePrefix(input);
      assert.equal(p.status, 'ok');
      const d2 = p.status === 'ok' ? p.value : undefined;
      const recs = runPushes([input], undefined);
      const d3 = recs[0]?.delivered[0];
      for (const d of [d1, d2, d3]) {
        assert.ok(d !== undefined);
        assertDecodedShape(d, [input, pad, b]);
      }
      input.fill(0x7a);
      for (const d of [d1, d2, d3]) {
        assert.ok(d !== undefined);
        assert.equal(hexOf(encode(d)), want, 'decoded value changed after input mutation');
      }
    }
  }
});

test('SYRUP-DEC-3, SYRUP-DEC-10, SYRUP-DEC-12: every byte at a value start, at top level and inside a list', () => {
  for (let b = 0; b < 256; b++) {
    const c = String.fromCharCode(b);
    for (const [prefix, off] of [['', 0], ['[', 1], ['[t', 2], ['<t', 2], ['{0+', 3]] as const) {
      const input = concat(ascii(prefix), Uint8Array.of(b));
      const want = refDecodePrefix(input);
      let got: unknown;
      const t = thrownBy(() => {
        got = decodePrefix(input);
      });
      if (b >= 0x30 && b <= 0x39) assert.equal(t, NOTHING, `digit ${c}`);
      if (c === 't' || c === 'f') assert.ok(t === NOTHING && typeof got === 'object', c);
      if (c === 'F' || c === '#') assert.ok(t instanceof SyrupError && t.code === 'UNSUPPORTED_TYPE' && t.offset === off, `${prefix}${c}: ${describe(t)}`);
      if (want.status === 'error') {
        assert.ok(t instanceof SyrupError && t.code === want.code && t.offset === want.offset, `${prefix}+0x${b.toString(16)}: want ${want.code}@${want.offset}, got ${describe(t)}`);
        if (!(c === 'F' || c === '#' || (prefix === '[' && c === ']') || (prefix === '{0+' && c === '}') || (prefix === '[t' && c === ']') || (prefix === '<t' && c === '>'))) {
          assert.equal(t.code, 'UNEXPECTED_BYTE');
        }
      } else assert.equal(t, NOTHING, `${prefix}+0x${b.toString(16)}: ${describe(t)}`);
    }
  }
  // the bytes the node lists explicitly
  for (const c of [' ', '\t', '\r', '\n', ']', '}', '>', '$', '+', '-', ':', '"', "'", '(', 'l', 'd', 'e']) {
    expectSyrupError(() => decode(ascii(c)), 'UNEXPECTED_BYTE', 0, JSON.stringify(c));
    if (c === ']') assert.deepStrictEqual(decode(ascii('[]')), []);
    else expectSyrupError(() => decode(ascii('[' + c)), 'UNEXPECTED_BYTE', 1, JSON.stringify(c));
  }
  expectSyrupError(() => decode(ascii('<1"a#')), 'UNSUPPORTED_TYPE', 4);
  expectSyrupError(() => decode(ascii('{1"aF')), 'UNSUPPORTED_TYPE', 4);
  expectSyrupError(() => decode(ascii('{F')), 'UNSUPPORTED_TYPE', 1);
});

test('SYRUP-DEC-4: every byte after a digit: digits continue, + - : " \' terminate, anything else is UNEXPECTED_BYTE', () => {
  for (let b = 0; b < 256; b++) {
    const input = Uint8Array.of(0x31, b);
    const t = thrownBy(() => decodePrefix(input));
    if (b >= 0x30 && b <= 0x39) assert.equal(t, NOTHING);
    else if ([0x2b, 0x2d, 0x3a, 0x22, 0x27].includes(b)) assert.equal(t, NOTHING, `terminator 0x${b.toString(16)}: ${describe(t)}`);
    else assert.ok(t instanceof SyrupError && t.code === 'UNEXPECTED_BYTE' && t.offset === 1, `0x${b.toString(16)}: ${describe(t)}`);
  }
  for (const s of ['00', '01+', '00+', '01-', '012:', '05"', "07'", '001+']) expectSyrupError(() => decode(ascii(s)), 'LEADING_ZERO', 0, s);
  expectSyrupError(() => decode(ascii('[1+02+]')), 'LEADING_ZERO', 3);
  assert.deepStrictEqual(decode(ascii('0:')), new Uint8Array(0));
  assert.equal(decode(ascii('0"')), '');
  assert.equal(decode(ascii("0'")), Symbol.for(''));
  assert.equal(decode(ascii('10+')), 10n);
});

test('SYRUP-DEC-5: integers of any size; -0 is NEGATIVE_ZERO, LEADING_ZERO comes first', () => {
  const rng = new Rng(24);
  for (let k = 0; k < 500; k++) {
    let d = String(rng.range(1, 9));
    const n = rng.int(400);
    for (let i = 0; i < n; i++) d += String(rng.int(10));
    assert.equal(decode(ascii(d + '+')), BigInt(d));
    assert.equal(decode(ascii(d + '-')), -BigInt(d));
  }
  expectSyrupError(() => decode(ascii('0-')), 'NEGATIVE_ZERO', 0);
  expectSyrupError(() => decode(ascii('[t0-]')), 'NEGATIVE_ZERO', 2);
  expectSyrupError(() => decode(ascii('00-')), 'LEADING_ZERO', 0);
});

test('SYRUP-DEC-8: random 8-byte float patterns: every non-canonical NaN is rejected at the D, everything else decodes bit-exactly', () => {
  const rng = new Rng(25);
  let nans = 0;
  for (let k = 0; k < 6000; k++) {
    const f = rng.bytes(8);
    if (k % 2 === 0) {
      f[0] = ((f[0] ?? 0) & 0x80) | 0x7f;
      f[1] = (f[1] ?? 0) | 0xf0;
      if (k % 6 === 0) f.fill(0, 2);
      if (k % 12 === 0) f[1] = (f[1] ?? 0) & 0xf0;
    }
    const exp = (((f[0] ?? 0) & 0x7f) << 4) | ((f[1] ?? 0) >> 4);
    const mantissaZero = ((f[1] ?? 0) & 0x0f) === 0 && f.subarray(2).every((x) => x === 0);
    const isNaNPattern = exp === 0x7ff && !mantissaZero;
    const canonical = hexOf(f) === '7ff8000000000000';
    const input = concat(hex('44'), f);
    const nested = concat(ascii('[t'), input, ascii(']'));
    if (isNaNPattern && !canonical) {
      nans++;
      expectSyrupError(() => decode(input), 'NON_CANONICAL_NAN', 0, hexOf(f));
      expectSyrupError(() => decodePrefix(input), 'NON_CANONICAL_NAN', 0);
      assertIncomplete(decodePrefix(input.subarray(0, 8)), 'T is p + 8');
      expectSyrupError(() => decode(nested), 'NON_CANONICAL_NAN', 2);
      const r = runPushes([input.subarray(0, 4), input.subarray(4)], undefined);
      assert.ok(r[1]?.thrown instanceof SyrupError && r[1].thrown.code === 'NON_CANONICAL_NAN', describe(r[1]?.thrown));
    } else {
      const x = decode(input);
      assert.equal(typeof x, 'number');
      if (typeof x !== 'number') continue;
      if (canonical) assert.ok(Number.isNaN(x));
      else {
        const back = new Uint8Array(8);
        new DataView(back.buffer).setFloat64(0, x);
        assert.equal(hexOf(back), hexOf(f), 'bits');
      }
      assert.equal(hexOf(encode(x)), hexOf(input), 'round trip');
      const l = decode(nested);
      assert.ok(Array.isArray(l));
      assert.ok(Object.is(l[1], x));
    }
  }
  assert.ok(nans > 2000);
});

test('SYRUP-DEC-7: string and symbol payloads must be well-formed UTF-8; the BOM is kept; U+0000 and noncharacters are accepted', () => {
  const invalid = ['80', 'bf', 'c0', 'c080', 'c1bf', 'c2', 'e0', 'e080', 'e08080', 'e09fbf', 'eda080', 'edbfbf', 'f0', 'f08f bfbf', 'f4908080', 'f5808080', 'fe', 'ff', 'c328', '61c3', 'e282', 'f09f98'];
  for (const h of invalid) {
    const p = hex(h.replace(/ /g, ''));
    for (const type of ['"', "'"]) {
      const input = concat(ascii(`${p.length}${type}`), p);
      const off = 0;
      expectSyrupError(() => decode(input), 'INVALID_UTF8', off, h);
      expectSyrupError(() => decode(concat(ascii('[t'), input, ascii(']'))), 'INVALID_UTF8', 2, h);
      // bytes arrays are not validated
      const asBytes = concat(ascii(`${p.length}:`), p);
      assert.deepStrictEqual(decode(asBytes), p);
    }
  }
  assert.equal(decode(hex('3622efbbbf616263')), '﻿abc');
  assert.equal(decode(hex('3622efbbbfefbbbf')), '﻿﻿');
  assert.equal(decode(hex('3322efbfbe')), '￾');
  assert.equal(decode(hex('3322efbfbf')), '￿');
  assert.equal(decode(hex('3427f48fbfbf')), Symbol.for('\u{10FFFF}'));
  assert.equal(decode(hex('32270000')), Symbol.for('\u0000\u0000'));
  // random payloads: accepted iff TextDecoder (fatal) accepts them
  const rng = new Rng(26);
  const td = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  for (let k = 0; k < 3000; k++) {
    const n = rng.int(6);
    const p = new Uint8Array(n);
    for (let i = 0; i < n; i++) p[i] = rng.pick([0x41, 0x80, 0xbf, 0xc2, 0xdf, 0xe0, 0xed, 0xef, 0xf0, 0xf4, 0xf5, 0xa0, 0x9f, 0x90, 0x8f, rng.int(256)]);
    let text: string | null = null;
    try {
      text = td.decode(p);
    } catch {
      text = null;
    }
    const input = concat(ascii(`${n}"`), p);
    if (text === null) expectSyrupError(() => decode(input), 'INVALID_UTF8', 0, hexOf(p));
    else assert.equal(decode(input), text, hexOf(p));
  }
});

// ---------------------------------------------------------------------------
// SYRUP-DEC-7's fixed string and symbol limit: L > 536870888 throws LIMIT_SIZE
// at the run's start r, after the SYRUP-DEC-2 check and before availability.
// No input here carries more than a few payload bytes.

const STRING_LIMIT = 536870888;

/** decode, decodePrefix and a stream decoder (one chunk, and one byte per push) all throw `code`@`offset` on `b`, triggered by its last byte. */
function allDecodersThrow(b: Uint8Array, options: DecodeOptions | undefined, code: SyrupError['code'], offset: number, what: string): void {
  expectSyrupError(() => decode(b, options), code, offset, `${what}: decode`);
  expectSyrupError(() => decodePrefix(b, options), code, offset, `${what}: decodePrefix`);
  assertIncomplete(decodePrefix(b.subarray(0, b.length - 1), options), `${what}: decodePrefix without its last byte`);
  const one = runPushes([b], options);
  assert.ok(one[0]?.thrown instanceof SyrupError && one[0].thrown.code === code && one[0].thrown.offset === offset, `${what}: stream ${describe(one[0]?.thrown)}`);
  assert.equal(one[0]?.pending, b.length, `${what}: stream pending`);
  const bytewise = runPushes(splitBy(b, Array.from(b, () => 1)), options);
  for (let i = 0; i < b.length - 1; i++) assert.equal(bytewise[i]?.thrown, NOTHING, `${what}: stream push ${i}`);
  const last = bytewise[b.length - 1]?.thrown;
  assert.ok(last instanceof SyrupError && last.code === code && last.offset === offset, `${what}: stream last push ${describe(last)}`);
}

/** decode throws TRUNCATED at the length, decodePrefix is incomplete, a stream decoder buffers everything. */
function allDecodersWait(b: Uint8Array, options: DecodeOptions | undefined, what: string): void {
  expectSyrupError(() => decode(b, options), 'TRUNCATED', b.length, `${what}: decode`);
  assertIncomplete(decodePrefix(b, options), `${what}: decodePrefix`);
  const r = runPushes([b], options);
  assert.equal(r[0]?.thrown, NOTHING, `${what}: stream ${describe(r[0]?.thrown)}`);
  assert.equal(r[0]?.pending, b.length, `${what}: stream pending`);
  assert.deepEqual(r[0]?.delivered, []);
}

test('SYRUP-DEC-7, SYRUP-PREFIX-4: a string or symbol length over 536870888 throws LIMIT_SIZE at the run start in every decoder; 536870888 and below do not', () => {
  const o = { maxValueBytes: 2 ** 52 };
  for (const type of ['"', "'"]) {
    for (const L of [STRING_LIMIT + 1, STRING_LIMIT + 2, STRING_LIMIT + 11, 2 ** 29, 2 ** 30, 999999999, 2 ** 52 - 17]) {
      const w = `${L}${type}`;
      allDecodersThrow(ascii(w), o, 'LIMIT_SIZE', 0, w);
      allDecodersThrow(ascii(w), { maxValueBytes: w.length + L }, 'LIMIT_SIZE', 0, `${w} (M just large enough)`);
      // before any payload byte is checked for availability, and whatever the payload holds
      for (const payload of ['61', '616263', 'ff', 'c0af', 'eda080']) {
        const b = concat(ascii(w), hex(payload));
        expectSyrupError(() => decode(b, o), 'LIMIT_SIZE', 0, `${w} + ${payload}`);
        expectSyrupError(() => decodePrefix(b, o), 'LIMIT_SIZE', 0, `${w} + ${payload}`);
        const r = runPushes([b], o)[0];
        assert.ok(r?.thrown instanceof SyrupError && r.thrown.code === 'LIMIT_SIZE' && r.thrown.offset === 0, `${w} + ${payload}: stream ${describe(r?.thrown)}`);
      }
    }
    for (const L of [STRING_LIMIT, STRING_LIMIT - 1, STRING_LIMIT - 10, 2 ** 28, 1000]) {
      const w = `${L}${type}`;
      allDecodersWait(ascii(w), o, w);
      allDecodersWait(ascii(w), { maxValueBytes: 2 ** 30 }, `${w} (2^30)`);
      // within the limit, payload bytes are buffered and validated as they would be for any length
      allDecodersWait(ascii(`${w}ab`), o, `${w}ab`);
      expectSyrupError(() => decode(concat(ascii(w), hex('ff')), o), 'TRUNCATED', w.length + 1, `${w} + ff`);
    }
  }
});

test('SYRUP-DEC-6, SYRUP-DEC-7: byte arrays have no fixed limit: lengths over 536870888 wait for their payload', () => {
  for (const L of [STRING_LIMIT, STRING_LIMIT + 1, STRING_LIMIT + 2, 2 ** 30, 2 ** 52 - 17]) {
    allDecodersWait(ascii(`${L}:`), { maxValueBytes: 2 ** 52 }, `${L}:`);
    allDecodersWait(ascii(`${L}:ff`), { maxValueBytes: 2 ** 52 }, `${L}:ff`);
  }
  allDecodersWait(ascii(`${STRING_LIMIT + 1}:`), { maxValueBytes: 2 ** 30 }, 'M81');
});

test("SYRUP-DEC-7, SYRUP-ERR-3: the string limit's offset is the run start r, wherever the run lies; in a stream it is absolute", () => {
  const o = { maxValueBytes: 2 ** 30 };
  for (const type of ['"', "'"]) {
    const over = `${STRING_LIMIT + 1}${type}`;
    const within = `${STRING_LIMIT}${type}`;
    for (const [before, r] of [['[', 1], ['[t', 2], ['[[[', 3], ['{', 1], ['{1"a', 4], ['{1"a1+1"b', 9], ['<', 1], ["<1'a", 4], ["<1'at", 5], ['[5:abcde', 8]] as const) {
      allDecodersThrow(ascii(before + over), o, 'LIMIT_SIZE', r, before + over);
      allDecodersWait(ascii(before + within), o, before + within);
    }
    // stream: the value starts at s > 0; earlier values are delivered first, in the failing push
    const a = runPushes([ascii('t1+'), ascii(`[t${over}`), ascii('t')], o);
    assert.deepEqual(a[0]?.delivered, [true, 1n]);
    assert.ok(a[1]?.thrown instanceof SyrupError && a[1].thrown.code === 'LIMIT_SIZE' && a[1].thrown.offset === 5, describe(a[1]?.thrown));
    assert.equal(a[1]?.pending, 12);
    assert.equal(a[2]?.thrown, a[1]?.thrown, 'a failed decoder rethrows the identical error');
    assert.equal(a[2]?.pending, 12);
    const b = runPushes([ascii(`t${over}`)], o);
    assert.deepEqual(b[0]?.delivered, [true]);
    assert.ok(b[0]?.thrown instanceof SyrupError && b[0].thrown.code === 'LIMIT_SIZE' && b[0].thrown.offset === 1, describe(b[0]?.thrown));
    assert.equal(b[0]?.pending, 10);
    // the run split across pushes: the push holding the terminator throws
    const c = runPushes([ascii('ft'), ascii('5368'), ascii('70889'), ascii(type), ascii('t')], o);
    assert.deepEqual(c.map((x) => x.delivered), [[false, true], [], [], [], []]);
    assert.equal(c[1]?.thrown, NOTHING);
    assert.equal(c[2]?.thrown, NOTHING);
    assert.ok(c[3]?.thrown instanceof SyrupError && c[3].thrown.code === 'LIMIT_SIZE' && c[3].thrown.offset === 2, describe(c[3]?.thrown));
    assert.equal(c[3]?.pending, 10);
    const d = runPushes([ascii(`t${within}`), ascii('ab')], o);
    assert.deepEqual(d[0]?.delivered, [true]);
    assert.equal(d[0]?.thrown, NOTHING);
    assert.equal(d[1]?.thrown, NOTHING);
    assert.equal(d[1]?.pending, 12);
  }
});

test('SYRUP-DEC-2, SYRUP-DEC-7, SYRUP-ERR-2: the SYRUP-DEC-2 size check comes before the string limit, and the digit checks before both', () => {
  for (const type of ['"', "'"]) {
    const over = ascii(`${STRING_LIMIT + 1}${type}`);
    // e = 10 + L = 536870899
    allDecodersThrow(over, undefined, 'LIMIT_SIZE', 268435456, 'default limit');
    allDecodersThrow(over, { maxValueBytes: 536870898 }, 'LIMIT_SIZE', 536870898, 'e - s = M + 1');
    allDecodersThrow(over, { maxValueBytes: 536870899 }, 'LIMIT_SIZE', 0, 'e - s = M');
    // nested: e = 12 + L = 536870901
    const nested = ascii(`[t${STRING_LIMIT + 1}${type}`);
    allDecodersThrow(nested, { maxValueBytes: 536870900 }, 'LIMIT_SIZE', 536870900, 'nested, e - s = M + 1');
    allDecodersThrow(nested, { maxValueBytes: 536870901 }, 'LIMIT_SIZE', 2, 'nested, e - s = M');
    // in a stream with s = 1: e = 11 + L = 536870900, e - s = 536870899
    const s1 = runPushes([ascii('t'), over], { maxValueBytes: 536870898 });
    assert.ok(s1[1]?.thrown instanceof SyrupError && s1[1].thrown.code === 'LIMIT_SIZE' && s1[1].thrown.offset === 536870899, describe(s1[1]?.thrown));
    const s2 = runPushes([ascii('t'), over], { maxValueBytes: 536870899 });
    assert.ok(s2[1]?.thrown instanceof SyrupError && s2[1].thrown.code === 'LIMIT_SIZE' && s2[1].thrown.offset === 1, describe(s2[1]?.thrown));
    // within the string limit, the SYRUP-DEC-2 boundary alone decides: e = 10 + 536870888 = 536870898
    allDecodersThrow(ascii(`${STRING_LIMIT}${type}`), { maxValueBytes: 536870897 }, 'LIMIT_SIZE', 536870897, 'within, e - s = M + 1');
    allDecodersWait(ascii(`${STRING_LIMIT}${type}`), { maxValueBytes: 536870898 }, 'within, e - s = M');
    // a digit run too long for maxIntegerDigits never reaches its terminator
    expectSyrupError(() => decode(over, { maxValueBytes: 2 ** 30, maxIntegerDigits: 8 }), 'LIMIT_DIGITS', 8);
    expectSyrupError(() => decode(ascii(`0${STRING_LIMIT + 1}${type}`), { maxValueBytes: 2 ** 30 }), 'LEADING_ZERO', 0);
  }
});

test('SYRUP-DEC-7, SYRUP-OPT-2: the string limit is not an option: the largest limits and unknown option names leave it in place', () => {
  const opts: DecodeOptions[] = [{ maxValueBytes: 2 ** 52, maxDepth: 1000, maxIntegerDigits: 100000 }];
  const withUnknown: unknown = { maxValueBytes: 2 ** 52, maxStringBytes: 2 ** 40, maxStringLength: 2 ** 40, maxLength: 2 ** 40 };
  for (const type of ['"', "'"]) {
    const b = ascii(`${STRING_LIMIT + 1}${type}`);
    for (const o of opts) allDecodersThrow(b, o, 'LIMIT_SIZE', 0, JSON.stringify(o));
    expectSyrupError(() => Reflect.apply(decode, undefined, [b, withUnknown]), 'LIMIT_SIZE', 0, 'decode, unknown names');
    expectSyrupError(() => Reflect.apply(decodePrefix, undefined, [b, withUnknown]), 'LIMIT_SIZE', 0, 'decodePrefix, unknown names');
  }
});

test('SYRUP-DEC-6: byte arrays of any content and length, including payloads of all 256 byte values', () => {
  const all = Uint8Array.from({ length: 256 }, (_, i) => i);
  const input = concat(ascii('256:'), all);
  const v = decode(input);
  assertPlainOwned(v);
  assert.deepStrictEqual(v, all);
  assert.deepStrictEqual(decode(ascii('0:')), new Uint8Array(0));
  const big = new Uint8Array(100000).fill(7);
  const v2 = decode(concat(ascii('100000:'), big));
  assert.ok(v2 instanceof Uint8Array && v2.length === 100000 && v2.every((x) => x === 7));
});

test('SYRUP-DEC-9: whitespace is never skipped', () => {
  for (const ws of [' ', '\t', '\r', '\n']) {
    expectSyrupError(() => decode(ascii(ws + 't')), 'UNEXPECTED_BYTE', 0);
    expectSyrupError(() => decode(ascii('t' + ws)), 'TRAILING_BYTES', 1);
    expectSyrupError(() => decode(ascii('[' + ws + ']')), 'UNEXPECTED_BYTE', 1);
    expectSyrupError(() => decode(ascii('[t' + ws + 't]')), 'UNEXPECTED_BYTE', 2);
    expectSyrupError(() => decode(ascii('{1"a' + ws + '1+}')), 'UNEXPECTED_BYTE', 4);
    expectSyrupError(() => decode(ascii('<' + ws + '1\'a>')), 'UNEXPECTED_BYTE', 1);
    expectSyrupError(() => decode(ascii('1' + ws + '+')), 'UNEXPECTED_BYTE', 1);
    assert.equal(decode(ascii('1"' + ws)), ws, 'inside a payload it is content');
  }
});

test('SYRUP-DEC-11: maxDepth D accepts exactly the inputs with at most D containers open at once', () => {
  const rng = new Rng(27);
  for (let k = 0; k < 400; k++) {
    const v = randomValue(rng, { maxDepth: 5, maxWidth: 3 });
    const b = refBytes(v);
    // the value's container depth, from the reference decoder
    let open = -1;
    for (let D = 0; D <= 12 && open < 0; D++) if (refDecode(b, { maxDepth: D }).ok) open = D;
    assert.ok(open >= 0);
    for (let D = 0; D <= open + 1; D++) {
      const t = thrownBy(() => decode(b, { maxDepth: D }));
      if (D >= open) assert.equal(t, NOTHING, `D=${D} depth ${open}: ${describe(t)}`);
      else {
        const want = refDecode(b, { maxDepth: D });
        assert.ok(!want.ok);
        assert.ok(t instanceof SyrupError && t.code === 'LIMIT_DEPTH' && t.offset === want.offset, `D=${D}: ${describe(t)}`);
      }
    }
  }
});

test('SYRUP-DEC-14: swapping two entries of a canonical struct gives UNSORTED_KEYS at the later-placed smaller key', () => {
  const rng = new Rng(28);
  let n = 0;
  for (let k = 0; k < 500; k++) {
    const keys = new Set<string>();
    const ents: Array<[Uint8Array, Uint8Array]> = [];
    const count = rng.range(2, 5);
    for (let i = 0; i < count; i++) {
      const kb = refBytes(randomValue(rng, { maxDepth: 1, maxWidth: 2 }));
      if (keys.has(hexOf(kb))) continue;
      keys.add(hexOf(kb));
      ents.push([kb, refBytes(randomValue(rng, { maxDepth: 1, maxWidth: 2 }))]);
    }
    if (ents.length < 2) continue;
    ents.sort((a, b) => refCompare(a[0], b[0]));
    const i = rng.int(ents.length - 1);
    const swapped = [...ents];
    const a = swapped[i];
    const b = swapped[i + 1];
    if (a === undefined || b === undefined) continue;
    swapped[i] = b;
    swapped[i + 1] = a;
    const parts = [ascii('{'), ...swapped.flatMap((e) => [e[0], e[1]]), ascii('}')];
    const input = concat(...parts);
    let off = 1;
    for (let j = 0; j <= i; j++) off += (swapped[j]?.[0].length ?? 0) + (swapped[j]?.[1].length ?? 0);
    expectSyrupError(() => decode(input), 'UNSORTED_KEYS', off);
    // the same key twice
    const dup = concat(ascii('{'), b[0], b[1], b[0], a[1], ascii('}'));
    expectSyrupError(() => decode(dup), 'DUPLICATE_KEY', 1 + b[0].length + b[1].length);
    n++;
  }
  assert.ok(n > 300);
});

test('SYRUP-DEC-16: a complete value followed by anything is TRAILING_BYTES at its end; inner errors come first', () => {
  const rng = new Rng(29);
  for (let k = 0; k < 300; k++) {
    const b = refBytes(randomValue(rng, { maxDepth: 3, maxWidth: 3 }));
    const tail = rng.bytes(rng.range(1, 4));
    expectSyrupError(() => decode(concat(b, tail)), 'TRAILING_BYTES', b.length);
  }
  expectSyrupError(() => decode(ascii('[x]t')), 'UNEXPECTED_BYTE', 1);
  expectSyrupError(() => decode(new Uint8Array(0)), 'TRUNCATED', 0);
});

test('SYRUP-PREFIX-2, SYRUP-DEC-1: every proper prefix of a valid encoding is incomplete for decodePrefix and TRUNCATED at its length for decode', () => {
  const rng = new Rng(30);
  for (let k = 0; k < 200; k++) {
    const b = refBytes(randomValue(rng, { maxDepth: 3, maxWidth: 3 }));
    for (let n = 0; n < b.length; n++) {
      const p = b.subarray(0, n);
      const r = decodePrefix(p);
      assertIncomplete(r, `${hexOf(b)} prefix ${n}`);
      assert.ok(Object.isFrozen(r));
      expectSyrupError(() => decode(p), 'TRUNCATED', n);
    }
  }
});

test('SYRUP-PREFIX-1, SYRUP-PREFIX-3: decodePrefix ignores whatever follows the value and never throws TRUNCATED or TRAILING_BYTES', () => {
  const rng = new Rng(31);
  for (let k = 0; k < 400; k++) {
    const b = refBytes(randomValue(rng, { maxDepth: 3, maxWidth: 3 }));
    const tail = rng.bytes(rng.int(5));
    const r = decodePrefix(concat(b, tail));
    assert.ok(Object.isFrozen(r));
    assert.equal(r.status, 'ok');
    if (r.status === 'ok') {
      assert.equal(r.consumed, b.length);
      assert.equal(hexOf(encode(r.value)), hexOf(b));
    }
    const cut = b.subarray(0, rng.int(b.length));
    const t = thrownBy(() => decodePrefix(cut));
    assert.equal(t, NOTHING, describe(t));
  }
});

// ---------------------------------------------------------------------------
// Mutation fuzz: only SyrupError is ever thrown, and decode, decodePrefix and
// the stream decoder agree with each other and with the reference model.

function mutate(rng: Rng, b: Uint8Array): Uint8Array {
  const out = Array.from(b);
  const n = rng.range(1, 3);
  for (let i = 0; i < n; i++) {
    const op = rng.int(6);
    const at = rng.int(out.length + 1);
    const byte = rng.bool(0.6) ? rng.pick([0x30, 0x31, 0x39, 0x2b, 0x2d, 0x3a, 0x22, 0x27, 0x5b, 0x5d, 0x7b, 0x7d, 0x3c, 0x3e, 0x44, 0x74, 0x66, 0x46, 0x23, 0x20, 0x80, 0xff, 0xc3, 0x7f, 0xf8]) : rng.int(256);
    if (op === 0 && out.length > 0) out[Math.min(at, out.length - 1)] = byte;
    else if (op === 1) out.splice(at, 0, byte);
    else if (op === 2 && out.length > 0) out.splice(Math.min(at, out.length - 1), 1);
    else if (op === 3) out.length = Math.min(out.length, at);
    else if (op === 4 && out.length > 1) {
      const j = rng.int(out.length);
      const x = out[at % out.length] ?? 0;
      out[at % out.length] = out[j] ?? 0;
      out[j] = x;
    } else out.splice(at, 0, ...String(rng.int(30)).split('').map((c) => c.charCodeAt(0)));
  }
  return Uint8Array.from(out);
}

test('SYRUP-ERR-2, SYRUP-ERR-3, SYRUP-DEC-17, SYRUP-STREAM-9: mutation fuzz: three decoders agree on value, code and offset; only SyrupError is thrown', () => {
  const rng = new Rng(32);
  let errors = 0;
  let oks = 0;
  for (let k = 0; k < 2500; k++) {
    const base = refBytes(randomValue(rng, { maxDepth: 3, maxWidth: 3 }));
    const b = mutate(rng, base);
    const options: DecodeOptions | undefined = rng.bool(0.25)
      ? { maxDepth: rng.range(0, 3), maxIntegerDigits: rng.range(1, 4), maxValueBytes: rng.range(1, base.length + 3) }
      : undefined;
    const w = `#${k} ${hexOf(b)} ${JSON.stringify(options)}`;
    // decode
    let dv: SyrupValue | undefined;
    const dt = thrownBy(() => {
      dv = decode(b, options);
    });
    const want = refDecode(b, options ?? {});
    if (dt !== NOTHING) {
      assert.ok(dt instanceof SyrupError, `${w}: decode threw ${describe(dt)}`);
      assert.ok(!want.ok && dt.code === want.code && dt.offset === want.offset, `${w}: decode ${describe(dt)}, reference ${want.ok ? 'ok' : `${want.code}@${want.offset}`}`);
      assert.ok(typeof dt.offset === 'number' && Number.isSafeInteger(dt.offset) && dt.offset >= 0);
      errors++;
    } else {
      assert.ok(want.ok, `${w}: decode accepted, reference ${want.ok ? 'ok' : `${want.code}@${want.offset}`}`);
      assert.ok(dv !== undefined);
      // canonical: re-encoding gives the input back
      assert.equal(hexOf(encode(dv, { maxDepth: 1000 })), hexOf(b), `${w}: encode(decode(b)) !== b`);
      oks++;
    }
    // decodePrefix
    let pr: ReturnType<typeof decodePrefix> | undefined;
    const pt = thrownBy(() => {
      pr = decodePrefix(b, options);
    });
    const wantP = refDecodePrefix(b, options ?? {});
    if (pt !== NOTHING) {
      assert.ok(pt instanceof SyrupError, `${w}: decodePrefix threw ${describe(pt)}`);
      assert.ok(wantP.status === 'error' && pt.code === wantP.code && pt.offset === wantP.offset, `${w}: decodePrefix ${describe(pt)}`);
      assert.ok(pt.code !== 'TRUNCATED' && pt.code !== 'TRAILING_BYTES');
      // decode and decodePrefix agree
      assert.ok(dt instanceof SyrupError && dt.code === pt.code && dt.offset === pt.offset, `${w}: decode ${describe(dt)} vs prefix ${describe(pt)}`);
      // trigger index
      assertIncomplete(decodePrefix(b.subarray(0, wantP.T), options), `${w}: b[0,T)`);
    } else {
      assert.ok(pr !== undefined && Object.isFrozen(pr));
      if (pr.status === 'incomplete') {
        assert.equal(wantP.status, 'incomplete', w);
        assert.ok(dt instanceof SyrupError && dt.code === 'TRUNCATED' && dt.offset === b.length, `${w}: decode ${describe(dt)}`);
      } else {
        assert.ok(wantP.status === 'ok' && wantP.consumed === pr.consumed, w);
        assert.equal(hexOf(encode(pr.value, { maxDepth: 1000 })), hexOf(b.subarray(0, pr.consumed)));
        if (pr.consumed < b.length) assert.ok(dt instanceof SyrupError && dt.code === 'TRAILING_BYTES' && dt.offset === pr.consumed, w);
        else assert.ok(dt === NOTHING && dv !== undefined && hexOf(encode(dv, { maxDepth: 1000 })) === hexOf(encode(pr.value, { maxDepth: 1000 })), w);
      }
    }
    // stream decoder: same values and fault, any chunking
    const plan = planByDecodePrefix(b, options);
    assert.deepStrictEqual(plan, refStreamPlan(b, options ?? {}), `${w}: plan`);
    checkChunking(b, options, [b.length], plan, w);
    checkChunking(b, options, randomChunking(rng, b.length), plan, w);
  }
  assert.ok(errors > 1000 && oks > 100, `errors ${errors}, oks ${oks}`);
});

test('SYRUP-DEC-17: random byte strings: whatever decode accepts re-encodes to exactly the input', () => {
  const rng = new Rng(33);
  const alphabet = ascii('0123456789+-:"\'[]{}<>tfD');
  for (let k = 0; k < 20000; k++) {
    const n = rng.range(1, 12);
    const b = new Uint8Array(n);
    for (let i = 0; i < n; i++) b[i] = rng.bool(0.9) ? (alphabet[rng.int(alphabet.length)] ?? 0) : rng.int(256);
    let v: SyrupValue | undefined;
    const t = thrownBy(() => {
      v = decode(b);
    });
    if (t === NOTHING) {
      assert.ok(v !== undefined);
      assert.equal(hexOf(encode(v)), hexOf(b));
    } else assert.ok(t instanceof SyrupError, `${hexOf(b)}: ${describe(t)}`);
    const want = refDecode(b);
    assert.equal(t === NOTHING, want.ok, hexOf(b));
    if (t instanceof SyrupError && !want.ok) {
      assert.equal(t.code, want.code, hexOf(b));
      assert.equal(t.offset, want.offset, hexOf(b));
    }
  }
});

test('SYRUP-DEC-2, SYRUP-DEC-7, SYRUP-ERR-3: the size check uses the exact declared end, before any payload arrives', () => {
  const M = 2 ** 52;
  // `${L}:` has its terminator at t = 16, so e = 17 + L; e > M iff L > 2^52 - 17
  for (const type of [':', '"', "'"]) {
    expectSyrupError(() => decodePrefix(ascii(`4503599627370480${type}`), { maxValueBytes: M }), 'LIMIT_SIZE', M);
    if (type === ':') {
      assertIncomplete(decodePrefix(ascii(`4503599627370479${type}`), { maxValueBytes: M }));
      expectSyrupError(() => decode(ascii(`4503599627370479${type}ab`), { maxValueBytes: M }), 'TRUNCATED', 19);
    } else {
      // SYRUP-DEC-7: past the SYRUP-DEC-2 check, L = 2^52 - 17 > 536870888 throws at the run's start
      expectSyrupError(() => decodePrefix(ascii(`4503599627370479${type}`), { maxValueBytes: M }), 'LIMIT_SIZE', 0);
      expectSyrupError(() => decode(ascii(`4503599627370479${type}ab`), { maxValueBytes: M }), 'LIMIT_SIZE', 0);
    }
    // far beyond any safe integer, with enough digits allowed
    expectSyrupError(() => decode(ascii('9'.repeat(60) + type), { maxValueBytes: M, maxIntegerDigits: 100 }), 'LIMIT_SIZE', M);
    // small limits: exactly at and one past
    expectSyrupError(() => decode(ascii(`3${type}abc`), { maxValueBytes: 4 }), 'LIMIT_SIZE', 4);
    assert.equal(decodePrefix(ascii(`3${type}abc`), { maxValueBytes: 5 }).status, 'ok');
  }
  // a float: e = p + 9
  expectSyrupError(() => decode(hex('5b44'), { maxValueBytes: 9 }), 'LIMIT_SIZE', 9);
  expectSyrupError(() => decode(hex('5b4400'), { maxValueBytes: 10 }), 'TRUNCATED', 3);
  // the float completes at index 10 = M; the closer at relative index M is then a read past the limit
  expectSyrupError(() => decode(hex('5b440000000000000000'), { maxValueBytes: 10 }), 'LIMIT_SIZE', 10);
  assert.deepStrictEqual(decode(hex('5b4400000000000000005d'), { maxValueBytes: 11 }), [0]);
  // in a stream, offsets are s + M with s the value's absolute start
  const r = runPushes([ascii('tt'), ascii('4503599627370480:')], { maxValueBytes: M });
  assert.ok(r[1]?.thrown instanceof SyrupError && r[1].thrown.offset === M + 2, describe(r[1]?.thrown));
});

test('SYRUP-DEC-1, SYRUP-ERR-2: the size check comes before every other check on the byte being read', () => {
  expectSyrupError(() => decode(ascii('[x'), { maxValueBytes: 2 }), 'UNEXPECTED_BYTE', 1);
  expectSyrupError(() => decode(ascii('[tx'), { maxValueBytes: 2 }), 'LIMIT_SIZE', 2);
  expectSyrupError(() => decode(ascii('[t'), { maxValueBytes: 2 }), 'LIMIT_SIZE', 2);
  expectSyrupError(() => decode(ascii('[[]'), { maxValueBytes: 3, maxDepth: 1 }), 'LIMIT_DEPTH', 1);
  expectSyrupError(() => decode(ascii('[t['), { maxValueBytes: 2, maxDepth: 1 }), 'LIMIT_SIZE', 2);
  expectSyrupError(() => decode(ascii('11'), { maxValueBytes: 1, maxIntegerDigits: 1 }), 'LIMIT_SIZE', 1);
  expectSyrupError(() => decode(ascii('11'), { maxValueBytes: 2, maxIntegerDigits: 1 }), 'LIMIT_DIGITS', 1);
  expectSyrupError(() => decode(ascii('01'), { maxValueBytes: 1 }), 'LIMIT_SIZE', 1);
  expectSyrupError(() => decode(ascii('01'), { maxValueBytes: 2, maxIntegerDigits: 1 }), 'LEADING_ZERO', 0);
});
