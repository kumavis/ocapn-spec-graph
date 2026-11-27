// Descriptor traversal (MSG-WALK-*): requirement tests and reference property tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { collectDescriptors, mapDescriptors, MessageError, opToSyrup } from '../index.ts';
import type { Descriptor, OpFlush } from '../index.ts';

function isFlushOp(x: unknown): x is OpFlush {
  return typeof x === 'object' && x !== null && 'type' in x && x.type === 'op:flush';
}
import { Rng, genDesc, genValue, mutateBase, genOp } from './gen.ts';
import { attempt, refCollect, refRebuild, refDescToSyrup, DESC_LABELS } from './ref.ts';
import { throwsMsg, compareWithRef, checkTypeShape, noThrow } from './helpers.ts';
import { hexOf } from './notation.ts';

/** Random value with valid and malformed descriptor occurrences in lists, structs, labels. */
function genWalkValue(r: Rng, depth: number): SyrupValue {
  if (depth <= 0 || r.bool(0.25)) {
    const c = r.int(10);
    if (c < 3) {
      const d = refDescToSyrup(genDesc(r));
      return r.bool(0.08) ? mutateBase(r, d) : d;
    }
    return genValue(r, 0);
  }
  const c = r.int(4);
  const kids = (): SyrupValue[] => {
    const n = r.int(4);
    const out: SyrupValue[] = [];
    for (let i = 0; i < n; i++) out.push(genWalkValue(r, depth - 1));
    return out;
  };
  if (c === 0 || c === 1) return kids();
  if (c === 2) {
    const n = r.int(3);
    const es: (readonly [SyrupValue, SyrupValue])[] = [];
    for (let i = 0; i < n; i++) es.push([genWalkValue(r, depth - 1), genWalkValue(r, depth - 1)]);
    return S.struct(es);
  }
  const label = r.bool(0.7) ? S.symbol(r.pick(['x', 'desc:error', 'desc:Export', 'ocapn-peer'])) : genWalkValue(r, depth - 1);
  return S.record(label, kids());
}

function sameLeavesNewContainers(got: SyrupValue, orig: SyrupValue, reps: Map<number, SyrupValue>, idx: { i: number }, label: string): void {
  const isOcc = S.isRecord(orig) && typeof orig.label === 'symbol' && DESC_LABELS.includes(Symbol.keyFor(orig.label) ?? '');
  if (isOcc) {
    assert.equal(got, reps.get(idx.i), `${label}: replaced by fn's value`);
    idx.i++;
    return;
  }
  if (S.isList(orig)) {
    assert.ok(Array.isArray(got) && got !== orig && Object.isFrozen(got), `${label}: new frozen list`);
    assert.ok(S.isList(got));
    orig.forEach((c, i) => sameLeavesNewContainers(got[i] ?? false, c, reps, idx, label));
  } else if (S.isStruct(orig)) {
    assert.ok(S.isStruct(got) && got !== orig, `${label}: new struct`);
    orig.entries.forEach(([k, v], i) => {
      const e = got.entries[i];
      assert.ok(e !== undefined);
      sameLeavesNewContainers(e[0], k, reps, idx, label);
      sameLeavesNewContainers(e[1], v, reps, idx, label);
    });
  } else if (S.isRecord(orig)) {
    assert.ok(S.isRecord(got) && got !== orig, `${label}: new record`);
    sameLeavesNewContainers(got.label, orig.label, reps, idx, label);
    orig.fields.forEach((f, i) => sameLeavesNewContainers(got.fields[i] ?? false, f, reps, idx, label));
  } else {
    assert.ok(Object.is(got, orig), `${label}: leaf kept by identity`);
  }
}

test('MSG-WALK-1, MSG-WALK-2, MSG-WALK-3, MSG-WALK-4, MSG-WALK-5: random values agree with the reference walk', () => {
  const r = new Rng(1234);
  let ok = 0;
  let bad = 0;
  for (let i = 0; i < 1500; i++) {
    const v = genWalkValue(r, r.range(1, 6));
    const md = r.bool(0.7) ? undefined : r.range(0, 7);
    const opts = md === undefined ? undefined : { maxDepth: md };
    const ref = attempt(() => refCollect(v, md ?? 128));
    const got = compareWithRef(() => collectDescriptors(v, opts), ref, `collect ${i}`);
    const calls: [Descriptor, number][] = [];
    const reps = new Map<number, SyrupValue>();
    const mapped = compareWithRef(() => mapDescriptors(v, (d, k) => {
      calls.push([d, k]);
      const rep = S.symbol(`rep-${i}-${k}`);
      reps.set(k, rep);
      return rep;
    }, opts), ref, `map ${i}`);
    if (!ref.ok) {
      bad++;
      assert.equal(calls.length, 0, `${i}: fn never called on a failing walk`);
      continue;
    }
    ok++;
    assert.deepStrictEqual(got, ref.value, `collect ${i}`);
    assert.ok(Array.isArray(got) && Object.isFrozen(got), 'frozen result');
    if (Array.isArray(got)) for (const d of got) checkTypeShape(d, `collect ${i}`);
    assert.deepStrictEqual(calls.map((c) => c[1]), ref.value.map((_x, k) => k), `fn indexes ${i}`);
    assert.deepStrictEqual(calls.map((c) => c[0]), ref.value, `fn args ${i}`);
    for (const [d] of calls) checkTypeShape(d, `fn arg ${i}`);
    const want = refRebuild(v, ref.value.map((_x, k) => reps.get(k) ?? false));
    assert.deepStrictEqual(mapped, want, `map ${i}`);
    // narrow: mapped came from mapDescriptors, a SyrupValue
    sameLeavesNewContainers(mapped as SyrupValue, v, reps, { i: 0 }, `map ${i}`);
  }
  assert.ok(ok > 300 && bad > 100, `ok ${ok} bad ${bad}`);
});

