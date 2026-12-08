// Directed checks of sending, release and garbage collection:
// SES-SND-1 to SES-SND-3, SES-REL-1, SES-REL-2, SES-GC-2 to SES-GC-7.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../index.ts';
import type { Op } from '../../messages/index.ts';
import { world, importOf, asList, brokenReason, fulfilledValue } from './world.ts';
import { sym, bytes, err, A, IO, tE, tA, tIO, deliver, listen, gcE, gcA, abortOp } from './scenario.ts';

const fetchOp = (name: string, answerPos: number | false, resolveMe: ReturnType<typeof tIO> | false = false): Op =>
  deliver(tE(0), [sym('fetch'), bytes(name)], answerPos, resolveMe);

test('SES-SND-1: send without answer routes a frozen copy of args and returns undefined', () => {
  const w = world();
  const seen: U.ValueList[] = [];
  const o = w.V.makeObject((args) => { seen.push(args); return true; });
  const input: U.Value[] = ['a', ['b']];
  assert.equal(w.V.send(o, input), undefined);
  assert.equal(w.V.send(w.S.bootstrap(), input, {}), undefined);
  assert.equal(w.V.send(w.S.bootstrap(), input, { answer: false }), undefined);
  input.push('late');
  w.run();
  assert.deepStrictEqual(seen, [['a', ['b']]]);
  assert.ok(Object.isFrozen(seen[0]) && Object.isFrozen(asList(seen[0])[1]));
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(0), ['a', ['b']], false, false), deliver(tE(0), ['a', ['b']], false, false)]);
});

test('SES-SND-2: a question takes the session\'s next answer position (never reused) and a resolver exported after the args', () => {
  const w = world({ two: true });
  const bS = w.S.bootstrap();
  const bT = w.T.bootstrap();
  const o = w.V.makeObject(() => 1n);
  const q0 = w.V.send(bS, [o], { answer: true }) ?? assert.fail();
  assert.equal(q0.type, 'question');
  w.V.release(q0);
  const rT = importOf(w, w.T, 5);
  const bad = w.V.send(bS, [rT], { answer: true }) ?? assert.fail();
  assert.equal(bad.type, 'promise');
  assert.deepStrictEqual(brokenReason(w.V.settlement(bad)), err('unpassable value'));
  const q1 = w.V.send(bS, [], { answer: true }) ?? assert.fail();
  const t0 = w.V.send(bT, [], { answer: true }) ?? assert.fail();
  assert.notEqual(q1, q0);
  assert.equal(t0.type, 'question');
  assert.deepStrictEqual(w.take(), [
    { s: 'S', op: deliver(tE(0), [IO(1)], 0, tIO(2)) },
    { s: 'S', op: gcA([0]) },
    { s: 'S', op: deliver(tE(0), [], 1, tIO(3)) },
    { s: 'T', op: deliver(tE(0), [], 0, tIO(1)) },
  ]);
  // a local End: a new promise, answered by the delivery
  const l = w.V.send(o, [], { answer: true }) ?? assert.fail();
  assert.equal(l.type, 'promise');
  w.run();
  assert.equal(fulfilledValue(w.V.settlement(l)), 1n);
});

test('SES-SND-3: the peer resolves a question through its resolver, once; its position stays live until released', () => {
  const w = world();
  const bS = w.S.bootstrap();
  const q = w.V.send(bS, [], { answer: true }) ?? assert.fail();
  w.S.receive(deliver(tE(1), [sym('break'), 'no'], false, false));
  w.S.receive(deliver(tE(1), [sym('fulfill'), 'yes'], false, false));
  w.run();
  assert.deepStrictEqual(w.V.settlement(q), { state: 'broken', reason: 'no' });
  w.V.send(bS, [q]);
  w.V.release(q);
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(0), [], 0, tIO(1)), deliver(tE(0), [A(0)], false, false), gcA([0])]);
});

