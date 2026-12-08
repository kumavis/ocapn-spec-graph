// Directed checks of Values, imports and exports: SES-VAL-1 to SES-VAL-4,
// SES-IMP-1 to SES-IMP-3, SES-EXP-1 to SES-EXP-3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../index.ts';
import { record } from '../../syrup/index.ts';
import { descToSyrup } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import { world, throwsCode, importOf, asList, asRef, asStruct, asRecord, nest, fulfilledValue, brokenReason } from './world.ts';
import {
  sym, bytes, err, E, A, IO, IP, tE, tA, tIO, tIP, deliver, listen, gcE, gcA, abortOp, giveDesc,
} from './scenario.ts';

const fetchOp = (name: string, answerPos: number | false, resolveMe: ReturnType<typeof tIO> | false = false): Op =>
  deliver(tE(0), [sym('fetch'), bytes(name)], answerPos, resolveMe);

test('SES-VAL-1: walk order is list elements, struct key then value, record label then fields; depth counts containers', () => {
  const w = world();
  const b = w.S.bootstrap();
  const [o1, o2, o3, o4] = [1, 2, 3, 4].map((n) => w.V.makeObject(() => BigInt(n)));
  if (o1 === undefined || o2 === undefined || o3 === undefined || o4 === undefined) return assert.fail();
  w.V.send(b, [{ kind: 'struct', entries: [[o1, o2]] }, { kind: 'record', label: o3, fields: [o4] }]);
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(0), [{ kind: 'struct', entries: [[IO(1), IO(2)]] }, record(IO(3), [IO(4)])], false, false)]);
  w.V.send(b, [o4, [o3, [o2]], o1]);
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(0), [IO(4), [IO(3), [IO(2)]], IO(1)], false, false)]);
  assert.equal(U.MAX_VALUE_DEPTH, 1000);
  const o = w.V.makeObject(() => 1n);
  // [] has depth 1; an empty struct or record is a container; handoff descriptors and Refs are leaves
  throwsCode(() => w.V.send(o, [nest(999, [])]), 'TOO_DEEP');
  assert.doesNotThrow(() => w.V.send(o, [nest(998, [])]));
  throwsCode(() => w.V.send(o, [nest(999, { kind: 'struct', entries: [] })]), 'TOO_DEEP');
  assert.doesNotThrow(() => w.V.send(o, [nest(998, { kind: 'record', label: 1n, fields: [] })]));
  throwsCode(() => w.V.send(o, [nest(998, { kind: 'record', label: [], fields: [] })]), 'TOO_DEEP');
  throwsCode(() => w.V.send(o, [nest(998, { kind: 'struct', entries: [['k', []]] })]), 'TOO_DEEP');
  assert.doesNotThrow(() => w.V.send(o, [nest(999, giveDesc())]));
  assert.doesNotThrow(() => w.V.send(o, [nest(999, o)]));
  throwsCode(() => w.V.send(o, [nest(1000, o)]), 'TOO_DEEP');
});

test('SES-VAL-2: received args keep their shape; export 0 is the session\'s bootstrap object, the same Ref each time', () => {
  const w = world({ two: true });
  const seen: U.ValueList[] = [];
  w.fix.set('look', w.V.makeObject((args) => { seen.push(args); return true; }));
  w.S.receive(fetchOp('look', 0));
  w.S.receive(deliver(tA(0), [
    { kind: 'struct', entries: [[IO(3), E(0)]] },
    record(sym('r'), [A(0), 'x', bytes('b')]),
    E(0),
    [IP(4), 1.5, -2n, true, sym('s')],
  ], false, false));
  w.run();
  w.S.receive(deliver(tA(0), [E(0)], false, false));
  w.T.receive(fetchOp('look', 0));
  w.T.receive(deliver(tA(0), [E(0)], false, false));
  w.run();
  assert.deepEqual(w.take(), []);
  assert.equal(seen.length, 3);
  const args = asList(seen[0]);
  assert.ok(Object.isFrozen(args));
  assert.equal(args.length, 4);
  const st = asStruct(args[0]);
  assert.ok(Object.isFrozen(st) && Object.isFrozen(st.entries));
  const entry = st.entries[0] ?? assert.fail('entry');
  assert.ok(Object.isFrozen(entry));
  const imp3 = asRef(entry[0]);
  assert.equal(imp3.type, 'import-object');
  const boot = asRef(entry[1]);
  assert.equal(boot.type, 'object');
  const rec = asRecord(args[1]);
  assert.ok(Object.isFrozen(rec) && Object.isFrozen(rec.fields));
  assert.equal(rec.label, sym('r'));
  const ans = asRef(rec.fields[0]);
  assert.equal(ans.type, 'promise');
  assert.equal(fulfilledValue(w.V.settlement(ans)), w.fix.get('look'));
  assert.equal(rec.fields[1], 'x');
  assert.deepEqual(Array.from(rec.fields[2] instanceof Uint8Array ? rec.fields[2] : []), Array.from(bytes('b')));
  assert.equal(args[2], boot);
  const tail = asList(args[3]);
  assert.ok(Object.isFrozen(tail));
  assert.equal(asRef(tail[0]).type, 'import-promise');
  assert.deepEqual(tail.slice(1), [1.5, -2n, true, sym('s')]);
  assert.equal(asList(seen[1])[0], boot);
  const bootT = asRef(asList(seen[2])[0]);
  assert.equal(bootT.type, 'object');
  assert.notEqual(bootT, boot);
});