test('MSG-WALK-1: pre-order: record label before fields, struct key before value, lists by index', () => {
  const e = (n: bigint): SyrupValue => S.record(S.symbol('desc:export'), [n]);
  const v: SyrupValue = [
    S.record(e(0n), [e(1n), [e(2n)]]),
    S.struct([[e(3n), e(4n)], [[e(5n)], S.record(S.symbol('x'), [e(6n)])]]),
    e(7n),
  ];
  const got = collectDescriptors(v).map((d) => (d.type === 'desc:export' ? d.position : -1));
  assert.deepStrictEqual(got, [0, 1, 2, 3, 4, 5, 6, 7]);
  const order: number[] = [];
  mapDescriptors(v, (d, i) => { order.push(i, d.type === 'desc:export' ? d.position : -1); return 0n; });
  assert.deepStrictEqual(order, [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]);
});

test('MSG-WALK-2: shared subvalues count once per occurrence; envelope contents are not occurrences', () => {
  const d = S.record(S.symbol('desc:answer'), [9n]);
  const inner = [d, d];
  assert.equal(collectDescriptors([inner, inner, d]).length, 5);
  const env = S.decode(hexOf('DE20'));
  const c = collectDescriptors([env]);
  assert.equal(c.length, 1);
  assert.equal(c[0]?.type, 'desc:sig-envelope');
  // a handoff-give or receive outside an envelope is an occurrence
  assert.deepStrictEqual(collectDescriptors([S.decode(hexOf('DE14'))]).map((x) => x.type), ['desc:handoff-give']);
  // other symbols and String labels are ordinary containers
  assert.equal(collectDescriptors(S.record('desc:answer', [d])).length, 1);
  assert.equal(collectDescriptors(S.record(S.symbol('desc:answer '), [d])).length, 1);
  assert.equal(collectDescriptors(S.record(Symbol('desc:answer'), [d])).length, 1);
});

test('MSG-WALK-3: depth check at containers only; first failure in walk order', () => {
  for (let md = 0; md <= 6; md++) {
    let v: SyrupValue = 1n;
    for (let k = 0; k < md; k++) v = [v];
    assert.deepStrictEqual(collectDescriptors(v, { maxDepth: md }), [], `leaf below ${md} lists`);
    throwsMsg(() => collectDescriptors([v], { maxDepth: md }), 'TOO_DEEP');
    // a descriptor at depth md is checked for depth first
    let w: SyrupValue = S.record(S.symbol('desc:export'), [1n]);
    for (let k = 1; k < md; k++) w = [w];
    if (md >= 1) assert.equal(collectDescriptors(w, { maxDepth: md }).length, 1);
    const bad: SyrupValue = md >= 1 ? (() => {
      let b: SyrupValue = S.record(S.symbol('desc:export'), [-1n]);
      for (let k = 1; k < md + 1; k++) b = [b];
      return b;
    })() : [];
    throwsMsg(() => collectDescriptors(bad, { maxDepth: md }), 'TOO_DEEP');
  }
  const badDesc = S.record(S.symbol('desc:export'), ['x']);
  throwsMsg(() => collectDescriptors([badDesc, [[[]]]], { maxDepth: 3 }), 'BAD_FIELD_TYPE');
  throwsMsg(() => collectDescriptors([[[[]]], badDesc], { maxDepth: 3 }), 'TOO_DEEP');
  // a struct key that is a malformed descriptor fails the walk
  throwsMsg(() => collectDescriptors(S.struct([[S.record(S.symbol('desc:sig-envelope'), []), 1n]])), 'WRONG_ARITY');
  // errors are MessageErrors
  assert.throws(() => collectDescriptors([S.record(S.symbol('desc:handoff-give'), [])]), MessageError);
});

