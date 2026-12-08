// Checks of values, imports, exports, op:deliver checks and garbage collection
// that the vector rows do not pin (spec/nodes/session.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectDescriptors } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { MAX_VALUE_DEPTH } from '../index.ts';
import type { Value } from '../index.ts';
import {
  setup, established, deliver, listen, gcE, gcA, abortOp, note, dE, dA, dIO, dIP, sym, bytes, err,
  record, symbol, struct, E, A, IO, IP, GIVE, GIVE_TYPED, fetchExport, hand, refAt, nestedLists, nestedSyrup,
  deeplyFrozen, assertThrowsCode,
} from './helpers.ts';
import type { Harness } from './helpers.ts';

/** Runs `prep` on a fresh established session, then `op`, and returns what `op` emitted. */
function after(op: Op, prep: (h: Harness) => void = () => {}): readonly Op[] {
  const h = established();
  prep(h);
  h.run();
  h.take();
  h.rx(op);
  return h.take();
}

const echoAt3 = (h: Harness): void => { h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 3, false)); };

test('SES-VAL-1, SES-VAL-3, SES-EXP-1: every kind of Value is emitted, Refs as descriptors in walk order, other leaves kept', () => {
  const h = established();
  const S = h.S;
  const o1 = S.makeObject(() => 1n);
  const o2 = S.makeObject(() => 2n);
  const p = S.makePromise();
  const args: Value[] = [
    true, false, 1n, 1.5, Number.NaN, -0, 'str', sym('s'), bytes('b'), [1n, [2n, []]],
    { kind: 'struct', entries: [['k', o1]] },
    { kind: 'record', label: sym('r'), fields: [o2, p.promise] },
    GIVE_TYPED, o1, p.resolver,
  ];
  S.send(S.bootstrap(), args);
  const expected: SyrupValue[] = [
    true, false, 1n, 1.5, Number.NaN, -0, 'str', sym('s'), bytes('b'), [1n, [2n, []]],
    struct([['k', IO(1)]]),
    record(sym('r'), [IO(2), IP(3)]),
    GIVE, IO(1), IO(4),
  ];
  assert.deepStrictEqual(h.take(), [deliver(dE(0), expected, false, false)]);
  const q = S.send(S.bootstrap(), [o2, S.makeObject(() => 3n)], { answer: true });
  assert.ok(q);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [IO(2), IO(5)], 0, dIO(6))]);
});

test('SES-VAL-1: a list, struct or record nested to depth MAX_VALUE_DEPTH is carried, one level more is TOO_DEEP', () => {
  const h = established();
  const S = h.S;
  S.send(S.bootstrap(), [nestedLists(MAX_VALUE_DEPTH - 1)]);
  assert.equal(h.take().length, 1);
  assertThrowsCode(() => S.send(S.bootstrap(), [[nestedLists(MAX_VALUE_DEPTH - 1)]]), 'TOO_DEEP');
  assertThrowsCode(() => S.send(S.bootstrap(), [{ kind: 'struct', entries: [['k', nestedLists(MAX_VALUE_DEPTH - 1)]] }]), 'TOO_DEEP');
});

