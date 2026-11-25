// Tables C and H; SYRUP-HELP-1 .. 5, SYRUP-ERR-1.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SyrupError, compareBytes, decode, isList, isRecord, isStruct, isSymbol, record, struct, symbol } from '../index.ts';
import type { SyrupValue } from '../index.ts';
import { C } from './vectors.ts';
import { Prng, hex, refCompare } from './util.ts';

// ---------------------------------------------------------------------------
// C — compareBytes

for (const c of C) {
  test(`SYRUP-HELP-1: ${c.id} compareBytes`, () => {
    assert.ok(Object.is(compareBytes(c.a(), c.b()), c.result));
  });
}

test('SYRUP-HELP-1: compareBytes agrees with an independent reference and is antisymmetric (random views)', () => {
  const rng = new Prng(11);
  for (let i = 0; i < 3000; i++) {
    const la = rng.int(6);
    const lb = rng.int(6);
    const alphabet = rng.bool() ? [0, 1, 0x7f, 0x80, 0xff] : [0, 1];
    const backA = new Uint8Array(la + 4).map(() => rng.pick(alphabet));
    const backB = rng.bool() ? backA : new Uint8Array(lb + 4).map(() => rng.pick(alphabet));
    const oa = rng.int(3);
    const ob = rng.int(3);
    const a = backA.subarray(oa, Math.min(backA.length, oa + la));
    const b = backB.subarray(ob, Math.min(backB.length, ob + lb));
    const want = refCompare(a, b);
    const got = compareBytes(a, b);
    assert.ok(Object.is(got, want), `${String(a)} vs ${String(b)}: ${got} != ${want}`);
    assert.ok(Object.is(compareBytes(b, a), want === 0 ? 0 : -want), 'antisymmetric');
  }
  // only bytes inside the view count
  const back = hex('ff0102ff');
  assert.equal(compareBytes(back.subarray(1, 3), hex('0102')), 0);
  assert.equal(compareBytes(back.subarray(1, 3), back.subarray(1, 4)), -1);
  assert.equal(compareBytes(Buffer.from([1, 2]), hex('0102')), 0);
  // does not mutate
  const x = hex('0102');
  compareBytes(x, hex('0103'));
  assert.deepStrictEqual([...x], [1, 2]);
});

// ---------------------------------------------------------------------------
// H — helpers

test('SYRUP-HELP-5: H1 isSymbol true cases', () => {
  assert.equal(isSymbol(symbol('a')), true);
  assert.equal(isSymbol(symbol('a'), 'a'), true);
  assert.equal(isSymbol(symbol('a'), undefined), true);
});

test('SYRUP-HELP-5: H2 isSymbol false cases', () => {
  assert.equal(isSymbol(symbol('a'), 'b'), false);
  assert.equal(isSymbol('a'), false);
  assert.equal(isSymbol(hex('00')), false);
  assert.equal(isSymbol(struct([])), false);
});

test('SYRUP-HELP-5: H3 isList / isStruct / isRecord true cases', () => {
  assert.equal(isList([]), true);
  assert.equal(isStruct(struct([])), true);
  assert.equal(isRecord(record(1n)), true);
});

test('SYRUP-HELP-5: H4 isList / isStruct / isRecord false cases', () => {
  assert.equal(isList(hex('00')), false);
  assert.equal(isStruct([]), false);
  assert.equal(isRecord(symbol('record')), false);
  assert.equal(isStruct(1n), false);
});

test('SYRUP-HELP-2, SYRUP-HELP-3, SYRUP-HELP-4, SYRUP-TYPE-2: H5 helper results have prototype Object.prototype', () => {
  for (const x of [symbol('a'), struct([]), record(1n)]) assert.equal(Object.getPrototypeOf(x), Object.prototype);
});

test('SYRUP-HELP-2, SYRUP-HELP-3, SYRUP-HELP-4, SYRUP-TYPE-2: H6 helper results have exactly these keys, in order', () => {
  assert.deepStrictEqual(Object.keys(symbol('a')), ['kind', 'name']);
  assert.deepStrictEqual(Object.keys(struct([])), ['kind', 'entries']);
  assert.deepStrictEqual(Object.keys(record(1n)), ['kind', 'label', 'fields']);
});

