// Limits and options: SYRUP-LIM-1..5, SYRUP-OPT-1..3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { encode, decode, decodePrefix, createStreamDecoder, SyrupError, struct, record } from '../index.ts';
import type { SyrupValue } from '../index.ts';
import { ascii, concat, hex, toHex, callUnknown, pushUnknown, expectSyrupError, catchError, nestedLists } from './helpers.ts';

const deepLists = (n: number): Uint8Array => ascii('['.repeat(n) + ']'.repeat(n));

test('SYRUP-LIM-1: decode defaults are depth 128, 1024 digits, 16 MiB', () => {
  // depth
  assert.deepStrictEqual(decode(deepLists(128)), nestedLists(128));
  expectSyrupError(() => decode(deepLists(129)), 'LIMIT_DEPTH', 128);
  expectSyrupError(() => decodePrefix(deepLists(129)), 'LIMIT_DEPTH', 128);
  expectSyrupError(() => createStreamDecoder().push(deepLists(129)), 'LIMIT_DEPTH', 128);
  // digits
  assert.equal(decode(ascii('9'.repeat(1024) + '-')), -BigInt('9'.repeat(1024)));
  expectSyrupError(() => decode(ascii('9'.repeat(1025) + '-')), 'LIMIT_DIGITS', 1024);
  expectSyrupError(() => createStreamDecoder().push(ascii('9'.repeat(1025))), 'LIMIT_DIGITS', 1024);
  // size: "16777207:" + payload is exactly 16777216 bytes
  const payloadLen = 16777216 - 9;
  const exact = new Uint8Array(16777216);
  exact.set(ascii(`${payloadLen}:`), 0);
  exact[100] = 0xab;
  const v = decode(exact);
  if (!(v instanceof Uint8Array)) assert.fail('bytes expected');
  assert.equal(v.length, payloadLen);
  assert.equal(v[91], 0xab);
  const over = new Uint8Array(16777217);
  over.set(ascii(`${payloadLen + 1}:`), 0);
  expectSyrupError(() => decode(over), 'LIMIT_SIZE', 16777216);
  expectSyrupError(() => decodePrefix(over), 'LIMIT_SIZE', 16777216);
});

test('SYRUP-LIM-1: encode default maxDepth is 128', () => {
  assert.equal(toHex(encode(nestedLists(128))), '5b'.repeat(128) + '5d'.repeat(128));
  expectSyrupError(() => encode(nestedLists(129)), 'LIMIT_DEPTH', undefined);
});

test('SYRUP-LIM-2: exactly M bytes decodes; one more throws LIMIT_SIZE at s + M', () => {
  for (let M = 1; M <= 12; M++) {
    for (let L = 1; L <= 14; L++) {
      // a value of exactly L bytes: t, or a list [ttt…]
      const s = L === 1 ? 't' : L === 2 ? '[]' : '[' + 't'.repeat(L - 2) + ']';
      const b = ascii(s);
      if (L <= M) {
        assert.doesNotThrow(() => decode(b, { maxValueBytes: M }), `M=${M} L=${L}`);
        const r = decodePrefix(b, { maxValueBytes: M });
        assert.equal(r.status, 'ok');
        // in a stream, at s > 0
        const d = createStreamDecoder({ maxValueBytes: M });
        assert.equal(d.push(concat(ascii('t'), b)).length, 2);
      } else {
        expectSyrupError(() => decode(b, { maxValueBytes: M }), 'LIMIT_SIZE', M, `M=${M} L=${L}`);
        expectSyrupError(() => decodePrefix(b, { maxValueBytes: M }), 'LIMIT_SIZE', M);
        const d = createStreamDecoder({ maxValueBytes: M });
        expectSyrupError(() => d.push(concat(ascii('tf'), b)), 'LIMIT_SIZE', 2 + M);
      }
    }
  }
  // payload extending past M
  expectSyrupError(() => decode(ascii('3:abc'), { maxValueBytes: 4 }), 'LIMIT_SIZE', 4);
  assert.deepStrictEqual(decode(ascii('3:abc'), { maxValueBytes: 5 }), ascii('abc'));
  // LIMIT_SIZE's offset may be >= the bytes available
  expectSyrupError(() => decode(ascii('100:'), { maxValueBytes: 50 }), 'LIMIT_SIZE', 50);
});

