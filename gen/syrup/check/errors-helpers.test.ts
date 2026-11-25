// Errors SYRUP-ERR-1..4 and helpers SYRUP-HELP-1..5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import {
  SyrupError,
  encode,
  decode,
  decodePrefix,
  createStreamDecoder,
  compareBytes,
  symbol,
  struct,
  record,
  isSymbol,
  isList,
  isStruct,
  isRecord,
} from '../index.ts';
import type { SyrupValue } from '../index.ts';
import { ascii, concat, hex, Prng, callUnknown, catchError, expectSyrupError, refCompare } from './helpers.ts';

// ---------------------------------------------------------------------------
// ERR

test('SYRUP-ERR-1: SyrupError is an Error subclass carrying code and offset', () => {
  const e = new SyrupError('TRUNCATED', 'msg', 7);
  assert.ok(e instanceof Error);
  assert.ok(e instanceof SyrupError);
  assert.equal(e.name, 'SyrupError');
  assert.equal(e.code, 'TRUNCATED');
  assert.equal(e.offset, 7);
  const f = new SyrupError('INVALID_VALUE', 'm');
  assert.equal(f.offset, undefined);
  assert.equal(f.code, 'INVALID_VALUE');
  assert.equal(f.name, 'SyrupError');
  assert.equal(new SyrupError('LIMIT_SIZE', 'x', 0).offset, 0);
  // thrown errors are SyrupErrors with that name
  const g = catchError(() => decode(ascii('x')));
  assert.ok(g instanceof SyrupError && g instanceof Error);
  assert.equal(g.name, 'SyrupError');
  const h = catchError(() => encode('\uD800'));
  assert.ok(h instanceof SyrupError);
  assert.equal(h.name, 'SyrupError');
});

test('SYRUP-ERR-2: with several faults, the first met left to right is reported', () => {
  const cases: readonly [string, Parameters<typeof expectSyrupError>[1], number][] = [
    ['[01+x', 'LEADING_ZERO', 1],
    ['[0-x01+', 'NEGATIVE_ZERO', 1],
    ['{1"b1+1"a0-}', 'UNSORTED_KEYS', 6],
    ['{1"b1+0-1"a}', 'NEGATIVE_ZERO', 6],
    ['<>F', 'RECORD_MISSING_LABEL', 1],
    ['[F<>]', 'UNSUPPORTED_TYPE', 1],
    ['[x01+]', 'UNEXPECTED_BYTE', 1],
    ['[1"\u0000t]x', 'TRAILING_BYTES', 6],
    ['[[[[x', 'UNEXPECTED_BYTE', 4],
    ['{1"a}1"', 'STRUCT_MISSING_VALUE', 4],
  ];
  for (const [s, code, off] of cases) expectSyrupError(() => decode(ascii(s)), code, off, s);
  // at a single byte, checks run in the order listed
  expectSyrupError(() => decode(ascii('01+'), { maxIntegerDigits: 1 }), 'LEADING_ZERO', 0); // DEC-4 1 before 2
  expectSyrupError(() => decode(ascii('[x'), { maxValueBytes: 1 }), 'LIMIT_SIZE', 1); // DEC-1 1 before value-start checks
  expectSyrupError(() => decode(ascii('[[x'), { maxValueBytes: 2, maxDepth: 1 }), 'LIMIT_DEPTH', 1);
  expectSyrupError(() => decode(ascii('[['), { maxValueBytes: 1, maxDepth: 1 }), 'LIMIT_SIZE', 1);
  expectSyrupError(() => decode(ascii('5"ab'), { maxValueBytes: 4 }), 'LIMIT_SIZE', 4); // size before availability
  expectSyrupError(() => decode(concat(ascii('3"'), hex('ff'))), 'TRUNCATED', 3); // availability before UTF-8
  expectSyrupError(() => decode(concat(ascii('{1"b0+2"'), hex('ff'))), 'TRUNCATED', 9);
  expectSyrupError(() => decode(concat(ascii('{1"b0+1"'), hex('ff'), ascii('0+}'))), 'INVALID_UTF8', 6); // inside key before comparison
});

test('SYRUP-ERR-3: offsets are relative to bytes for decode/decodePrefix, absolute in S for streams', () => {
  const backing = ascii('zzzz[1+x]');
  const view = backing.subarray(4);
  expectSyrupError(() => decode(view), 'UNEXPECTED_BYTE', 3);
  expectSyrupError(() => decodePrefix(view), 'UNEXPECTED_BYTE', 3);
  expectSyrupError(() => decode(ascii('[t]').subarray(0, 2)), 'TRUNCATED', 2);
  expectSyrupError(() => decode(Buffer.from('xx[1+]').subarray(2, 5)), 'TRUNCATED', 3);
  const d = createStreamDecoder();
  assert.deepStrictEqual(d.push(ascii('tf')), [true, false]);
  assert.deepStrictEqual(d.push(ascii('[1+')), []);
  expectSyrupError(() => d.push(ascii('2+0-')), 'NEGATIVE_ZERO', 7);
  const e = createStreamDecoder({ maxValueBytes: 4 });
  assert.deepStrictEqual(e.push(ascii('1+2+')), [1n, 2n]);
  expectSyrupError(() => e.push(ascii('100:')), 'LIMIT_SIZE', 8); // offset beyond bytes received
  expectSyrupError(() => decode(ascii('9:'), { maxValueBytes: 5 }), 'LIMIT_SIZE', 5);
});