test('SES-VAL-3: handoff descriptors are written with descToSyrup, local promises as import-promise, resolvers as import-object', () => {
  const w = world();
  const p = w.V.makePromise();
  const o = w.V.makeObject(() => 1n);
  w.V.send(w.S.bootstrap(), [giveDesc(), p.promise, p.resolver, o, [p.promise]]);
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(0), [descToSyrup(giveDesc()), IP(1), IO(2), IO(3), [IP(1)]], false, false)]);
});

test('SES-VAL-4: a fetch result of another vat, or a handler result deeper than MAX_VALUE_DEPTH, breaks the answer', () => {
  const W2 = U.createVat({ enqueue: () => undefined });
  const foreign = W2.makeObject(() => 1n);
  const w = world({ s: { fetch: () => foreign } });
  w.S.receive(fetchOp('x', 0, tIO(1)));
  w.run();
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(1), [sym('break'), err('unpassable value')], false, false), gcE([1], [1])]);
  const results: U.Value[] = [nest(1000, 1n), nest(1001, 1n), [foreign], nest(100000, 1n)];
  const answers = results.map((r) => w.V.send(w.V.makeObject(() => r), [], { answer: true }) ?? assert.fail('answer'));
  w.run();
  const [a0, a1, a2, a3] = answers;
  if (a0 === undefined || a1 === undefined || a2 === undefined || a3 === undefined) return assert.fail();
  assert.equal(w.V.settlement(a0).state, 'fulfilled');
  for (const a of [a1, a2, a3]) assert.deepStrictEqual(brokenReason(w.V.settlement(a)), err('unpassable value'));
});

test('SES-IMP-1: kinds agree within an operation and with the live entry; position 0 is an import-object', () => {
  // one operation, two kinds for one position
  let w = world();
  w.S.receive(fetchOp('echo', 0));
  w.S.receive(deliver(tA(0), [IO(4), [IO(4)]], false, tIO(4)));
  assert.equal(w.S.state, 'established');
  w.S.receive(deliver(tA(0), [IP(4)], false, false));
  assert.deepStrictEqual(w.takeOps(), [abortOp('IMPORT_KIND')]);
  // a listen resolver against the live entry
  w = world();
  w.S.receive(fetchOp('echo', 0));
  w.S.receive(deliver(tA(0), [IP(7)], false, false));
  w.S.receive(listen(tE(0), tIO(7)));
  assert.deepStrictEqual(w.takeOps(), [abortOp('IMPORT_KIND')]);
  // once removed, the position may come back with the other kind
  w = world();
  w.S.receive(fetchOp('echo', 0, tIP(6)));
  w.run();
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(6), [sym('fulfill'), IO(1)], false, false), gcE([6], [1])]);
  w.S.receive(deliver(tA(0), [IO(6)], false, false));
  assert.equal(w.S.state, 'established');
  w.S.receive(deliver(tA(0), [IO(0), IO(0)], false, tIO(0)));
  assert.equal(w.S.state, 'established');
  w.S.receive(deliver(tA(0), [], false, tIP(0)));
  assert.deepStrictEqual(w.takeOps(), [abortOp('IMPORT_KIND')]);
});

test('SES-IMP-2: a live entry always yields the same Ref; after removal a new Ref, and the old one stays removed', () => {
  const w = world();
  const r1 = importOf(w, w.S, 5);
  assert.equal(importOf(w, w.S, 5), r1);
  w.V.release(r1);
  assert.deepStrictEqual(w.takeOps(), [gcE([5], [2])]);
  const r2 = importOf(w, w.S, 5);
  assert.notEqual(r2, r1);
  assert.equal(r2.type, 'import-object');
  throwsCode(() => w.V.send(r1, []), 'RELEASED');
  w.V.send(r2, ['hi']);
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(5), ['hi'], false, false)]);
});