test('SES-REL-1, SES-GC-4: release marks an import once; local Refs and position 0 are not released', () => {
  const w = world();
  const o = w.V.makeObject(() => 1n);
  const p = w.V.makePromise();
  for (const r of [o, p.promise, p.resolver, w.S.bootstrap()]) w.V.release(r);
  w.V.send(o, []);
  w.V.resolve(p.resolver, 1n);
  w.V.send(w.S.bootstrap(), ['ok']);
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(0), ['ok'], false, false)]);
  const r = importOf(w, w.S, 5);
  w.V.release(r);
  w.V.release(r);
  assert.deepStrictEqual(w.takeOps(), [gcE([5], [1])]);
  // held by a listen obligation: the gc waits for the notification
  const p2 = w.V.makePromise();
  w.V.send(w.S.bootstrap(), [p2.promise]);
  const r6 = importOf(w, w.S, 6);
  w.S.receive(listen(tE(1), tIO(6)));
  w.V.release(r6);
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(0), [{ kind: 'record', label: sym('desc:import-promise'), fields: [1n] }], false, false)]);
  w.V.resolve(p2.resolver, 'v');
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(6), [sym('fulfill'), 'v'], false, false), gcE([6], [2])]);
});

test('SES-REL-2, SES-GC-2: releasing a question emits op:gc-answers once, and nothing once the session has ended', () => {
  const w = world();
  const bS = w.S.bootstrap();
  const q0 = w.V.send(bS, [], { answer: true }) ?? assert.fail();
  const q1 = w.V.send(bS, [], { answer: true }) ?? assert.fail();
  const r = importOf(w, w.S, 5);
  w.V.release(q0);
  w.V.release(q0);
  w.S.abort('x');
  w.V.release(q1);
  w.V.release(r);
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(0), [], 0, tIO(1)), deliver(tE(0), [], 1, tIO(2)), gcA([0]), abortOp('x')]);
});

test('SES-GC-3: an entry seen only as resolveMe is removed right after its notification', () => {
  const w = world();
  w.S.receive(fetchOp('echo', false, tIO(3)));
  w.S.receive(fetchOp('nope', false, tIO(4)));
  w.run();
  assert.deepStrictEqual(w.takeOps(), [
    deliver(tE(3), [sym('fulfill'), IO(1)], false, false), gcE([3], [1]),
    deliver(tE(4), [sym('break'), err('unknown swiss number')], false, false), gcE([4], [1]),
  ]);
  // the position can be used again for a new entry
  w.S.receive(fetchOp('echo', false, tIO(3)));
  w.run();
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(3), [sym('fulfill'), IO(1)], false, false), gcE([3], [1])]);
});

test('SES-GC-6: op:gc-exports entries are checked in list order against what remains after the earlier entries', () => {
  const setup = (): ReturnType<typeof world> => {
    const w = world();
    const o = w.V.makeObject(() => 1n);
    w.V.send(w.S.bootstrap(), [o, o]);
    w.take();
    return w;
  };
  let w = setup();
  w.S.receive(gcE([1, 1], [1, 1]));
  assert.equal(w.S.state, 'established');
  w.S.receive(gcE([1], [1]));
  assert.deepStrictEqual(w.takeOps(), [abortOp('GC_UNKNOWN_EXPORT')]);
  w = setup();
  w.S.receive(gcE([1, 1], [1, 2]));
  assert.deepStrictEqual(w.takeOps(), [abortOp('GC_DELTA')]);
  w = setup();
  w.S.receive(gcE([1, 9], [3, 1]));
  assert.deepStrictEqual(w.takeOps(), [abortOp('GC_DELTA')]);
  w = setup();
  w.S.receive(gcE([9, 1], [1, 3]));
  assert.deepStrictEqual(w.takeOps(), [abortOp('GC_UNKNOWN_EXPORT')]);
  w = setup();
  w.S.receive(gcE([0, 1, 0], [7, 2, 7]));
  assert.equal(w.S.state, 'established');
  w.S.receive(deliver(tE(1), [], false, false));
  assert.deepStrictEqual(w.takeOps(), [abortOp('UNKNOWN_EXPORT')]);
});

test('SES-GC-7: op:gc-answers checks every position, in list order, before removing any', () => {
  const w = world();
  w.S.receive(fetchOp('echo', 3));
  w.S.receive(fetchOp('echo', 4));
  w.S.receive(gcA([4, 3]));
  w.S.receive(fetchOp('echo', 3));
  w.S.receive(fetchOp('echo', 4));
  assert.equal(w.S.state, 'established');
  w.S.receive(gcA([3, 9]));
  assert.deepStrictEqual(w.takeOps(), [abortOp('GC_UNKNOWN_ANSWER')]);
  const w2 = world();
  w2.S.receive(fetchOp('echo', 3));
  w2.S.receive(gcA([]));
  w2.run();
  w2.S.receive(listen(tA(3), tIO(1)));
  assert.equal(w2.takeOps().length, 2);
});
