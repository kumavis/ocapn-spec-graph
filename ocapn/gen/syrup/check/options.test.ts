// Table O and the option, argument and limit requirements (SYRUP-OPT-1 to
// SYRUP-OPT-3, SYRUP-LIM-1 to SYRUP-LIM-5).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamDecoder, decode, decodePrefix, encode, record, struct, SyrupError } from '../index.ts';
import type { DecodeOptions, EncodeOptions, SyrupValue } from '../index.ts';
import { assertPrefixOk, assertIncomplete, assertPlainOwned, describe, expectSyrupError, hexOf, NOTHING, Rng, randomValue, thrownBy } from './helpers.ts';
import { ascii, callUnknown, hex, nestLists } from './notation.ts';
import { runPushes } from './oracle.ts';
import { refBytes } from './ref.ts';
import { O, ROW_IDS } from './vectors.data.ts';
import type { OCase } from './vectors.data.ts';

const noop = (): void => {};

function checkOCase(id: string, c: OCase): void {
  const what = `${id} ${c.label}`;
  const e = c.expect;
  let out: unknown = NOTHING;
  const t = thrownBy(() => {
    out = c.run();
  });
  if ('error' in e) {
    const ctor = e.error === 'RangeError' ? RangeError : TypeError;
    assert.ok(t instanceof ctor, `${what}: expected ${e.error}, got ${describe(t)}`);
    assert.ok(!(t instanceof SyrupError), `${what}: not a SyrupError`);
    return;
  }
  if ('code' in e) {
    assert.ok(t instanceof SyrupError && t.code === e.code && t.offset === e.offset, `${what}: expected ${e.code}@${e.offset}, got ${describe(t)}`);
    return;
  }
  assert.equal(t, NOTHING, `${what}: threw ${describe(t)}`);
  if ('value' in e) assert.deepStrictEqual(out, e.value(), what);
  else if ('hex' in e) {
    assert.ok(out instanceof Uint8Array);
    assert.equal(hexOf(out), e.hex, what);
  } else if ('prefixOk' in e) assertPrefixOk(out, e.prefixOk(), e.consumed, what);
  else {
    assert.ok(typeof out === 'object' && out !== null && typeof Reflect.get(out, 'push') === 'function', `${what}: a decoder`);
    assert.equal(Reflect.get(out, 'pending'), 0);
  }
}

const oRow = (id: string) => {
  const r = O.find((x) => x.id === id);
  if (r === undefined) throw new Error(`no row ${id}`);
  return r;
};
const claimed = new Set<string>();
function run(ids: readonly string[]): Array<{ id: string; cases: readonly OCase[] }> {
  return ids.map((id) => {
    claimed.add(id);
    const r = oRow(id);
    if (r.cases === 'special') throw new Error(`${id} is special`);
    return { id, cases: r.cases };
  });
}

for (const r of run(['O1', 'O2', 'O4', 'O5', 'O18', 'O28', 'O29'])) test(`SYRUP-OPT-2: ${r.id} out-of-range options throw RangeError`, () => r.cases.forEach((c) => checkOCase(r.id, c)));
for (const r of run(['O6', 'O20'])) test(`SYRUP-OPT-2, SYRUP-OPT-3: ${r.id} options are validated before any other argument`, () => r.cases.forEach((c) => checkOCase(r.id, c)));
for (const r of run(['O7', 'O22', 'O23', 'O36'])) test(`SYRUP-OPT-3: ${r.id} TypeError for a non-Uint8Array input or a non-function onValue`, () => r.cases.forEach((c) => checkOCase(r.id, c)));
for (const r of run(['O8', 'O24', 'O25', 'O26'])) test(`SYRUP-OPT-3, SYRUP-ERR-3: ${r.id} Buffers and views: exactly the bytes in the view, offsets relative to it`, () => r.cases.forEach((c) => checkOCase(r.id, c)));
for (const r of run(['O9', 'O30'])) test(`SYRUP-OPT-2, SYRUP-LIM-1: ${r.id} the largest allowed options`, () => r.cases.forEach((c) => checkOCase(r.id, c)));
for (const r of run(['O10'])) test(`SYRUP-OPT-1: ${r.id} an undefined property means the default`, () => r.cases.forEach((c) => checkOCase(r.id, c)));
for (const r of run(['O12', 'O19', 'O31'])) test(`SYRUP-OPT-2: ${r.id} unknown and other-function option names are ignored`, () => r.cases.forEach((c) => checkOCase(r.id, c)));