test('SYRUP-LIM-3, SYRUP-PREFIX-2: a huge length prefix allocates nothing and throws nothing else', () => {
  const opts = { maxValueBytes: Number.MAX_SAFE_INTEGER };
  for (const s of ['1000000000000000:', '1000000000000000"', "4000000000'", '[9000000000000:']) {
    assert.deepStrictEqual(decodePrefix(ascii(s), opts), { status: 'incomplete' }, s);
    expectSyrupError(() => decode(ascii(s), opts), 'TRUNCATED', s.length);
    const d = createStreamDecoder(opts);
    assert.deepStrictEqual(d.push(ascii(s)), []);
    assert.deepStrictEqual(d.push(ascii('abc')), []);
    assert.equal(d.pending, s.length + 3);
  }
});

test('SYRUP-LIM-3: a length beyond the limit throws LIMIT_SIZE before any payload is buffered', () => {
  const before = process.memoryUsage().arrayBuffers;
  const d = createStreamDecoder();
  const chunk = concat(ascii('16777217:'), new Uint8Array(64));
  expectSyrupError(() => d.push(chunk), 'LIMIT_SIZE', 16777216);
  assert.equal(d.pending, 0);
  const grown = process.memoryUsage().arrayBuffers - before;
  assert.ok(grown < 8 * 1024 * 1024, `arrayBuffers grew by ${grown}`);
  const e = createStreamDecoder({ maxValueBytes: 100 });
  expectSyrupError(() => e.push(ascii('[200:')), 'LIMIT_SIZE', 100);
  assert.equal(e.pending, 0);
});

test('SYRUP-LIM-4: maxIntegerDigits bounds length prefixes too', () => {
  expectSyrupError(() => decode(ascii('100:'), { maxIntegerDigits: 2 }), 'LIMIT_DIGITS', 2);
  expectSyrupError(() => decode(ascii('100"'), { maxIntegerDigits: 2 }), 'LIMIT_DIGITS', 2);
  expectSyrupError(() => decode(ascii("100'"), { maxIntegerDigits: 2 }), 'LIMIT_DIGITS', 2);
  expectSyrupError(() => decodePrefix(ascii('100'), { maxIntegerDigits: 2 }), 'LIMIT_DIGITS', 2);
  assert.deepStrictEqual(decode(concat(ascii('10:'), new Uint8Array(10)), { maxIntegerDigits: 2 }), new Uint8Array(10));
});

function deepRecords(n: number): Uint8Array {
  return ascii('<'.repeat(n) + 't' + '>'.repeat(n));
}
function deepStructs(n: number): Uint8Array {
  return ascii('{0+'.repeat(n - 1) + '{}' + '}'.repeat(n - 1));
}
function deepStructValue(n: number): SyrupValue {
  let v: SyrupValue = struct([]);
  for (let i = 1; i < n; i++) v = struct([[0n, v]]);
  return v;
}
function deepRecordValue(n: number): SyrupValue {
  let v: SyrupValue = record(true);
  for (let i = 1; i < n; i++) v = record(v);
  return v;
}

/** Iteratively checks a decoded chain of nested containers (node's deepStrictEqual recurses too deeply). */
function chainDepth(v: SyrupValue, kind: 'list' | 'record' | 'struct'): number {
  let n = 0;
  let cur: SyrupValue | undefined = v;
  while (cur !== undefined) {
    n++;
    const x: SyrupValue = cur;
    cur = undefined;
    if (kind === 'list') {
      if (!Array.isArray(x)) assert.fail(`level ${n}: list expected`);
      assert.ok(Object.isFrozen(x));
      if (x.length === 1) cur = x[0];
      else assert.equal(x.length, 0);
    } else if (typeof x !== 'object' || x instanceof Uint8Array || Array.isArray(x) || !('kind' in x)) {
      assert.fail(`level ${n}: ${kind} expected`);
    } else if (kind === 'record') {
      if (x.kind !== 'record') assert.fail(`level ${n}: record expected`);
      assert.equal(x.fields.length, 0);
      if (x.label === true) break;
      cur = x.label;
    } else {
      if (x.kind !== 'struct') assert.fail(`level ${n}: struct expected`);
      const e = x.entries[0];
      if (e === undefined) break;
      assert.equal(x.entries.length, 1);
      assert.equal(e[0], 0n);
      cur = e[1];
    }
  }
  return n;
}