test('SES-VAL-2, SES-IMP-1, SES-IMP-2: received descriptors become Refs; other values are kept and deeply frozen', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  echoAt3(h);
  h.run();
  h.take();
  const got = hand(h, hold, [
    IO(5), IP(6), E(0), E(hold), A(3), GIVE, 'x', 1n, -0, Number.NaN, bytes('b'),
    struct([[sym('k'), IO(5)]]), record(sym('r'), [E(0)]), [[IP(6)]], [],
  ]);
  const r5 = refAt(got, 0);
  const r6 = refAt(got, 1);
  const boot = refAt(got, 2);
  const holdRef = refAt(got, 3);
  const ans = refAt(got, 4);
  assert.equal(r5.type, 'import-object');
  assert.equal(r6.type, 'import-promise');
  assert.equal(boot.type, 'object');
  assert.equal(holdRef.type, 'object');
  assert.equal(ans.type, 'promise');
  assert.deepStrictEqual(got[5], collectDescriptors([GIVE])[0]);
  assert.deepStrictEqual(got.slice(6, 11), ['x', 1n, -0, Number.NaN, bytes('b')]);
  assert.deepStrictEqual(got[11], { kind: 'struct', entries: [[sym('k'), r5]] });
  assert.deepStrictEqual(got[12], { kind: 'record', label: sym('r'), fields: [boot] });
  assert.deepStrictEqual(got[13], [[r6]]);
  assert.deepStrictEqual(got[14], []);
  assert.ok(Object.isFrozen(got), 'the ValueList is frozen');
  assert.ok(deeplyFrozen(got), 'every container handed out is frozen');
  const again = hand(h, hold, [E(0), IO(5), IP(6), A(3), E(hold)]);
  assert.equal(again[0], boot, 'desc:export 0 is always the same Ref');
  assert.equal(again[1], r5);
  assert.equal(again[2], r6);
  assert.equal(again[3], ans);
  assert.equal(again[4], holdRef);
  assert.notEqual(boot, S.bootstrap());
  const s = S.settlement(ans);
  assert.equal(s.state, 'fulfilled');
  assert.ok(s.state === 'fulfilled' && typeof s.value === 'object' && s.value !== null && 'type' in s.value && s.value.type === 'object');
  h.take();
  S.send(S.bootstrap(), [boot, holdRef]);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [IO(0), IO(hold)], false, false)]);
});

test('SES-VAL-3, SES-EXP-3: a value that is not passable allocates no export position', () => {
  const h = established();
  const S = h.S;
  const fresh = S.makeObject(() => 1n);
  const dropper = S.makeObject((args) => {
    const r = refAt(args, 0);
    S.release(r);
    return [fresh, r];
  });
  S.send(S.bootstrap(), [dropper]);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [IO(1)], false, false)]);
  h.rx(deliver(dE(1), [IO(7)], false, dIO(8)));
  h.run();
  assert.deepStrictEqual(h.take(), [gcE([7], [1]), note(8, 'break', err('unpassable value')), gcE([8], [1])]);
  S.send(S.bootstrap(), [fresh]);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [IO(2)], false, false)]);
});

test('SES-VAL-4: fetch returning a Ref of another session breaks the answer with unpassable value', () => {
  const other = established();
  const foreign = other.S.makeObject(() => 1n);
  const h = established({ fetch: () => foreign });
  h.rx(deliver(dE(0), [sym('fetch'), bytes('x')], false, dIO(3)));
  h.run();
  assert.deepStrictEqual(h.take(), [note(3, 'break', err('unpassable value')), gcE([3], [1])]);
});

test('SES-VAL-4, SES-OBJ-1: a handler result containing a foreign Ref or deeper than MAX_VALUE_DEPTH is not used', () => {
  const other = established();
  const foreign = other.S.makeObject(() => 1n);
  const h = established();
  const S = h.S;
  const results: Value[] = [[1n, [foreign]], { kind: 'record', label: sym('r'), fields: [foreign] }, nestedLists(MAX_VALUE_DEPTH + 1)];
  for (const r of results) {
    const o = S.makeObject(() => r);
    const p = S.send(o, [], { answer: true });
    assert.ok(p);
    h.run();
    assert.deepStrictEqual(S.settlement(p), { state: 'broken', reason: err('unpassable value') });
  }
  const ok = S.makeObject(() => nestedLists(MAX_VALUE_DEPTH));
  const p = S.send(ok, [], { answer: true });
  assert.ok(p);
  h.run();
  assert.equal(S.settlement(p).state, 'fulfilled');
  assert.deepStrictEqual(h.take(), []);
});

test('SES-IMP-1, SES-GC-4: position 0 is the peer bootstrap Ref, never counted or removed', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const got = hand(h, hold, [IO(0), [IO(0)]]);
  assert.equal(got[0], S.bootstrap());
  assert.deepStrictEqual(got[1], [S.bootstrap()]);
  assert.equal(S.bootstrap().type, 'import-object');
  S.release(S.bootstrap());
  S.release(S.bootstrap());
  assert.deepStrictEqual(h.take(), []);
  S.send(S.bootstrap(), ['still']);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), ['still'], false, false)]);
  h.rx(listen(dE(hold), dIO(0)));
  assert.deepStrictEqual(h.take(), [note(0, 'fulfill', IO(hold))]);
});