test('SYRUP-OPT-2: O27 options are read per call; mutating them afterwards has no effect on that call', () => {
  claimed.add('O27');
  const o: { maxDepth: number } = { maxDepth: 1 };
  const r = decode(hex('5b5d'), o);
  o.maxDepth = 0;
  assert.deepStrictEqual(r, []);
  expectSyrupError(() => decode(hex('5b5d'), o), 'LIMIT_DEPTH', 0);
  const e: { maxDepth: number } = { maxDepth: 1 };
  assert.equal(hexOf(encode([], e)), '5b5d');
  e.maxDepth = 0;
  expectSyrupError(() => encode([], e), 'LIMIT_DEPTH', undefined);
  const p: { maxValueBytes: number } = { maxValueBytes: 1 };
  expectSyrupError(() => decodePrefix(hex('5b5d'), p), 'LIMIT_SIZE', 1);
  p.maxValueBytes = 2;
  assertPrefixOk(decodePrefix(hex('5b5d'), p), [], 2);
});

test('SYRUP-TYPE-2, SYRUP-TYPE-4, SYRUP-ENC-16: O38 byte arrays decoded from Buffers are plain, own their buffer, and do not alias the input', () => {
  claimed.add('O38');
  const b1 = Buffer.from('3:abc');
  const b2 = Buffer.from('3:abcXYZ');
  const b3 = Buffer.from('[3:abc]');
  const b4 = Buffer.from('3:abc');
  const v1 = decode(b1);
  const p2 = decodePrefix(b2);
  assert.equal(p2.status, 'ok');
  const v2 = p2.status === 'ok' ? p2.value : undefined;
  const l3 = decode(b3);
  assert.ok(Array.isArray(l3));
  const v3: unknown = l3[0];
  const got: SyrupValue[] = [];
  createStreamDecoder((v) => {
    got.push(v);
  }).push(b4);
  const v4 = got[0];
  for (const [v, input] of [[v1, b1], [v2, b2], [v3, b3], [v4, b4]] as const) {
    assertPlainOwned(v);
    assert.deepStrictEqual(v, hex('616263'));
    assert.notEqual(v.buffer, input.buffer);
    input.fill(0x7a);
    assert.deepStrictEqual(v, hex('616263'), 'unchanged after input.fill');
  }
});

test('TRACE-1: every row of table O has a test', () => {
  for (const id of ROW_IDS['O'] ?? []) assert.ok(claimed.has(id), id);
});

// ---------------------------------------------------------------------------
// SYRUP-OPT-1, SYRUP-OPT-2, SYRUP-OPT-3 beyond table O

type DecoderCall = (bytes: unknown, options: unknown) => unknown;
const DECODERS: ReadonlyArray<[string, DecoderCall]> = [
  ['decode', (b, o) => callUnknown(decode, b, o)],
  ['decodePrefix', (b, o) => callUnknown(decodePrefix, b, o)],
  [
    'stream',
    (b, o) => {
      const d = callUnknown(createStreamDecoder, noop, o);
      assert.ok(typeof d === 'object' && d !== null);
      const push: unknown = Reflect.get(d, 'push');
      assert.ok(typeof push === 'function');
      return Reflect.apply(push, d, [b]);
    },
  ],
];

const BAD_DECODE: ReadonlyArray<Record<string, number>> = [
  { maxDepth: -1 }, { maxDepth: 1001 }, { maxDepth: 0.5 }, { maxDepth: NaN }, { maxDepth: Infinity }, { maxDepth: -Infinity },
  { maxIntegerDigits: 0 }, { maxIntegerDigits: 100001 }, { maxIntegerDigits: 1.5 }, { maxIntegerDigits: NaN }, { maxIntegerDigits: -1 },
  { maxValueBytes: 0 }, { maxValueBytes: 2 ** 52 + 1 }, { maxValueBytes: 2 ** 53 }, { maxValueBytes: 1.5 }, { maxValueBytes: NaN }, { maxValueBytes: Infinity }, { maxValueBytes: -1 },
];
const GOOD_DECODE: ReadonlyArray<Record<string, number>> = [
  { maxDepth: 0 }, { maxDepth: 1000 }, { maxDepth: -0 }, { maxIntegerDigits: 1 }, { maxIntegerDigits: 100000 }, { maxValueBytes: 1 }, { maxValueBytes: 2 ** 52 },
  { maxDepth: 5, maxIntegerDigits: 7, maxValueBytes: 9 },
];