test('SYRUP-LIM-5: decoding at maxDepth up to 1000 never overflows the stack', () => {
  for (const D of [128, 500, 1000]) {
    assert.equal(chainDepth(decode(deepLists(D), { maxDepth: D }), 'list'), D);
    expectSyrupError(() => decode(deepLists(D + 1), { maxDepth: D }), 'LIMIT_DEPTH', D);
    assert.equal(chainDepth(decode(deepRecords(D), { maxDepth: D }), 'record'), D);
    expectSyrupError(() => decode(deepRecords(D + 1), { maxDepth: D }), 'LIMIT_DEPTH', D);
    assert.equal(chainDepth(decode(deepStructs(D), { maxDepth: D }), 'struct'), D);
    expectSyrupError(() => decode(deepStructs(D + 1), { maxDepth: D }), 'LIMIT_DEPTH', 3 * D);
    const r = decodePrefix(deepLists(D), { maxDepth: D });
    assert.equal(r.status, 'ok');
    const s = createStreamDecoder({ maxDepth: D });
    const b = deepRecords(D);
    let out: readonly SyrupValue[] = [];
    for (let i = 0; i < b.length; i++) out = s.push(b.subarray(i, i + 1));
    assert.equal(out.length, 1);
    assert.equal(chainDepth(out[0] ?? false, 'record'), D);
  }
  // far deeper input than any limit: LIMIT_DEPTH, never RangeError
  const huge = ascii('['.repeat(200000));
  expectSyrupError(() => decode(huge, { maxDepth: 1000 }), 'LIMIT_DEPTH', 1000);
  expectSyrupError(() => decodePrefix(huge), 'LIMIT_DEPTH', 128);
});

test('SYRUP-LIM-5: encoding at maxDepth up to 1000 never overflows the stack', () => {
  for (const D of [128, 500, 1000]) {
    assert.equal(encode(nestedLists(D), { maxDepth: D }).length, 2 * D);
    expectSyrupError(() => encode(nestedLists(D + 1), { maxDepth: D }), 'LIMIT_DEPTH', undefined);
    assert.equal(toHex(encode(deepRecordValue(D), { maxDepth: D })), toHex(deepRecords(D)));
    expectSyrupError(() => encode(deepRecordValue(D + 1), { maxDepth: D }), 'LIMIT_DEPTH', undefined);
    assert.equal(toHex(encode(deepStructValue(D), { maxDepth: D })), toHex(deepStructs(D)));
    expectSyrupError(() => encode(deepStructValue(D + 1), { maxDepth: D }), 'LIMIT_DEPTH', undefined);
  }
  const e = catchError(() => encode(nestedLists(200000), { maxDepth: 1000 }));
  assert.ok(e instanceof SyrupError && e.code === 'LIMIT_DEPTH', String(e));
  const f = catchError(() => encode(nestedLists(200000)));
  assert.ok(f instanceof SyrupError && f.code === 'LIMIT_DEPTH', String(f));
});

test('SYRUP-OPT-1: omitted, missing and undefined options mean the defaults', () => {
  const b129 = deepLists(129);
  for (const o of [undefined, {}, { maxDepth: undefined }, { maxIntegerDigits: undefined, maxValueBytes: undefined, maxDepth: undefined }]) {
    expectSyrupError(() => callUnknown(decode, b129, o), 'LIMIT_DEPTH', 128);
    expectSyrupError(() => callUnknown(decodePrefix, b129, o), 'LIMIT_DEPTH', 128);
    const d = callUnknown(createStreamDecoder, o);
    if (typeof d !== 'object' || d === null || !('push' in d)) assert.fail('decoder expected');
    const push = d.push;
    if (typeof push !== 'function') assert.fail('push expected');
    expectSyrupError(() => Reflect.apply(push, d, [b129]), 'LIMIT_DEPTH', 128);
    expectSyrupError(() => callUnknown(decode, ascii('1'.repeat(1025) + '+'), o), 'LIMIT_DIGITS', 1024);
    expectSyrupError(() => callUnknown(decode, ascii('16777217:'), o), 'LIMIT_SIZE', 16777216);
    expectSyrupError(() => callUnknown(encode, nestedLists(129), o), 'LIMIT_DEPTH', undefined);
    const ok = callUnknown(encode, nestedLists(128), o);
    assert.ok(ok instanceof Uint8Array);
  }
});