test('SYRUP-ERR-4: encoding errors have offset undefined', () => {
  const cases: readonly [unknown, unknown][] = [
    [undefined, undefined],
    ['\uD800', undefined],
    [struct([['a', 1n], ['a', 1n]]), undefined],
    [[[]], { maxDepth: 1 }],
    [{ kind: 'symbol', name: 3 }, undefined],
  ];
  for (const [v, o] of cases) {
    const e = catchError(() => callUnknown(encode, v, o));
    if (!(e instanceof SyrupError)) assert.fail('SyrupError expected');
    assert.equal(e.offset, undefined);
    assert.ok(['INVALID_VALUE', 'LONE_SURROGATE', 'DUPLICATE_KEY', 'LIMIT_DEPTH'].includes(e.code));
  }
});

test('SYRUP-ERR-2: decoders throw only SyrupError for arbitrary bytes', () => {
  const r = new Prng(301);
  const alphabet = ascii('0123456789+-:"\'[]{}<>tfD#F');
  for (let i = 0; i < 5000; i++) {
    const n = r.int(16);
    const b = new Uint8Array(n);
    for (let j = 0; j < n; j++) b[j] = r.int(4) === 0 ? r.int(256) : (alphabet[r.int(alphabet.length)] ?? 0);
    for (const f of [() => decode(b), () => decodePrefix(b), () => createStreamDecoder().push(b)]) {
      try {
        f();
      } catch (e) {
        assert.ok(e instanceof SyrupError, `non-SyrupError for ${Buffer.from(b).toString('hex')}: ${String(e)}`);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// HELP

test('SYRUP-HELP-1: compareBytes is unsigned lexicographic within each view, returning exactly -1, 0 or 1', () => {
  assert.equal(compareBytes(hex('00'), hex('ff')), -1);
  assert.equal(compareBytes(hex('ff'), hex('00')), 1);
  assert.equal(compareBytes(hex('80'), hex('7f')), 1);
  assert.equal(compareBytes(hex('0000'), hex('00')), 1);
  assert.equal(compareBytes(hex(''), hex('00')), -1);
  assert.equal(compareBytes(hex('00'), hex('')), 1);
  assert.equal(compareBytes(hex('0102ff'), hex('0103')), -1);
  // only bytes inside the views
  const a = hex('ff0102ff');
  const b = hex('000102');
  assert.equal(compareBytes(a.subarray(1, 3), b.subarray(1)), 0);
  assert.equal(compareBytes(a.subarray(1, 4), b.subarray(1)), 1);
  assert.equal(compareBytes(a.subarray(0, 0), b.subarray(3)), 0);
  assert.equal(compareBytes(Buffer.from('ab'), hex('6162')), 0);
  const r = new Prng(302);
  for (let i = 0; i < 3000; i++) {
    const x = r.bytes(r.int(5));
    const y = r.int(3) === 0 ? Uint8Array.from(x) : r.bytes(r.int(5));
    if (r.int(4) === 0 && y.length > 0) y[y.length - 1] = (y[y.length - 1] ?? 0) ^ 0x80;
    const got = compareBytes(x, y);
    assert.ok(got === -1 || got === 0 || got === 1);
    assert.equal(got, refCompare(x, y));
    assert.equal(compareBytes(y, x), refCompare(y, x));
  }
  // does not mutate
  const m = hex('0302');
  compareBytes(m, hex('01'));
  assert.equal(Buffer.from(m).toString('hex'), '0302');
});

test('SYRUP-HELP-2: symbol(name) is a frozen { kind, name } and does not validate', () => {
  const s = symbol('op:deliver');
  assert.deepStrictEqual(s, { kind: 'symbol', name: 'op:deliver' });
  assert.ok(Object.isFrozen(s));
  const bad = symbol('\uD800');
  assert.equal(bad.name, '\uD800');
  assert.ok(Object.isFrozen(bad));
  assert.doesNotThrow(() => callUnknown(symbol, 5), 'symbol does not validate its name');
});

test('SYRUP-HELP-3: struct(entries) copies and freezes, neither sorting nor checking duplicates', () => {
  const pair1: [SyrupValue, SyrupValue] = ['b', 1n];
  const pair2: [SyrupValue, SyrupValue] = ['a', 2n];
  const input: [SyrupValue, SyrupValue][] = [pair1, pair2, ['b', 3n]];
  const s = struct(input);
  assert.deepStrictEqual(s, { kind: 'struct', entries: [['b', 1n], ['a', 2n], ['b', 3n]] });
  assert.ok(Object.isFrozen(s));
  assert.ok(Object.isFrozen(s.entries));
  assert.notEqual(s.entries, input);
  for (const [i, e] of s.entries.entries()) {
    assert.ok(Object.isFrozen(e));
    assert.equal(e.length, 2);
    assert.notEqual(e, input[i]);
  }
  // the argument is not mutated or frozen
  assert.equal(Object.isFrozen(input), false);
  assert.equal(Object.isFrozen(pair1), false);
  input.push(['c', 4n]);
  pair1[1] = 99n;
  assert.equal(s.entries.length, 3);
  assert.equal(s.entries[0]?.[1], 1n);
  // no validation
  assert.doesNotThrow(() => callUnknown(struct, [[undefined, undefined]]));
  assert.deepStrictEqual(struct([]), { kind: 'struct', entries: [] });
});

test('SYRUP-HELP-4: record(label, fields) copies and freezes fields; omitted fields give a frozen []', () => {
  const fields: SyrupValue[] = [1n, 'a'];
  const r = record(symbol('x'), fields);
  assert.deepStrictEqual(r, { kind: 'record', label: { kind: 'symbol', name: 'x' }, fields: [1n, 'a'] });
  assert.ok(Object.isFrozen(r));
  assert.ok(Object.isFrozen(r.fields));
  assert.notEqual(r.fields, fields);
  assert.equal(Object.isFrozen(fields), false);
  fields.push(2n);
  assert.equal(r.fields.length, 2);
  const e = record(1n);
  assert.deepStrictEqual(e, { kind: 'record', label: 1n, fields: [] });
  assert.ok(Object.isFrozen(e.fields));
  assert.ok(Object.isFrozen(e));
  const lab: SyrupValue[] = [];
  const rl = record(lab);
  assert.equal(rl.label, lab, 'label is used as given');
  assert.doesNotThrow(() => callUnknown(record, undefined, [undefined]));
});

test('SYRUP-HELP-5: isList / isSymbol / isStruct / isRecord', () => {
  const values: readonly SyrupValue[] = [true, 1n, 1.5, 's', hex('00'), [], [1n], symbol('a'), struct([]), record(1n)];
  for (const v of values) {
    assert.equal(isList(v), Array.isArray(v));
    const isObj = typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array);
    assert.equal(isSymbol(v), isObj && 'kind' in v && v.kind === 'symbol');
    assert.equal(isStruct(v), isObj && 'kind' in v && v.kind === 'struct');
    assert.equal(isRecord(v), isObj && 'kind' in v && v.kind === 'record');
  }
  assert.equal(isSymbol(symbol('a'), 'a'), true);
  assert.equal(isSymbol(symbol('a'), 'b'), false);
  assert.equal(isSymbol(symbol(''), ''), true);
  assert.equal(isSymbol('a', 'a'), false);
  // arrays and Uint8Arrays with a kind property are not tagged objects
  const arr = Object.assign([], { kind: 'record', label: 1n, fields: [] });
  assert.equal(isRecord(arr), false);
  assert.equal(isList(arr), true);
  const u8 = Object.assign(new Uint8Array(1), { kind: 'symbol', name: 'x' });
  assert.equal(isSymbol(u8), false);
  assert.equal(isSymbol(u8, 'x'), false);
  const buf = Object.assign(Buffer.from('a'), { kind: 'struct', entries: [] });
  assert.equal(isStruct(buf), false);
  // no validation of nested contents; null and primitives are false
  assert.equal(callUnknown(isStruct, { kind: 'struct' }), true);
  assert.equal(callUnknown(isRecord, { kind: 'record' }), true);
  assert.equal(callUnknown(isSymbol, { kind: 'symbol', name: 5 }), true);
  assert.equal(callUnknown(isSymbol, { kind: 'symbol', name: 5 }, 'x'), false);
  assert.equal(callUnknown(isRecord, null), false);
  assert.equal(callUnknown(isSymbol, undefined), false);
  assert.equal(callUnknown(isStruct, 'struct'), false);
  assert.equal(callUnknown(isList, { length: 0 }), false);
  // decoded values
  const d = decode(ascii('[10\'op:deliver{}<t>]'));
  assert.ok(isList(d));
  if (isList(d)) {
    const [a, b, c] = d;
    assert.ok(a !== undefined && isSymbol(a, 'op:deliver'));
    assert.ok(b !== undefined && isStruct(b));
    assert.ok(c !== undefined && isRecord(c));
  }
});