test('SYRUP-OPT-2: every decoder validates each option range, and validates before looking at the input', () => {
  for (const [name, call] of DECODERS) {
    for (const o of BAD_DECODE) {
      for (const input of [hex('74'), null, 'x', undefined]) {
        const t = thrownBy(() => call(input, o));
        assert.ok(t instanceof RangeError, `${name}(${String(input)}, ${JSON.stringify(o)}): ${describe(t)}`);
      }
    }
    for (const o of GOOD_DECODE) {
      const t = thrownBy(() => call(hex('74'), o));
      assert.equal(t, NOTHING, `${name} ${JSON.stringify(o)}: ${describe(t)}`);
    }
  }
  // createStreamDecoder validates options before onValue
  for (const o of BAD_DECODE) {
    for (const f of [noop, null, undefined, 'f']) {
      const t = thrownBy(() => callUnknown(createStreamDecoder, f, o));
      assert.ok(t instanceof RangeError, `createStreamDecoder(${String(f)}, ${JSON.stringify(o)}): ${describe(t)}`);
    }
  }
});

test('SYRUP-OPT-2: encode validates maxDepth and maxOutputBytes before looking at the value', () => {
  const bad: ReadonlyArray<Record<string, number>> = [
    { maxDepth: -1 }, { maxDepth: 1001 }, { maxDepth: 2.5 }, { maxDepth: NaN }, { maxDepth: Infinity },
    { maxOutputBytes: 0 }, { maxOutputBytes: -1 }, { maxOutputBytes: 2 ** 52 + 1 }, { maxOutputBytes: 1.5 }, { maxOutputBytes: NaN }, { maxOutputBytes: Infinity },
  ];
  const cyclic: SyrupValue[] = [];
  cyclic.push(cyclic);
  for (const o of bad) {
    for (const v of [1n, undefined, Symbol('x'), '\uD800', cyclic, struct([['a', 1n], ['a', 1n]])]) {
      const t = thrownBy(() => callUnknown(encode, v, o));
      assert.ok(t instanceof RangeError, `encode(${typeof v}, ${JSON.stringify(o)}): ${describe(t)}`);
    }
  }
  for (const o of [{ maxDepth: 0 }, { maxDepth: 1000 }, { maxOutputBytes: 1 }, { maxOutputBytes: 2 ** 52 }, { maxDepth: -0 }]) {
    assert.equal(hexOf(encode(true, o)), '74', JSON.stringify(o));
  }
});

test('SYRUP-OPT-2: each function ignores the other functions\' option names, whatever their values', () => {
  for (const [name, call] of DECODERS) {
    for (const v of [-1, NaN, 0, 1.5, Infinity]) {
      const t = thrownBy(() => call(hex('74'), { maxOutputBytes: v, other: v }));
      assert.equal(t, NOTHING, `${name} with maxOutputBytes ${v}: ${describe(t)}`);
    }
  }
  for (const v of [-1, NaN, 0, 1.5]) {
    assert.equal(hexOf(callUnknownBytes(encode, 1n, { maxValueBytes: v, maxIntegerDigits: v, other: v })), '312b');
  }
});

function callUnknownBytes(fn: Function, ...args: unknown[]): Uint8Array {
  const r = callUnknown(fn, ...args);
  assert.ok(r instanceof Uint8Array);
  return r;
}

