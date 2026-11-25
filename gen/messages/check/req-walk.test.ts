// Targeted checks of the descriptor traversal (MSG-WALK-*) and its options (MSG-OPT-1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symbol, struct, record, isStruct, isRecord } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { peerToSyrup } from '../../locators/index.ts';
import { collectDescriptors, mapDescriptors, descToSyrup, MessageError } from '../index.ts';
import type { Descriptor } from '../index.ts';
import { DE13, DE16, DE19, DE20, LOC_T } from './vectors.ts';
import { assertMsgError, assertTypedShape, callUnknown, catchError } from './util.ts';

const exp = (n: bigint): SyrupValue => record(symbol('desc:export'), [n]);
const ans = (n: bigint): SyrupValue => record(symbol('desc:answer'), [n]);
function nest(depth: number, inner: SyrupValue = []): SyrupValue {
  // a value whose outermost list has depth 1 and whose innermost `inner` has depth `depth`
  let v: SyrupValue = inner;
  for (let i = 1; i < depth; i++) v = [v];
  return v;
}
const posOf = (d: Descriptor): number => ('position' in d ? d.position : -1);

test('MSG-OPT-1: traversal options: non-objects, non-integers and out-of-range values are RangeError', () => {
  const bad: unknown[] = [null, 5, 'x', true, 1n, () => ({}), Symbol('s')];
  for (const o of bad) {
    const e = catchError(() => callUnknown(collectDescriptors, [], o));
    assert.ok(e instanceof RangeError && !(e instanceof MessageError), String(o));
    const e2 = catchError(() => callUnknown(mapDescriptors, [], () => 0n, o));
    assert.ok(e2 instanceof RangeError && !(e2 instanceof MessageError));
  }
  for (const m of [NaN, Infinity, -Infinity, 0.5, -1, 1001, 2 ** 53, '1', 1n, null, true, [1]]) {
    const e = catchError(() => callUnknown(collectDescriptors, 1n, { maxDepth: m }));
    assert.ok(e instanceof RangeError && !(e instanceof MessageError), `maxDepth ${String(m)}`);
  }
});
test('MSG-OPT-1: traversal options: -0 means 0, 0 and 1000 are valid, unknown properties ignored, arrays are objects', () => {
  assertMsgError(() => collectDescriptors([], { maxDepth: -0 }), 'TOO_DEEP');
  assert.deepStrictEqual(collectDescriptors(1n, { maxDepth: -0 }), []);
  assert.deepStrictEqual(collectDescriptors(1n, { maxDepth: 0 }), []);
  assert.deepStrictEqual(collectDescriptors([], { maxDepth: 1000 }), []);
  assert.deepStrictEqual(callUnknown(collectDescriptors, [exp(1n)], { foo: 'bar', maxdepth: 0 }), [{ type: 'desc:export', position: 1 }]);
  assert.deepStrictEqual(callUnknown(collectDescriptors, [exp(1n)], []), [{ type: 'desc:export', position: 1 }]);
  assert.deepStrictEqual(callUnknown(collectDescriptors, [exp(1n)], undefined), [{ type: 'desc:export', position: 1 }]);
});
test('MSG-OPT-1: the default maxDepth is 128', () => {
  assert.deepStrictEqual(collectDescriptors(nest(128)), []);
  assertMsgError(() => collectDescriptors(nest(129)), 'TOO_DEEP');
  assert.deepStrictEqual(mapDescriptors(nest(127, [exp(1n)]), () => 0n), nest(127, [0n]));
  assertMsgError(() => mapDescriptors(nest(128, [exp(1n)]), () => 0n), 'TOO_DEEP');
});
test('MSG-OPT-1: options are validated before anything else (fn never called)', () => {
  let calls = 0;
  const e = catchError(() => mapDescriptors([exp(1n), exp(-1n)], () => { calls++; return 0n; }, { maxDepth: 2000 }));
  assert.ok(e instanceof RangeError && !(e instanceof MessageError));
  assert.equal(calls, 0);
});