test('SES-IMP-1: a resolver or resolveMe of another kind than the live entry is IMPORT_KIND', () => {
  const prep = (h: Harness): void => { hand(h, fetchExport(h, 'hold'), [IO(5), IP(6)]); };
  assert.deepStrictEqual(after(listen(dE(0), dIP(5)), prep), [abortOp('IMPORT_KIND')]);
  assert.deepStrictEqual(after(deliver(dE(0), [], false, dIO(6)), prep), [abortOp('IMPORT_KIND')]);
  assert.deepStrictEqual(after(deliver(dE(0), [[IO(6)]], false, false), prep), [abortOp('IMPORT_KIND')]);
  assert.deepStrictEqual(after(listen(dE(0), dIO(5)), prep), [note(5, 'fulfill', IO(0))]);
});

test('SES-IMP-2, SES-REL-1: after removal a new occurrence makes a new Ref; the old one stays released', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const a = refAt(hand(h, hold, [IO(5)]), 0);
  const b = refAt(hand(h, hold, [IO(5)]), 0);
  assert.equal(a, b);
  S.release(a);
  assert.deepStrictEqual(h.take(), [gcE([5], [2])]);
  const c = refAt(hand(h, hold, [IO(5)]), 0);
  assert.notEqual(c, a);
  assert.equal(c.type, 'import-object');
  assertThrowsCode(() => S.send(a, []), 'RELEASED');
  assertThrowsCode(() => S.send(c, [a]), 'RELEASED');
  S.send(c, ['hi']);
  assert.deepStrictEqual(h.take(), [deliver(dE(5), ['hi'], false, false)]);
  S.release(c);
  assert.deepStrictEqual(h.take(), [gcE([5], [1])]);
});

test('SES-IMP-3, SES-GC-1: the wire count adds args, resolveMe and op:listen occurrences; the hold keeps the entry', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const r = refAt(hand(h, hold, [IO(7), [IO(7)]]), 0);
  h.rx(listen(dE(hold), dIO(7)));
  assert.deepStrictEqual(h.take(), [note(7, 'fulfill', IO(hold))]);
  h.rx(deliver(dE(hold), [], false, dIO(7)));
  h.run();
  assert.deepStrictEqual(h.take(), [note(7, 'fulfill', true)]);
  S.release(r);
  assert.deepStrictEqual(h.take(), [gcE([7], [4])]);
});

test('SES-IMP-3, SES-GC-1, SES-GC-2: an import with a pending obligation is removed only after its notification', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const r = refAt(hand(h, hold, [IO(9)]), 0);
  const p = S.makePromise();
  S.send(S.bootstrap(), [p.promise]);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [IP(2)], false, false)]);
  h.rx(listen(dE(2), dIO(9)));
  S.release(r);
  assert.deepStrictEqual(h.take(), []);
  S.breakPromise(p.resolver, 'x');
  assert.deepStrictEqual(h.take(), [note(9, 'break', 'x'), gcE([9], [2])]);
});

test('SES-EXP-1, SES-GC-5: export positions start at 1, grow by 1, and are never reused after collection', () => {
  const h = established();
  const S = h.S;
  const [o1, o2, o3] = [S.makeObject(() => 1n), S.makeObject(() => 2n), S.makeObject(() => 3n)];
  S.send(S.bootstrap(), [o1, o2, o3, o2]);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [IO(1), IO(2), IO(3), IO(2)], false, false)]);
  h.rx(gcE([2], [1]));
  assert.deepStrictEqual(h.take(), []);
  h.rx(gcE([2], [1]));
  assert.deepStrictEqual(h.take(), []);
  S.send(S.bootstrap(), [o2, o1]);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [IO(4), IO(1)], false, false)]);
  h.rx(deliver(dE(2), [], false, false));
  assert.deepStrictEqual(h.take(), [abortOp('UNKNOWN_EXPORT')]);
});

test('SES-EXP-1, SES-GC-6: every emission adds 1 to the count, notifications included', () => {
  const prep = (h: Harness): void => {
    const o = h.S.makeObject(() => 1n);
    h.S.send(h.S.bootstrap(), [o]);
    h.S.send(h.S.bootstrap(), [o]);
    h.rx(listen(dE(1), dIO(4)));
  };
  assert.deepStrictEqual(after(gcE([1], [4]), prep), [abortOp('GC_DELTA')]);
  assert.deepStrictEqual(after(gcE([1], [3]), prep), []);
  const h = established();
  prep(h);
  h.take();
  h.rx(gcE([1], [3]));
  h.rx(deliver(dE(1), [], false, false));
  assert.deepStrictEqual(h.take(), [abortOp('UNKNOWN_EXPORT')]);
});