test('SYRUP-OPT-2: invalid option values throw RangeError in every entry point', () => {
  const badDepth: unknown[] = [-1, 1001, 1.5, NaN, Infinity, -Infinity, '5', 5n, true, null, {}, [], -0.5, 1e9];
  const badDigits: unknown[] = [0, -1, 100001, 2.5, NaN, Infinity, '10', 10n, null, false];
  const badSize: unknown[] = [0, -1, 2 ** 53, 2 ** 60, 1.5, NaN, Infinity, '1', 1n, null];
  const t = hex('74');
  const check = (o: unknown, what: string): void => {
    assert.throws(() => callUnknown(decode, t, o), RangeError, `decode ${what}`);
    assert.throws(() => callUnknown(decodePrefix, t, o), RangeError, `decodePrefix ${what}`);
    assert.throws(() => callUnknown(createStreamDecoder, o), RangeError, `createStreamDecoder ${what}`);
  };
  for (const v of badDepth) {
    check({ maxDepth: v }, `maxDepth ${String(v)}`);
    assert.throws(() => callUnknown(encode, 1n, { maxDepth: v }), RangeError, `encode maxDepth ${String(v)}`);
  }
  for (const v of badDigits) check({ maxIntegerDigits: v }, `maxIntegerDigits ${String(v)}`);
  for (const v of badSize) check({ maxValueBytes: v }, `maxValueBytes ${String(v)}`);
  // options argument that is neither undefined nor a non-null object
  for (const o of [null, 5, 'x', true, 0n, Symbol('o')]) {
    check(o, `options ${String(o)}`);
    assert.throws(() => callUnknown(encode, 1n, o), RangeError, `encode options ${String(o)}`);
  }
  // valid boundaries
  for (const o of [{ maxDepth: 0 }, { maxDepth: 1000 }, { maxIntegerDigits: 1 }, { maxIntegerDigits: 100000 }, { maxValueBytes: 1 }, { maxValueBytes: Number.MAX_SAFE_INTEGER }]) {
    assert.equal(decode(t, o), true);
    const r = decodePrefix(t, o);
    assert.equal(r.status, 'ok');
    assert.deepStrictEqual(createStreamDecoder(o).push(t), [true]);
  }
  assert.equal(toHex(encode(1n, { maxDepth: 0 })), '312b');
  assert.equal(encode([], { maxDepth: 1000 }).length, 2);
  // unknown properties ignored (DecodeOptions names are unknown to encode)
  const out = callUnknown(encode, 1n, { foo: 'bar', maxValueBytes: 0, maxIntegerDigits: 0 });
  if (!(out instanceof Uint8Array)) assert.fail('encode must return bytes');
  assert.equal(toHex(out), '312b');
  assert.equal(callUnknown(decode, t, { foo: 'bar', bar: null }), true);
});

test('SYRUP-OPT-2: options are validated before anything else', () => {
  const bad = { maxDepth: -1 };
  assert.throws(() => callUnknown(decode, 'not bytes', bad), RangeError);
  assert.throws(() => callUnknown(decodePrefix, null, bad), RangeError);
  assert.throws(() => callUnknown(encode, undefined, bad), RangeError);
  assert.throws(() => callUnknown(encode, '\uD800', bad), RangeError);
  const cyc: SyrupValue[] = [];
  cyc.push(cyc);
  assert.throws(() => encode(cyc, bad), RangeError);
  assert.throws(() => decode(ascii('x'), bad), RangeError);
  assert.throws(() => decode(deepLists(2000), bad), RangeError);
});

test('SYRUP-OPT-3: non-Uint8Array bytes or chunk throw TypeError', () => {
  const bads: unknown[] = [[0x74], 't', null, undefined, 116, new ArrayBuffer(1), new DataView(new ArrayBuffer(1)), new Int8Array([0x74]), new Uint8ClampedArray([0x74]), new Uint16Array([0x74]), { length: 1, 0: 0x74 }];
  for (const b of bads) {
    assert.throws(() => callUnknown(decode, b), TypeError, `decode ${String(b)}`);
    assert.throws(() => callUnknown(decodePrefix, b), TypeError, `decodePrefix ${String(b)}`);
    assert.throws(() => pushUnknown(createStreamDecoder(), b), TypeError, `push ${String(b)}`);
  }
  // Buffer and other subclasses / views are accepted
  assert.equal(decode(Buffer.from('t')), true);
  assert.deepStrictEqual(decodePrefix(Buffer.from('1+x')), { status: 'ok', value: 1n, consumed: 2 });
  assert.deepStrictEqual(createStreamDecoder().push(Buffer.from('f')), [false]);
  class Sub extends Uint8Array {}
  assert.equal(decode(Sub.from([0x74])), true);
  assert.equal(decode(hex('ff74ff').subarray(1, 2)), true);
});