test('SYRUP-HELP-3, SYRUP-TYPE-3: H7 struct copies each entry pair into a new frozen plain array', () => {
  const p = ['a', 1n] as const;
  const s = struct([p]);
  const e0 = s.entries[0];
  assert.ok(e0 !== undefined);
  assert.ok(e0 !== p);
  assert.ok(Object.isFrozen(e0));
  assert.equal(Object.getPrototypeOf(e0), Array.prototype);
  assert.equal(e0[0], 'a');
});

test('SYRUP-HELP-4, SYRUP-TYPE-3: H8 record without fields has a frozen empty fields array', () => {
  for (const r of [record(1n), record(1n, undefined)]) {
    assert.ok(Array.isArray(r.fields));
    assert.equal(r.fields.length, 0);
    assert.ok(Object.isFrozen(r.fields));
    assert.equal(Object.getPrototypeOf(r.fields), Array.prototype);
  }
  assert.ok(record(1n).fields !== record(1n).fields, 'a new empty array each time');
});

test('SYRUP-HELP-4: H9 record copies fields', () => {
  const f: SyrupValue[] = [1n];
  const r = record(0n, f);
  f.push(2n);
  assert.deepStrictEqual([...r.fields], [1n]);
  assert.ok(r.fields !== f);
  assert.ok(!Object.isFrozen(f), 'the argument is not frozen (no function mutates its arguments)');
});

test('SYRUP-HELP-2: H10 symbol does not validate its name', () => {
  assert.equal(symbol('\uD800').name, '\uD800');
});

test('SYRUP-ERR-1: H11 SyrupError constructor fields', () => {
  const e = new SyrupError('TRUNCATED', 'm', 3);
  assert.equal(e.name, 'SyrupError');
  assert.equal(e.code, 'TRUNCATED');
  assert.equal(e.message, 'm');
  assert.equal(e.offset, 3);
  assert.ok(e instanceof Error);
  assert.ok(e instanceof SyrupError);
});

test('SYRUP-ERR-1: H12 offset is undefined when omitted', () => {
  assert.equal(new SyrupError('INVALID_VALUE', 'm').offset, undefined);
});

// ---------------------------------------------------------------------------

test('SYRUP-ERR-1: thrown decode errors are SyrupError instances named SyrupError', () => {
  let caught: unknown;
  try {
    decode(hex('78'));
  } catch (e) {
    caught = e;
  }
  assert.ok(caught instanceof SyrupError);
  assert.ok(caught instanceof Error);
  assert.equal(caught.name, 'SyrupError');
  assert.equal(Object.getPrototypeOf(SyrupError.prototype), Error.prototype);
  const e2 = new SyrupError('LIMIT_SIZE', '', 0);
  assert.equal(e2.offset, 0);
  assert.equal(e2.message, '');
});

test('SYRUP-HELP-2, SYRUP-TYPE-3: symbol returns a new frozen object each call', () => {
  const a = symbol('x');
  const b = symbol('x');
  assert.ok(a !== b);
  assert.ok(Object.isFrozen(a));
  assert.equal(a.kind, 'symbol');
  assert.equal(a.name, 'x');
  assert.equal(symbol('').name, '');
});