test('SES-EXP-1, SES-GC-5: the bootstrap object is emitted as desc:import-object 0, uncounted', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const boot = refAt(hand(h, hold, [E(0)]), 0);
  S.send(S.bootstrap(), [boot, boot]);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [IO(0), IO(0)], false, false)]);
  h.rx(gcE([0, 0], [7, 9]));
  h.rx(deliver(dE(0), [sym('withdraw-gift')], false, false));
  h.run();
  assert.deepStrictEqual(h.take(), []);
  assert.equal(h.S.state, 'established');
});

test('SES-EXP-2: import Refs go out as desc:export, questions as desc:answer, neither counted', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const r5 = refAt(hand(h, hold, [IO(5)]), 0);
  const r6 = refAt(hand(h, hold, [IP(6)]), 0);
  const q = S.send(S.bootstrap(), [], { answer: true });
  assert.ok(q);
  h.take();
  S.send(r5, [r5, q, r6, r5]);
  assert.deepStrictEqual(h.take(), [deliver(dE(5), [E(5), A(0), E(6), E(5)], false, false)]);
  S.release(r5);
  S.release(r6);
  assert.deepStrictEqual(h.take(), [gcE([5], [1]), gcE([6], [1])]);
});

test('SES-DLV-1: to is checked before args', () => {
  assert.deepStrictEqual(after(deliver(dE(9), [IP(0)], false, false)), [abortOp('UNKNOWN_EXPORT')]);
  assert.deepStrictEqual(after(deliver(dA(9), [E(9)], false, false)), [abortOp('UNKNOWN_ANSWER')]);
});

test('SES-DLV-1: collectDescriptors runs over all of args before any occurrence is checked', () => {
  const bad = record(symbol('desc:export'), [-1n]);
  assert.deepStrictEqual(after(deliver(dE(0), [E(9), bad], false, false)), [abortOp('INVALID_MESSAGE')]);
  assert.deepStrictEqual(after(deliver(dE(0), [IO(3), IP(3), [bad]], false, false)), [abortOp('INVALID_MESSAGE')]);
  assert.deepStrictEqual(after(deliver(dE(0), [nestedSyrup(MAX_VALUE_DEPTH)], false, false)), [abortOp('INVALID_MESSAGE')]);
  assert.deepStrictEqual(after(deliver(dE(0), [record(symbol('desc:import-object'), [1n, 2n])], false, false)), [abortOp('INVALID_MESSAGE')]);
});

test('SES-DLV-1: args nested to 1000 containers pass collectDescriptors', () => {
  const h = established();
  h.rx(deliver(dE(0), [sym('other'), nestedSyrup(MAX_VALUE_DEPTH - 1)], false, false));
  assert.deepStrictEqual(h.take(), []);
  assert.equal(h.S.state, 'established');
});

test('SES-DLV-1: the occurrences of args are checked in walk order', () => {
  assert.deepStrictEqual(after(deliver(dE(0), [E(9), A(9)], false, false)), [abortOp('UNKNOWN_EXPORT')]);
  assert.deepStrictEqual(after(deliver(dE(0), [A(9), E(9)], false, false)), [abortOp('UNKNOWN_ANSWER')]);
  assert.deepStrictEqual(after(deliver(dE(0), [[A(9)], E(9)], false, false)), [abortOp('UNKNOWN_ANSWER')]);
  assert.deepStrictEqual(after(deliver(dE(0), [IO(3), [IP(3)], E(9)], false, false)), [abortOp('IMPORT_KIND')]);
  // inside structs and records the walk order is collectDescriptors' (MSG-WALK-1): the first occurrence it lists faults
  for (const args of [[struct([[E(9), A(9)]])], [struct([[A(9), E(9)]])], [record(A(9), [E(9)])], [record(E(9), [A(9)])]]) {
    const first = collectDescriptors(args)[0];
    const code = first?.type === 'desc:export' ? 'UNKNOWN_EXPORT' : 'UNKNOWN_ANSWER';
    assert.deepStrictEqual(after(deliver(dE(0), args, false, false)), [abortOp(code)]);
  }
  assert.deepStrictEqual(after(deliver(dE(0), [A(3), E(9)], false, false), echoAt3), [abortOp('UNKNOWN_EXPORT')]);
});