test('SYRUP-OPT-1: an omitted argument, an omitted property and an undefined property all mean the default', () => {
  const deep = hex('5b'.repeat(128) + '5d'.repeat(128));
  const tooDeep = hex('5b'.repeat(129) + '5d'.repeat(129));
  const digits = ascii('1'.repeat(1024) + '+');
  const tooMany = ascii('1'.repeat(1025) + '+');
  const big = ascii('268435447:');
  const variants: unknown[] = [[], [undefined], [{}], [{ maxDepth: undefined, maxIntegerDigits: undefined, maxValueBytes: undefined }]];
  for (const extra of variants) {
    assert.ok(Array.isArray(extra));
    const dec = (b: Uint8Array): unknown => callUnknown(decode, b, ...extra);
    const pre = (b: Uint8Array): unknown => callUnknown(decodePrefix, b, ...extra);
    assert.equal(thrownBy(() => dec(deep)), NOTHING);
    expectSyrupError(() => dec(tooDeep), 'LIMIT_DEPTH', 128);
    expectSyrupError(() => pre(tooDeep), 'LIMIT_DEPTH', 128);
    assert.equal(thrownBy(() => dec(digits)), NOTHING);
    expectSyrupError(() => dec(tooMany), 'LIMIT_DIGITS', 1024);
    expectSyrupError(() => dec(big), 'LIMIT_SIZE', 268435456);
    expectSyrupError(() => pre(big), 'LIMIT_SIZE', 268435456);
    const d = callUnknown(createStreamDecoder, noop, ...extra);
    assert.ok(typeof d === 'object' && d !== null);
    const e = thrownBy(() => Reflect.apply(Reflect.get(d, 'push'), d, [tooDeep]));
    assert.ok(e instanceof SyrupError && e.code === 'LIMIT_DEPTH' && e.offset === 128, describe(e));
  }
  for (const extra of [[], [undefined], [{}], [{ maxDepth: undefined, maxOutputBytes: undefined }]]) {
    assert.equal(hexOf(callUnknownBytes(encode, nestLists(128), ...extra)), '5b'.repeat(128) + '5d'.repeat(128));
    const t = thrownBy(() => callUnknown(encode, nestLists(129), ...extra));
    assert.ok(t instanceof SyrupError && t.code === 'LIMIT_DEPTH', describe(t));
  }
});

test('SYRUP-OPT-3: TypeError for every kind of non-Uint8Array input; any Uint8Array subclass is accepted', () => {
  const bad: unknown[] = [null, undefined, 't', [0x74], new ArrayBuffer(1), new DataView(new ArrayBuffer(1)), new Int8Array([0x74]), new Uint8ClampedArray([0x74]), new Uint16Array([0x74]), { length: 1, 0: 0x74 }, 116];
  for (const [name, call] of DECODERS) {
    for (const b of bad) {
      const t = thrownBy(() => call(b, undefined));
      assert.ok(t instanceof TypeError, `${name}(${Object.prototype.toString.call(b)}): ${describe(t)}`);
    }
  }
  class Sub extends Uint8Array {}
  const sub = new Sub(1);
  sub[0] = 0x74;
  for (const ok of [Buffer.from('t'), sub, hex('7474').subarray(1)]) {
    assert.equal(decode(ok), true);
    assertPrefixOk(decodePrefix(ok), true, 1);
    const recs = runPushes([ok], undefined);
    assert.deepStrictEqual(recs[0]?.delivered, [true]);
  }
  for (const f of [null, undefined, {}, 'f', 1, Symbol('f')]) {
    const t = thrownBy(() => callUnknown(createStreamDecoder, f));
    assert.ok(t instanceof TypeError, `onValue ${String(f)}: ${describe(t)}`);
    const t2 = thrownBy(() => callUnknown(createStreamDecoder, f, { maxDepth: 5 }));
    assert.ok(t2 instanceof TypeError, `onValue ${String(f)} with valid options: ${describe(t2)}`);
  }
});

// ---------------------------------------------------------------------------
// Limits