test('MSG-WALK-5: fn throws stop the calls; fn results are neither validated nor walked; options first', () => {
  const e = (n: bigint): SyrupValue => S.record(S.symbol('desc:export'), [n]);
  const X = new Error('x');
  let n = 0;
  assert.throws(() => mapDescriptors([e(1n), e(2n), e(3n)], () => { n++; if (n === 2) throw X; return 0n; }), (err: unknown) => err === X);
  assert.equal(n, 2);
  const bogus = S.record(S.symbol('desc:export'), [-5n]);
  const out = mapDescriptors([e(1n)], () => bogus);
  assert.ok(S.isList(out) && out[0] === bogus);
  let called = false;
  assert.throws(() => mapDescriptors([e(1n)], () => { called = true; return 0n; }, { maxDepth: 1001 }), RangeError);
  assert.throws(() => mapDescriptors([e(1n)], () => { called = true; return 0n; }, { maxDepth: -1 }), RangeError);
  assert.equal(called, false);
  // a leaf value is returned as itself
  const b = new Uint8Array(3);
  assert.equal(mapDescriptors(b, () => 0n), b);
  // an occurrence at top level is replaced
  assert.equal(mapDescriptors(e(4n), () => 'r'), 'r');
});

test('MSG-OPT-1: traversal options', () => {
  const bads: unknown[] = [-1, 1001, 1.5, NaN, Infinity, '1', 1n, null, true, {}];
  for (const b of bads) {
    // narrow: deliberately invalid option values (inside the contract: RangeError)
    const o = { maxDepth: b as number };
    assert.throws(() => collectDescriptors(1n, o), (e: unknown) => e instanceof RangeError && !(e instanceof MessageError), String(b));
    assert.throws(() => mapDescriptors(1n, () => 0n, o), (e: unknown) => e instanceof RangeError, String(b));
  }
  assert.deepStrictEqual(collectDescriptors(1n, { maxDepth: -0 }), []);
  throwsMsg(() => collectDescriptors([], { maxDepth: -0 }), 'TOO_DEEP');
  assert.deepStrictEqual(collectDescriptors([], { maxDepth: 1000 }), []);
  assert.deepStrictEqual(collectDescriptors([], {}), []);
  const unknownProps = { maxDepth: 1, foo: 'bar' };
  assert.deepStrictEqual(collectDescriptors([], unknownProps), []);
  // default 128
  let v: SyrupValue = [];
  for (let i = 1; i < 128; i++) v = [v];
  assert.deepStrictEqual(collectDescriptors(v), []);
  const undef: unknown = { maxDepth: undefined };
  // narrow: an explicit undefined property means the default (MSG-OPT-1)
  assert.deepStrictEqual(collectDescriptors(v, undef as { maxDepth?: number }), []);
  throwsMsg(() => collectDescriptors([v]), 'TOO_DEEP');
  throwsMsg(() => mapDescriptors([v], () => 0n), 'TOO_DEEP');
});

test('MSG-WALK-6: 1000 levels without stack overflow, in both functions', () => {
  let v: SyrupValue = S.record(S.symbol('desc:export'), [1n]);
  for (let i = 1; i < 1000; i++) v = [v];
  assert.equal(collectDescriptors(v, { maxDepth: 1000 }).length, 1);
  const m = mapDescriptors(v, () => 'leaf', { maxDepth: 1000 });
  let x: SyrupValue = m;
  let depth = 1;
  while (S.isList(x)) { x = x[0] ?? false; depth++; }
  assert.equal(x, 'leaf');
  assert.equal(depth, 1000);
  throwsMsg(() => collectDescriptors([v], { maxDepth: 1000 }), 'TOO_DEEP');
  throwsMsg(() => mapDescriptors([v], () => 0n, { maxDepth: 1000 }), 'TOO_DEEP');
  // nested structs and records too
  let s: SyrupValue = 1n;
  for (let i = 0; i < 1000; i++) s = i % 2 === 0 ? S.struct([[s, 1n]]) : S.record(s, [S.record(S.symbol('desc:answer'), [2n])]);
  assert.equal(collectDescriptors(s, { maxDepth: 1000 }).length, 500);
  assert.ok(mapDescriptors(s, () => 0n, { maxDepth: 1000 }) !== s);
});

test('MSG-REC-1, MSG-WALK-2, MSG-WALK-4, MSG-WALK-5: an encoded op:flush is an ordinary container; its `to` and `confirm` are two occurrences', () => {
  const r = new Rng(2775);
  for (let i = 0; i < 200; i++) {
    const x = genOp(r, 'op:flush');
    assert.ok(isFlushOp(x));
    const flush = noThrow(() => opToSyrup(x), `opToSyrup ${i}`);
    const v: SyrupValue = r.bool() ? flush : [S.symbol('m'), flush, S.struct([[flush, flush]])];
    const k = v === flush ? 1 : 3;
    const want = Array.from({ length: k }, () => [x['to'], x['confirm']]).flat();
    const got = compareWithRef(() => collectDescriptors(v), { ok: true, value: want }, `collect ${i}`);
    assert.deepStrictEqual(got, want, `collect ${i}`);
    assert.deepStrictEqual(refCollect(v), want, 'reference agrees');
    if (Array.isArray(got)) for (const d of got) checkTypeShape(d, `collect ${i}`);
    const mapped = compareWithRef(() => mapDescriptors(v, (_d, j) => BigInt(j)), { ok: true, value: undefined }, `map ${i}`);
    assert.deepStrictEqual(mapped, refRebuild(v, want.map((_d, j) => BigInt(j))), `map ${i}`);
  }
});