test('SES-DLV-1: args before answerPos, answerPos before resolveMe', () => {
  assert.deepStrictEqual(after(deliver(dE(0), [E(9)], 3, false), echoAt3), [abortOp('UNKNOWN_EXPORT')]);
  assert.deepStrictEqual(after(deliver(dE(0), [IO(4)], 3, dIP(4)), echoAt3), [abortOp('ANSWER_IN_USE')]);
  assert.deepStrictEqual(after(deliver(dE(0), [], 3, dIP(0)), echoAt3), [abortOp('ANSWER_IN_USE')]);
  assert.deepStrictEqual(after(deliver(dE(0), [], 4, dIP(0)), echoAt3), [abortOp('IMPORT_KIND')]);
  assert.deepStrictEqual(after(deliver(dA(3), [], 3, false), echoAt3), [abortOp('ANSWER_IN_USE')]);
});

test('SES-DLV-2: resolveMe is the first listener of the answer; a later op:listen is notified after it', () => {
  const h = established();
  h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 4, dIO(5)));
  h.rx(listen(dA(4), dIO(6)));
  assert.deepStrictEqual(h.take(), []);
  h.run();
  assert.deepStrictEqual(h.take(), [note(5, 'fulfill', IO(1)), gcE([5], [1]), note(6, 'fulfill', IO(1)), gcE([6], [1])]);
});

test('SES-DLV-2, SES-OBJ-1: without answerPos and resolveMe there is no answer; the result is discarded', () => {
  const h = established();
  const S = h.S;
  const seen: unknown[] = [];
  const o = S.makeObject((args) => { seen.push(args); return S.makeObject(() => 1n); });
  S.send(S.bootstrap(), [o]);
  h.take();
  h.rx(deliver(dE(1), ['a'], false, false));
  h.run();
  assert.deepStrictEqual(seen, [['a']]);
  assert.deepStrictEqual(h.take(), []);
  h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], false, false));
  h.run();
  assert.deepStrictEqual(h.take(), []);
});

test('SES-DLV-3: an answer position stays live until op:gc-answers; the answer promise is unaffected', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  echoAt3(h);
  h.run();
  const ans = refAt(hand(h, hold, [A(3)]), 0);
  h.rx(deliver(dA(3), [], false, dIO(6)));
  h.run();
  assert.deepStrictEqual(h.take(), [note(6, 'fulfill', []), gcE([6], [1])]);
  h.rx(gcA([3]));
  assert.deepStrictEqual(h.take(), []);
  const s = S.settlement(ans);
  assert.equal(s.state, 'fulfilled');
  const r = S.send(ans, ['still'], { answer: true });
  assert.ok(r);
  h.run();
  assert.deepStrictEqual(S.settlement(r), { state: 'fulfilled', value: ['still'] });
  h.rx(deliver(dA(3), [], false, false));
  assert.deepStrictEqual(h.take(), [abortOp('UNKNOWN_ANSWER')]);
});

test('SES-REL-1: releasing an object, a promise or a resolver does nothing; releasing an import twice emits once', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const o = S.makeObject((args) => args);
  const p = S.makePromise();
  S.release(o);
  S.release(p.promise);
  S.release(p.resolver);
  S.resolve(p.resolver, 1n);
  assert.deepStrictEqual(S.settlement(p.promise), { state: 'fulfilled', value: 1n });
  const r = S.send(o, ['x'], { answer: true });
  assert.ok(r);
  h.run();
  assert.deepStrictEqual(S.settlement(r), { state: 'fulfilled', value: ['x'] });
  const imp = refAt(hand(h, hold, [IP(4)]), 0);
  S.release(imp);
  S.release(imp);
  assert.deepStrictEqual(h.take(), [gcE([4], [1])]);
});

test('SES-REL-2, SES-SND-3: releasing a question emits op:gc-answers once; not after the end', () => {
  const h = established();
  const S = h.S;
  const q0 = S.send(S.bootstrap(), [], { answer: true });
  const q1 = S.send(S.bootstrap(), [], { answer: true });
  assert.ok(q0 && q1);
  h.take();
  S.release(q1);
  S.release(q1);
  assert.deepStrictEqual(h.take(), [gcA([1])]);
  S.abort('x');
  h.take();
  S.release(q0);
  assert.deepStrictEqual(h.take(), []);
});