test('SYRUP-HELP-3, SYRUP-TYPE-3: struct neither sorts nor deduplicates, copies the entries array and freezes everything new', () => {
  const p1: [SyrupValue, SyrupValue] = ['b', 1n];
  const p2: [SyrupValue, SyrupValue] = ['a', 2n];
  const p3: [SyrupValue, SyrupValue] = ['a', 2n];
  const given = [p1, p2, p3];
  const s = struct(given);
  assert.equal(s.kind, 'struct');
  assert.ok(Object.isFrozen(s));
  assert.ok(Object.isFrozen(s.entries));
  assert.ok(s.entries !== given);
  assert.equal(Object.getPrototypeOf(s.entries), Array.prototype);
  assert.deepStrictEqual(
    s.entries.map((e) => [e[0], e[1]]),
    [['b', 1n], ['a', 2n], ['a', 2n]],
  );
  for (const e of s.entries) {
    assert.ok(Object.isFrozen(e));
    assert.equal(e.length, 2);
    assert.equal(Object.getPrototypeOf(e), Array.prototype);
  }
  given.push(['c', 3n]);
  assert.equal(s.entries.length, 3);
  assert.ok(!Object.isFrozen(given) && !Object.isFrozen(p1), 'arguments are not mutated');
  // keys and values are not copied: the same references
  const k = [1n];
  const st = struct([[k, k]]);
  assert.ok(st.entries[0]?.[0] === k && st.entries[0]?.[1] === k);
  // two structs from the same input are distinct
  assert.ok(struct([]) !== struct([]));
  assert.ok(struct([]).entries !== struct([]).entries);
});

test('SYRUP-HELP-4, SYRUP-TYPE-3: record is a new frozen object with the label as given', () => {
  const label = [1n];
  const r = record(label, ['x']);
  assert.equal(r.kind, 'record');
  assert.ok(r.label === label);
  assert.ok(Object.isFrozen(r));
  assert.ok(Object.isFrozen(r.fields));
  assert.deepStrictEqual([...r.fields], ['x']);
  assert.ok(!Object.isFrozen(label));
});

test('SYRUP-HELP-5: is* follow typeof/Array.isArray/Uint8Array/kind exactly, without validating contents', () => {
  const literalSym: SyrupValue = { kind: 'symbol', name: 'n' };
  const literalStruct: SyrupValue = { kind: 'struct', entries: [] };
  const literalRecord: SyrupValue = { kind: 'record', label: 1n, fields: [] };
  assert.equal(isSymbol(literalSym), true);
  assert.equal(isSymbol(literalSym, 'n'), true);
  assert.equal(isSymbol(literalSym, 'm'), false);
  assert.equal(isStruct(literalStruct), true);
  assert.equal(isRecord(literalRecord), true);
  // no nested validation
  assert.equal(isSymbol(symbol('\uD800')), true);
  assert.equal(isStruct(struct([['a', 1n], ['a', 1n]])), true);
  // arrays and Uint8Arrays carrying a kind property are not tagged objects; isList follows Array.isArray
  const arr: SyrupValue = Object.assign([1n], { kind: 'symbol', name: 'a' });
  const u8: SyrupValue = Object.assign(hex('01'), { kind: 'struct', entries: [] });
  assert.equal(isSymbol(arr), false);
  assert.equal(isSymbol(arr, 'a'), false);
  assert.equal(isList(arr), true);
  assert.equal(isStruct(u8), false);
  assert.equal(isList(u8), false);
  // inherited kind counts (ordinary property access)
  const inh: SyrupValue = Object.create(symbol('q'));
  assert.equal(isSymbol(inh), true);
  assert.equal(isSymbol(inh, 'q'), true);
  // every scalar type is not tagged, not a list
  const scalars: SyrupValue[] = [true, false, 0n, 1.5, NaN, '', 'symbol', hex(''), Buffer.from('x')];
  for (const v of scalars) {
    assert.equal(isSymbol(v), false);
    assert.equal(isStruct(v), false);
    assert.equal(isRecord(v), false);
    assert.equal(isList(v), false);
  }
  // each kind is exclusive
  assert.equal(isRecord(struct([])), false);
  assert.equal(isStruct(record(1n)), false);
  assert.equal(isSymbol(record(1n)), false);
  assert.equal(isList(struct([])), false);
  // the narrowed type is usable
  const v: SyrupValue = record(symbol('op:deliver'), [1n]);
  assert.ok(isRecord(v) && isSymbol(v.label, 'op:deliver'));
  // decoded values too
  const d = decode(hex('3c3127613e'));
  assert.ok(isRecord(d) && isSymbol(d.label, 'a'));
});