test('SES-IMP-3, SES-GC-1: the wire count counts every occurrence (args, resolveMe, listen); removal waits for hold and obligations', () => {
  const w = world();
  let kept: U.Ref | undefined;
  w.fix.set('keep', w.V.makeObject((args) => { kept = asRef(args[0]); return true; }));
  w.S.receive(fetchOp('keep', 0));
  w.S.receive(deliver(tA(0), [IO(7), [IO(7)]], false, tIO(7)));
  w.run();
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(7), [sym('fulfill'), true], false, false)]);
  w.S.receive(listen(tE(0), tIO(7)));
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(7), [sym('fulfill'), IO(0)], false, false)]);
  w.V.release(kept ?? assert.fail('kept'));
  assert.deepStrictEqual(w.takeOps(), [gcE([7], [4])]);
  // a new entry counts from zero
  w.S.receive(deliver(tA(0), [IO(7)], false, false));
  w.run();
  const again = kept ?? assert.fail('kept');
  w.V.release(again);
  assert.deepStrictEqual(w.takeOps(), [gcE([7], [1])]);
  // an obligation alone: removed right after the notification, with its count
  w.S.receive(listen(tE(0), tIO(8)));
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(8), [sym('fulfill'), IO(0)], false, false), gcE([8], [1])]);
});

test('SES-EXP-1, SES-GC-5: export counters start at 1 per session, count each write, and are never reused', () => {
  const w = world({ two: true });
  const seen: U.Value[] = [];
  const o = w.V.makeObject((args) => { seen.push(args[0] ?? 'none'); return true; });
  const p = w.V.makePromise();
  const bS = w.S.bootstrap();
  const bT = w.T.bootstrap();
  w.V.send(bS, [o]);
  w.V.send(bS, [o, o]);
  w.V.send(bT, [o]);
  w.V.send(bS, [p.promise]);
  assert.deepStrictEqual(w.take(), [
    { s: 'S', op: deliver(tE(0), [IO(1)], false, false) },
    { s: 'S', op: deliver(tE(0), [IO(1), IO(1)], false, false) },
    { s: 'T', op: deliver(tE(0), [IO(1)], false, false) },
    { s: 'S', op: deliver(tE(0), [IP(2)], false, false) },
  ]);
  w.S.receive(gcE([1], [2]));
  w.S.receive(deliver(tE(1), ['still'], false, false));
  w.S.receive(gcE([1], [1]));
  w.V.send(bS, [o]);
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(0), [IO(3)], false, false)]);
  w.T.receive(deliver(tE(1), ['t'], false, false));
  w.S.receive(deliver(tE(3), ['s'], false, false));
  w.run();
  assert.deepEqual(seen, ['still', 't', 's']);
  w.S.receive(deliver(tE(1), [], false, false));
  assert.deepStrictEqual(w.takeOps(), [abortOp('UNKNOWN_EXPORT')]);
  assert.equal(w.T.state, 'established');
});

test('SES-EXP-2: an import is written as desc:export and a live question as desc:answer, and neither changes a count', () => {
  const w = world();
  const bS = w.S.bootstrap();
  const r5 = importOf(w, w.S, 5);
  const q = w.V.send(bS, [], { answer: true }) ?? assert.fail('q');
  w.V.send(bS, [r5, r5, q, bS]);
  w.V.send(r5, [q]);
  assert.deepStrictEqual(w.takeOps(), [
    deliver(tE(0), [], 0, tIO(1)),
    deliver(tE(0), [E(5), E(5), A(0), E(0)], false, false),
    deliver(tE(5), [A(0)], false, false),
  ]);
  w.V.release(r5);
  w.V.release(q);
  assert.deepStrictEqual(w.takeOps(), [gcE([5], [1]), gcA([0])]);
  w.S.receive(gcE([1], [1]));
  assert.equal(w.S.state, 'established');
});

test('SES-EXP-3, SES-NOT-1: a Value holding a question no longer live, or a Ref of an ended session, is not passable', () => {
  const calls: string[] = [];
  const w = world({ two: true, vat: { exportHook: () => { calls.push('hook'); return undefined; } } });
  const bS = w.S.bootstrap();
  const p = w.V.makePromise();
  const q = w.V.send(bS, [], { answer: true }) ?? assert.fail('q');
  w.V.resolve(p.resolver, [q]);
  w.V.release(q);
  w.V.send(bS, [p.promise]);
  w.S.receive(listen(tE(2), tIO(9)));
  assert.deepStrictEqual(w.takeOps(), [
    deliver(tE(0), [], 0, tIO(1)),
    gcA([0]),
    deliver(tE(0), [IP(2)], false, false),
    deliver(tE(9), [sym('break'), err('unpassable value')], false, false),
    gcE([9], [1]),
  ]);
  const rT = importOf(w, w.T, 5);
  const p2 = w.V.makePromise();
  w.V.resolve(p2.resolver, { kind: 'record', label: sym('box'), fields: [rT] });
  w.T.abort('bye');
  w.take();
  w.V.send(bS, [p2.promise]);
  w.S.receive(listen(tE(3), tIO(10)));
  const a = w.V.send(bS, [rT], { answer: true }) ?? assert.fail('a');
  assert.deepStrictEqual(w.takeOps(), [
    deliver(tE(0), [IP(3)], false, false),
    deliver(tE(10), [sym('break'), err('unpassable value')], false, false),
    gcE([10], [1]),
  ]);
  assert.deepStrictEqual(brokenReason(w.V.settlement(a)), err('unpassable value'));
  assert.deepEqual(calls, []);
});