test('SYRUP-LIM-1: default limits for decodePrefix and the stream decoder too (depth 128, digits 1024, size 256 MiB)', () => {
  const ok = [hex('5b'.repeat(128) + '5d'.repeat(128)), ascii('1'.repeat(1024) + '+')];
  for (const b of ok) {
    assert.equal(decodePrefix(b).status, 'ok');
    assert.equal(runPushes([b], undefined)[0]?.delivered.length, 1);
  }
  const bad: Array<[Uint8Array, string, number]> = [
    [hex('5b'.repeat(129)), 'LIMIT_DEPTH', 128],
    [ascii('1'.repeat(1025)), 'LIMIT_DIGITS', 1024],
    [ascii('1'.repeat(1025) + '"'), 'LIMIT_DIGITS', 1024],
    [ascii('268435447"'), 'LIMIT_SIZE', 268435456],
    [ascii('268435447\''), 'LIMIT_SIZE', 268435456],
  ];
  for (const [b, code, offset] of bad) {
    const r = runPushes([b], undefined)[0];
    assert.ok(r?.thrown instanceof SyrupError && r.thrown.code === code && r.thrown.offset === offset, `${code}: ${describe(r?.thrown)}`);
    const t = thrownBy(() => decodePrefix(b));
    assert.ok(t instanceof SyrupError && t.code === code && t.offset === offset, `${code}: ${describe(t)}`);
  }
  // just under the default size limit: no error, nothing allocated up front (SYRUP-LIM-3)
  for (const type of [':', '"', "'"]) {
    const b = ascii('268435446' + type);
    assertIncomplete(decodePrefix(b));
    expectSyrupError(() => decode(b), 'TRUNCATED', 10);
    assert.equal(runPushes([b], undefined)[0]?.pending, 10);
  }
});

test('SYRUP-LIM-2: an encoding of exactly M bytes decodes; with M one smaller it throws LIMIT_SIZE at s + M', () => {
  const rng = new Rng(42);
  for (let k = 0; k < 300; k++) {
    const v = randomValue(rng, { maxDepth: 3, maxWidth: 3 });
    const b = refBytes(v);
    const M = b.length;
    assert.equal(hexOf(encode(decode(b, { maxValueBytes: M }))), hexOf(b));
    assert.equal(decodePrefix(b, { maxValueBytes: M }).status, 'ok');
    if (M > 1) {
      expectSyrupError(() => decode(b, { maxValueBytes: M - 1 }), 'LIMIT_SIZE', M - 1, hexOf(b));
      expectSyrupError(() => decodePrefix(b, { maxValueBytes: M - 1 }), 'LIMIT_SIZE', M - 1, hexOf(b));
      // in a stream, after a first value t, the limit applies from s = 1
      const r = runPushes([ascii('t'), b], { maxValueBytes: M - 1 });
      assert.ok(r[1]?.thrown instanceof SyrupError && r[1].thrown.code === 'LIMIT_SIZE' && r[1].thrown.offset === M, describe(r[1]?.thrown));
    }
    const r2 = runPushes([ascii('t'), b], { maxValueBytes: M });
    assert.equal(r2[1]?.thrown, NOTHING);
    assert.equal(r2[1]?.delivered.length, 1);
  }
});

test('SYRUP-LIM-3, SYRUP-DEC-7: a declared length far beyond the data is not allocated (incomplete / TRUNCATED / pending)', () => {
  for (const type of [':', '"', "'"]) {
    // byte arrays: the LIM-3 example; strings and symbols: the largest length SYRUP-DEC-7 lets through
    const b = ascii((type === ':' ? '999999999999999' : '536870888') + type);
    const o = { maxValueBytes: 2 ** 52 };
    assertIncomplete(decodePrefix(b, o));
    expectSyrupError(() => decode(b, o), 'TRUNCATED', b.length);
    const r = runPushes([b, ascii('abc')], o);
    assert.equal(r[0]?.pending, b.length);
    assert.equal(r[1]?.pending, b.length + 3);
    assert.equal(r[1]?.thrown, NOTHING);
    // with the default limit, a length just under it
    const d = ascii('268435000' + type);
    assertIncomplete(decodePrefix(d));
    expectSyrupError(() => decode(d), 'TRUNCATED', 10);
  }
});