test('SES-REL-2: a question resolved before its release still gives back its answer position', () => {
  const h = established();
  const S = h.S;
  const q = S.send(S.bootstrap(), [], { answer: true });
  assert.ok(q);
  h.take();
  h.rx(deliver(dE(1), [sym('fulfill'), 'v'], false, false));
  h.run();
  assert.deepStrictEqual(S.settlement(q), { state: 'fulfilled', value: 'v' });
  S.release(q);
  assert.deepStrictEqual(h.take(), [gcA([0])]);
});

test('SES-GC-1: an import held by the application is never removed by other events', () => {
  const h = established();
  const hold = fetchExport(h, 'hold');
  hand(h, hold, [IO(5)]);
  h.rx(listen(dE(hold), dIO(5)));
  h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], false, dIO(5)));
  h.run();
  h.rx(gcE([hold], [1]));
  const out = h.take();
  assert.equal(out.filter((o) => o.type === 'op:gc-exports').length, 0);
});

test('SES-GC-2: in state ended no entry is removed and nothing is emitted', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const r = refAt(hand(h, hold, [IO(5)]), 0);
  const p = S.makePromise();
  S.send(S.bootstrap(), [p.promise]);
  h.rx(listen(dE(2), dIO(6)));
  S.abort('x');
  h.take();
  S.release(r);
  S.resolve(p.resolver, 'late');
  assert.deepStrictEqual(h.take(), []);
});

test('SES-GC-3: a resolveMe-only import is removed right after its notification', () => {
  const h = established();
  h.rx(deliver(dE(0), [sym('fetch'), bytes('nope')], false, dIO(3)));
  h.rx(deliver(dE(0), [sym('fetch'), bytes('nope')], false, dIO(3)));
  h.run();
  assert.deepStrictEqual(h.take(), [note(3, 'break', err('unknown swiss number')), note(3, 'break', err('unknown swiss number')), gcE([3], [2])]);
});

test('SES-GC-5, SES-GC-6: deltas of one op:gc-exports are checked against what remains, in list order', () => {
  const prep = (h: Harness): void => {
    const o = h.S.makeObject(() => 1n);
    h.S.send(h.S.bootstrap(), [o, o]);
  };
  assert.deepStrictEqual(after(gcE([1, 1], [1, 2]), prep), [abortOp('GC_DELTA')]);
  assert.deepStrictEqual(after(gcE([9, 1], [1, 5]), prep), [abortOp('GC_UNKNOWN_EXPORT')]);
  assert.deepStrictEqual(after(gcE([1, 9], [5, 1]), prep), [abortOp('GC_DELTA')]);
  assert.deepStrictEqual(after(gcE([1, 1, 9], [1, 1, 1]), prep), [abortOp('GC_UNKNOWN_EXPORT')]);
  const h = established();
  prep(h);
  h.take();
  h.rx(gcE([1, 0, 1], [1, 3, 1]));
  assert.deepStrictEqual(h.take(), []);
  h.rx(deliver(dE(1), [], false, false));
  assert.deepStrictEqual(h.take(), [abortOp('UNKNOWN_EXPORT')]);
});

test('SES-GC-7: positions of one op:gc-answers are all checked before any is removed', () => {
  const prep = (h: Harness): void => {
    h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 3, false));
    h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 4, false));
  };
  assert.deepStrictEqual(after(gcA([3, 9]), prep), [abortOp('GC_UNKNOWN_ANSWER')]);
  assert.deepStrictEqual(after(gcA([4, 3, 4]), prep), [abortOp('GC_UNKNOWN_ANSWER')]);
  assert.deepStrictEqual(after(gcA([]), prep), []);
  const h = established();
  prep(h);
  h.rx(gcA([4, 3]));
  h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 3, false));
  h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 4, false));
  h.rx(gcA([3]));
  assert.deepStrictEqual(h.take(), []);
  h.rx(deliver(dA(3), [], false, false));
  assert.deepStrictEqual(h.take(), [abortOp('UNKNOWN_ANSWER')]);
});

void setup;
void dIP;