test('MSG-WALK-1: pre-order: list elements by index, struct key then value, record label then fields', () => {
  const v = [
    struct([[exp(1n), exp(2n)], [ans(3n), [exp(4n)]]]),
    record(exp(5n), [exp(6n), [exp(7n)], record(record(symbol('x'), [exp(8n)]), [exp(9n)])]),
    exp(10n),
  ];
  assert.deepStrictEqual(collectDescriptors(v).map(posOf), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});
test('MSG-WALK-1: depth: value has depth 1, children parent + 1, through lists, structs and records alike', () => {
  const v = struct([['k', record(symbol('r'), [[exp(1n)]])]]); // struct 1, record 2, list 3, exp 4
  assertMsgError(() => collectDescriptors(v, { maxDepth: 3 }), 'TOO_DEEP');
  assert.equal(collectDescriptors(v, { maxDepth: 4 }).length, 1);
  const w = record(struct([[exp(1n), 1n]]), []); // record 1, struct 2 (label), exp 3 (key)
  assertMsgError(() => collectDescriptors(w, { maxDepth: 2 }), 'TOO_DEEP');
  assert.equal(collectDescriptors(w, { maxDepth: 3 }).length, 1);
});
test('MSG-WALK-2: only Symbol labels naming one of the seven descriptors are occurrences', () => {
  const others = [
    record('desc:export', [1n]), record(symbol('desc:Export'), [1n]), record(symbol('desc:error'), ['x']),
    record(symbol('desc:export '), [1n]), record(symbol('op:abort'), ['x']), record(symbol('ocapn-peer'), [symbol('tcp'), 'a', false]),
    symbol('desc:export'), 'desc:export', 1n, 1.5, true, new Uint8Array([1]),
  ];
  assert.deepStrictEqual(collectDescriptors(others), []);
  // ordinary records are containers: their contents are walked
  assert.deepStrictEqual(collectDescriptors(record(symbol('ocapn-peer'), [exp(1n)])).map(posOf), [1]);
  assert.deepStrictEqual(collectDescriptors(record(symbol('op:deliver-only'), [exp(1n), [ans(2n)]])).map(posOf), [1, 2]);
});
test('MSG-WALK-2: every occurrence counts, shared subvalues once per occurrence; envelope contents are not walked', () => {
  const shared = exp(4n);
  const inner = [shared, shared];
  assert.deepStrictEqual(collectDescriptors([inner, inner, shared]).map(posOf), [4, 4, 4, 4, 4]);
  const env = descToSyrup(DE20); // envelope over a receive over an envelope over a give
  const c = collectDescriptors([env]);
  assert.equal(c.length, 1);
  assert.deepStrictEqual(c[0], DE20);
  const recv = descToSyrup(DE16);
  assert.deepStrictEqual(collectDescriptors([recv, descToSyrup(DE13)]), [DE16, DE13]);
  // a descriptor in label position and as a struct key is an occurrence
  assert.deepStrictEqual(collectDescriptors(struct([[exp(1n), 'v']])).map(posOf), [1]);
});
test('MSG-WALK-3: depth is checked before parsing; leaves are never depth-checked; descriptor contents are not walked', () => {
  // a malformed descriptor beyond maxDepth: TOO_DEEP, not its shape error
  assertMsgError(() => collectDescriptors([[record(symbol('desc:export'), [])]], { maxDepth: 2 }), 'TOO_DEEP');
  // the first failure in walk order wins
  assertMsgError(() => collectDescriptors([exp(-1n), [[[]]]], { maxDepth: 2 }), 'OUT_OF_RANGE');
  assertMsgError(() => collectDescriptors([[[[]]], exp(-1n)], { maxDepth: 2 }), 'TOO_DEEP');
  assertMsgError(() => collectDescriptors([record(symbol('desc:answer'), [1n, 2n]), record(symbol('desc:export'), ['x'])]), 'WRONG_ARITY');
  // leaves below maxDepth are fine
  assert.deepStrictEqual(collectDescriptors([[1n, 'x', new Uint8Array(1)]], { maxDepth: 2 }), []);
  // a give at the depth limit: its nested peer record is not walked or depth-checked
  assert.deepStrictEqual(collectDescriptors([descToSyrup(DE19)], { maxDepth: 2 }), [DE19]);
  assert.deepStrictEqual(collectDescriptors(descToSyrup(DE20), { maxDepth: 1 }), [DE20]);
  // a top-level descriptor with maxDepth 0 is a container beyond the limit
  assertMsgError(() => collectDescriptors(exp(1n), { maxDepth: 0 }), 'TOO_DEEP');
  // malformed descriptors are never data
  for (const bad of [record(symbol('desc:export'), [1.0]), record(symbol('desc:handoff-give'), []), record(symbol('desc:sig-envelope'), [exp(1n), new Uint8Array(64)])]) {
    const e = catchError(() => collectDescriptors(['ok', bad]));
    assert.ok(e instanceof MessageError);
  }
  const e = catchError(() => collectDescriptors([record(symbol('desc:handoff-give'), [new Uint8Array(32), 'tcp://x', new Uint8Array(32), new Uint8Array(32), new Uint8Array(0)])]));
  assert.ok(e instanceof MessageError && e.code === 'BAD_LOCATOR');
});
test('MSG-WALK-4: collectDescriptors returns a new frozen array of typed descriptors meeting MSG-TYPE-1', () => {
  const v = [descToSyrup(DE20), exp(3n), descToSyrup(DE13)];
  const a = collectDescriptors(v);
  const b = collectDescriptors(v);
  assert.notEqual(a, b);
  assert.ok(Object.isFrozen(a));
  assert.equal(Object.getPrototypeOf(a), Array.prototype);
  for (const d of a) assertTypedShape(d);
  assert.notEqual(a[0], b[0]);
  assert.notEqual(collectDescriptors([]), collectDescriptors([]));
});
test('MSG-WALK-5: the whole walk is checked before the first fn call', () => {
  let calls = 0;
  assertMsgError(() => mapDescriptors([exp(1n), exp(2n), [[[exp(3n)]]]], () => { calls++; return 0n; }, { maxDepth: 3 }), 'TOO_DEEP');
  assertMsgError(() => mapDescriptors([exp(1n), record(symbol('desc:answer'), [])], () => { calls++; return 0n; }), 'WRONG_ARITY');
  assert.equal(calls, 0);
});
test('MSG-WALK-5: fn is called once per occurrence in walk order with (collect[i], i); its error propagates unchanged', () => {
  const v = [exp(1n), struct([[ans(2n), descToSyrup(DE19)]]), record(exp(3n), [exp(3n)])];
  const expected = collectDescriptors(v);
  const seen: [Descriptor, number][] = [];
  mapDescriptors(v, (d, i) => { seen.push([d, i]); return 0n; });
  assert.deepStrictEqual(seen, expected.map((d, i) => [d, i]));
  const thrown = { not: 'an error' };
  let n = 0;
  const e = catchError(() => mapDescriptors(v, () => { n++; if (n === 3) throw thrown; return 0n; }));
  assert.equal(e, thrown);
  assert.equal(n, 3);
});
test('MSG-WALK-5: occurrences are replaced by fn results, which are neither validated nor walked', () => {
  const ret = record(symbol('desc:export'), [-1n]);
  const r = mapDescriptors([exp(1n), [exp(2n)]], () => ret);
  assert.ok(Array.isArray(r));
  if (!Array.isArray(r)) return;
  assert.equal(r[0], ret);
  const r1: unknown = r[1];
  assert.ok(Array.isArray(r1) && r1[0] === ret);
  assert.equal(mapDescriptors(exp(5n), () => 'top'), 'top');
});
test('MSG-WALK-5: every container is rebuilt (new frozen lists, struct(entries), record(label, fields)); leaves are shared', () => {
  const b = new Uint8Array([1, 2]);
  const s = symbol('s');
  const inner: SyrupValue[] = [b];
  const st = struct([['z', inner], ['a', s]]);
  const rec = record(s, [inner, 'x']);
  const v: SyrupValue[] = [inner, st, rec, 1n, 1.5, true];
  const r = mapDescriptors(v, () => 0n);
  assert.deepStrictEqual(r, v);
  assert.ok(Array.isArray(r) && Object.isFrozen(r) && r !== v);
  if (!Array.isArray(r)) return;
  const r0: unknown = r[0];
  assert.ok(Array.isArray(r0) && r0 !== inner && Object.isFrozen(r0) && r0[0] === b);
  const r1: unknown = r[1];
  assert.ok(typeof r1 === 'object' && r1 !== null && r1 !== st);
  const rs = r[1]!;
  assert.ok(isStruct(rs));
  if (isStruct(rs)) {
    assert.deepStrictEqual(rs.entries.map((e) => e[0]), ['z', 'a']);
    assert.equal(rs.entries[1]![1], s);
    assert.notEqual(rs.entries[0]![1], inner);
  }
  const rr = r[2]!;
  assert.ok(isRecord(rr) && rr !== rec && rr.label === s);
  // empty containers are rebuilt too
  const e: SyrupValue[] = [];
  const re = mapDescriptors(e, () => 0n);
  assert.ok(Array.isArray(re) && re !== e && Object.isFrozen(re));
  // a leaf value is returned as is
  assert.equal(mapDescriptors(b, () => 0n), b);
});
test('MSG-WALK-5: struct entry order is kept and duplicates are not checked', () => {
  const r = mapDescriptors(struct([['b', exp(1n)], ['a', 2n], ['b', 3n]]), (_d, i) => BigInt(100 + i));
  assert.ok(isStruct(r));
  if (isStruct(r)) assert.deepStrictEqual(r.entries, [['b', 100n], ['a', 2n], ['b', 3n]]);
});
test('MSG-WALK-6: 1000 levels with maxDepth 1000 work for both functions; far deeper input is TOO_DEEP, no stack overflow', () => {
  assert.deepStrictEqual(collectDescriptors(nest(999, [exp(7n)]), { maxDepth: 1000 }).map(posOf), [7]);
  assert.deepStrictEqual(mapDescriptors(nest(999, [exp(7n)]), () => 0n, { maxDepth: 1000 }), nest(999, [0n]));
  assertMsgError(() => mapDescriptors(nest(1001), () => 0n, { maxDepth: 1000 }), 'TOO_DEEP');
  let deep: SyrupValue = [];
  for (let i = 0; i < 200000; i++) deep = i % 3 === 0 ? [deep] : i % 3 === 1 ? record(symbol('r'), [deep]) : struct([['k', deep]]);
  const w = deep;
  assertMsgError(() => collectDescriptors(w, { maxDepth: 1000 }), 'TOO_DEEP');
  assertMsgError(() => mapDescriptors(w, () => 0n, { maxDepth: 1000 }), 'TOO_DEEP');
  // mixed containers nested 1000 deep
  let mixed: SyrupValue = exp(1n);
  for (let i = 1; i < 1000; i++) mixed = i % 3 === 0 ? [mixed] : i % 3 === 1 ? record(symbol('r'), [mixed]) : struct([['k', mixed]]);
  assert.equal(collectDescriptors(mixed, { maxDepth: 1000 }).length, 1);
  assert.equal(mapDescriptors(mixed, () => 0n, { maxDepth: 1000 }) === mixed, false);
});
test('MSG-WALK-5: neither function mutates its argument', () => {
  const v: SyrupValue[] = [exp(1n), [ans(2n)], struct([['k', exp(3n)]]), peerToSyrup(LOC_T)];
  const copy = JSON.stringify(v, (_k, x: unknown) => (typeof x === 'bigint' ? `${x}n` : x));
  collectDescriptors(v);
  mapDescriptors(v, () => 0n);
  assert.equal(JSON.stringify(v, (_k, x: unknown) => (typeof x === 'bigint' ? `${x}n` : x)), copy);
});