test('SYRUP-LIM-4: maxIntegerDigits bounds every digit run, length prefixes included', () => {
  for (const tail of ['+', '-', ':', '"', "'"]) {
    expectSyrupError(() => decode(ascii('100' + tail), { maxIntegerDigits: 2 }), 'LIMIT_DIGITS', 2, tail);
    expectSyrupError(() => decodePrefix(ascii('100'), { maxIntegerDigits: 2 }), 'LIMIT_DIGITS', 2, tail);
  }
  assert.equal(decode(ascii('99+'), { maxIntegerDigits: 2 }), 99n);
  assert.deepStrictEqual(decode(ascii('[9+99+]'), { maxIntegerDigits: 2 }), [9n, 99n]);
  expectSyrupError(() => decode(ascii('[9+999+]'), { maxIntegerDigits: 2 }), 'LIMIT_DIGITS', 5);
  assert.equal(decode(ascii('5+'), { maxIntegerDigits: 1 }), 5n);
  expectSyrupError(() => decode(ascii('10+'), { maxIntegerDigits: 1 }), 'LIMIT_DIGITS', 1);
  assert.equal(decode(ascii('1'.repeat(100000) + '+'), { maxIntegerDigits: 100000 }), BigInt('1'.repeat(100000)));
  expectSyrupError(() => decode(ascii('1'.repeat(100001) + '+'), { maxIntegerDigits: 100000 }), 'LIMIT_DIGITS', 100000);
});

function nestEncoded(kind: 'list' | 'record' | 'struct-value' | 'struct-key' | 'record-field', depth: number): [SyrupValue, string] {
  let v: SyrupValue = true;
  let open = '';
  let close = '';
  for (let i = 0; i < depth; i++) {
    switch (kind) {
      case 'list':
        v = [v];
        open += '[';
        close = ']' + close;
        break;
      case 'record':
        v = record(v);
        open += '<';
        close = '>' + close;
        break;
      case 'record-field':
        v = record(0n, [v]);
        open += '<0+';
        close = '>' + close;
        break;
      case 'struct-value':
        v = struct([[0n, v]]);
        open += '{0+';
        close = '}' + close;
        break;
      case 'struct-key':
        v = struct([[v, 0n]]);
        open += '{';
        close = '0+}' + close;
        break;
    }
  }
  return [v, open + 't' + close];
}

test('SYRUP-LIM-5, SYRUP-DEC-11, SYRUP-ENC-14: maxDepth deep values of every container kind encode and decode, one more level is LIMIT_DEPTH, never a stack overflow', () => {
  for (const kind of ['list', 'record', 'struct-value', 'struct-key', 'record-field'] as const) {
    for (const D of [1000, 128, 3]) {
      const o: DecodeOptions & EncodeOptions = { maxDepth: D };
      const [v, text] = nestEncoded(kind, D);
      const b = ascii(text);
      assert.equal(hexOf(encode(v, o)), hexOf(b), `${kind} ${D} encode`);
      const back = decode(b, o);
      assert.equal(hexOf(encode(back, o)), hexOf(b), `${kind} ${D} decode`);
      assert.equal(decodePrefix(b, o).status, 'ok');
      assert.equal(runPushes([b], o)[0]?.delivered.length, 1);
      const [v2, text2] = nestEncoded(kind, D + 1);
      const b2 = ascii(text2);
      const opener = kind === 'list' ? '[' : kind === 'struct-key' || kind === 'struct-value' ? '{' : '<';
      // the (D+1)-th opener is the one that fails
      let idx = -1;
      for (let i = 0, n = 0; i < text2.length; i++) {
        if (text2[i] === opener && ++n === D + 1) {
          idx = i;
          break;
        }
      }
      expectSyrupError(() => decode(b2, o), 'LIMIT_DEPTH', idx, `${kind} ${D + 1}`);
      expectSyrupError(() => decodePrefix(b2, o), 'LIMIT_DEPTH', idx);
      const r = runPushes([b2], o)[0];
      assert.ok(r?.thrown instanceof SyrupError && r.thrown.code === 'LIMIT_DEPTH' && r.thrown.offset === idx, describe(r?.thrown));
      const t = thrownBy(() => encode(v2, o));
      assert.ok(t instanceof SyrupError && t.code === 'LIMIT_DEPTH' && t.offset === undefined, `${kind} encode ${D + 1}: ${describe(t)}`);
    }
  }
  // far deeper input than any limit: still LIMIT_DEPTH, not RangeError
  const huge = hex('5b'.repeat(200000));
  expectSyrupError(() => decode(huge, { maxDepth: 1000 }), 'LIMIT_DEPTH', 1000);
  let v: SyrupValue = true;
  for (let i = 0; i < 100000; i++) v = [v];
  const t = thrownBy(() => encode(v, { maxDepth: 1000 }));
  assert.ok(t instanceof SyrupError && t.code === 'LIMIT_DEPTH', describe(t));
});
