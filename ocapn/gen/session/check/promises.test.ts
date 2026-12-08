// Directed checks of promises, resolvers, notification, op:listen and settlement:
// SES-PRM-1 to SES-PRM-4, SES-RSV-1, SES-NOT-1, SES-LSN-1, SES-LSN-2, SES-SET-1, SES-SET-2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../index.ts';
import { record } from '../../syrup/index.ts';
import type { Op } from '../../messages/index.ts';
import { world, importOf, brokenReason, fulfilledValue } from './world.ts';
import { sym, bytes, err, VOID, E, IO, IP, tE, tA, tIO, deliver, listen, gcE, abortOp } from './scenario.ts';

const fetchOp = (name: string, answerPos: number | false, resolveMe: ReturnType<typeof tIO> | false = false): Op =>
  deliver(tE(0), [sym('fetch'), bytes(name)], answerPos, resolveMe);

test('SES-PRM-1: a promise resolves once; its queue is routed in order before its listeners and callbacks, which go in registration order', () => {
  const w = world();
  const p = w.V.makePromise();
  w.fix.set('p', p.promise);
  w.S.receive(fetchOp('p', 0));
  w.run();
  const log: string[] = [];
  w.V.whenSettled(p.promise, () => { log.push('cb1'); });
  w.S.receive(listen(tA(0), tIO(9)));
  w.V.whenSettled(p.promise, () => { log.push('cb2'); });
  w.S.receive(deliver(tA(0), ['m'], false, tIO(8)));
  const a = w.V.send(p.promise, ['app'], { answer: true }) ?? assert.fail('a');
  assert.deepEqual(w.take(), []);
  w.events.length = 0;
  w.V.resolve(p.resolver, 'v');
  assert.deepEqual(w.events, ['S:op:deliver', 'S:op:gc-exports', 'turn', 'S:op:deliver', 'S:op:gc-exports', 'turn']);
  assert.deepStrictEqual(w.takeOps(), [
    deliver(tE(8), [sym('break'), err('not a reference')], false, false), gcE([8], [1]),
    deliver(tE(9), [sym('fulfill'), 'v'], false, false), gcE([9], [1]),
  ]);
  assert.deepStrictEqual(brokenReason(w.V.settlement(a)), err('not a reference'));
  w.run();
  assert.deepEqual(log, ['cb1', 'cb2']);
  // once
  w.V.resolve(p.resolver, 'w');
  w.V.breakPromise(p.resolver, 'x');
  w.S.receive(deliver(tE(0), [sym('fetch'), bytes('nothing')], false, false));
  assert.deepStrictEqual(w.V.settlement(p.promise), { state: 'fulfilled', value: 'v' });
  assert.equal(w.turns.length, 1);
  // queued messages follow a promise fulfilled with a Ref, in order
  const seen: string[] = [];
  const o = w.V.makeObject((args) => { seen.push(String(args[0])); return true; });
  const p2 = w.V.makePromise();
  w.V.send(p2.promise, ['1']);
  w.V.send(p2.promise, ['2']);
  w.V.resolve(p2.resolver, o);
  w.V.send(p2.promise, ['3']);
  w.run();
  assert.deepEqual(seen, ['1', '2', '3']);
});

test('SES-PRM-2: a broken promise breaks queued and later messages\' answers with the same reason (===)', () => {
  const w = world();
  const p = w.V.makePromise();
  const queued = w.V.send(p.promise, [], { answer: true }) ?? assert.fail();
  w.V.breakPromise(p.resolver, record(sym('why'), ['x', [1n]]));
  const later = w.V.send(p.promise, [], { answer: true }) ?? assert.fail();
  const r = brokenReason(w.V.settlement(p.promise));
  assert.deepStrictEqual(r, record(sym('why'), ['x', [1n]]));
  assert.equal(brokenReason(w.V.settlement(queued)), r);
  assert.equal(brokenReason(w.V.settlement(later)), r);
  // a received message on a broken answer
  w.fix.set('boom', w.V.makeObject(() => { throw new Error('b'); }));
  w.S.receive(fetchOp('boom', 0));
  w.S.receive(deliver(tA(0), [], 1, false));
  w.run();
  w.S.receive(deliver(tA(0), [], 2, false));
  w.S.receive(deliver(tA(1), [], 3, false));
  w.run();
  w.S.receive(listen(tA(3), tIO(1)));
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(1), [sym('break'), err('handler failed')], false, false), gcE([1], [1])]);
});

test('SES-PRM-3: fulfilling a promise with itself or a chain leading back to it breaks it with promise cycle', () => {
  const w = world();
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, p.promise);
  assert.deepStrictEqual(brokenReason(w.V.settlement(p.promise)), err('promise cycle'));
  const [a, b, c] = [w.V.makePromise(), w.V.makePromise(), w.V.makePromise()];
  w.V.resolve(a.resolver, b.promise);
  w.V.resolve(b.resolver, c.promise);
  assert.equal(w.V.settlement(a.promise).state, 'pending');
  w.V.resolve(c.resolver, a.promise);
  assert.deepStrictEqual(brokenReason(w.V.settlement(c.promise)), err('promise cycle'));
  assert.deepStrictEqual(brokenReason(w.V.settlement(a.promise)), err('promise cycle'));
  assert.deepStrictEqual(brokenReason(w.V.settlement(b.promise)), err('promise cycle'));
  // by a resolver message from the peer
  const d = w.V.makePromise();
  w.V.send(d.resolver, [sym('fulfill'), d.promise]);
  w.run();
  assert.deepStrictEqual(brokenReason(w.V.settlement(d.promise)), err('promise cycle'));
});

test('SES-PRM-4: End follows promises fulfilled with Refs, also through questions and imports', () => {
  const w = world();
  const seen: U.Value[] = [];
  const o = w.V.makeObject((args) => { seen.push(args[0] ?? 'none'); return true; });
  const [p1, p2] = [w.V.makePromise(), w.V.makePromise()];
  w.V.resolve(p1.resolver, p2.promise);
  w.V.resolve(p2.resolver, o);
  assert.equal(fulfilledValue(w.V.settlement(p1.promise)), o);
  w.V.send(p1.promise, ['x']);
  w.run();
  assert.deepEqual(seen, ['x']);
  // a promise fulfilled with a question pipelines to the question's answer position
  const q = w.V.send(w.S.bootstrap(), ['q'], { answer: true }) ?? assert.fail();
  const p3 = w.V.makePromise();
  w.V.resolve(p3.resolver, q);
  assert.equal(w.V.settlement(p3.promise).state, 'pending');
  w.V.send(p3.promise, ['via']);
  w.S.receive(deliver(tE(1), [sym('fulfill'), IO(7)], false, false));
  w.run();
  w.V.send(p3.promise, ['after']);
  assert.deepStrictEqual(w.takeOps(), [
    deliver(tE(0), ['q'], 0, tIO(1)),
    deliver(tA(0), ['via'], false, false),
    deliver(tE(7), ['after'], false, false),
  ]);
  assert.equal(fulfilledValue(w.V.settlement(p3.promise)), fulfilledValue(w.V.settlement(q)));
});

test('SES-RSV-1: resolver deliveries take exactly fulfill or break with one argument; resolve and breakPromise act at once', () => {
  const w = world();
  const p = w.V.makePromise();
  w.V.whenSettled(p.promise, () => undefined);
  const bad = [[sym('fulfill'), 1n, 2n], [sym('fulfill')], [sym('other'), 1n], ['fulfill', 1n], []];
  const answers = bad.map((args) => w.V.send(p.resolver, args, { answer: true }) ?? assert.fail());
  w.run();
  for (const a of answers) assert.deepStrictEqual(brokenReason(w.V.settlement(a)), err('bad resolver message'));
  assert.equal(w.V.settlement(p.promise).state, 'pending');
  w.V.send(p.resolver, [sym('break'), 'no']);
  w.run();
  assert.deepStrictEqual(w.V.settlement(p.promise), { state: 'broken', reason: 'no' });
  const late = w.V.send(p.resolver, [sym('fulfill'), 1n], { answer: true }) ?? assert.fail();
  w.run();
  assert.deepStrictEqual(fulfilledValue(w.V.settlement(late)), VOID);
  assert.deepStrictEqual(w.V.settlement(p.promise), { state: 'broken', reason: 'no' });
  // resolve() in the call: the callback turn is enqueued before it returns
  const p2 = w.V.makePromise();
  w.V.whenSettled(p2.promise, () => undefined);
  const before = w.turns.length;
  w.V.breakPromise(p2.resolver, 'b');
  assert.equal(w.turns.length, before + 1);
  w.V.resolve(p2.resolver, 'ignored');
  assert.deepStrictEqual(w.V.settlement(p2.promise), { state: 'broken', reason: 'b' });
});

test('SES-NOT-1: a listener is told the outcome, or the End Ref, or waits on a pending local promise; nothing after its session ends', () => {
  const w = world();
  const bS = w.S.bootstrap();
  const rIP = importOf(w, w.S, 6, true);
  const o = w.V.makeObject(() => 1n);
  const [p1, p2, p3, p4] = [w.V.makePromise(), w.V.makePromise(), w.V.makePromise(), w.V.makePromise()];
  w.V.resolve(p1.resolver, rIP);
  w.V.breakPromise(p2.resolver, [o]);
  w.V.resolve(p3.resolver, p4.promise);
  w.V.send(bS, [p1.promise, p2.promise, p3.promise]);
  w.S.receive(listen(tE(1), tIO(9)));
  w.S.receive(listen(tE(2), tIO(10)));
  w.S.receive(listen(tE(3), tIO(11)));
  w.V.resolve(p4.resolver, o);
  assert.deepStrictEqual(w.takeOps(), [
    deliver(tE(0), [IP(1), IP(2), IP(3)], false, false),
    deliver(tE(9), [sym('fulfill'), E(6)], false, false), gcE([9], [1]),
    deliver(tE(10), [sym('break'), [IO(4)]], false, false), gcE([10], [1]),
    deliver(tE(11), [sym('fulfill'), IO(4)], false, false), gcE([11], [1]),
  ]);
  // after the session ends, a waiting listener is not told
  const p5 = w.V.makePromise();
  w.V.send(bS, [p5.promise]);
  w.S.receive(listen(tE(5), tIO(12)));
  w.S.abort('x');
  w.V.resolve(p5.resolver, 1n);
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(0), [IP(5)], false, false), abortOp('x')]);
});

test('SES-LSN-1: op:listen is checked (to, then resolver), counted, and answered within receive; objects and resolvers at once', () => {
  const w = world();
  const p = w.V.makePromise();
  w.V.send(w.S.bootstrap(), [p.resolver]);
  w.S.receive(listen(tE(0), tIO(4)));
  w.S.receive(listen(tE(1), tIO(5)));
  assert.equal(w.turns.length, 0);
  assert.deepStrictEqual(w.takeOps(), [
    deliver(tE(0), [IO(1)], false, false),
    deliver(tE(4), [sym('fulfill'), IO(0)], false, false), gcE([4], [1]),
    deliver(tE(5), [sym('fulfill'), IO(1)], false, false), gcE([5], [1]),
  ]);
  const w2 = world();
  w2.S.receive(listen(tE(9), { type: 'desc:import-promise', position: 0 }));
  assert.deepStrictEqual(w2.takeOps(), [abortOp('UNKNOWN_EXPORT')]);
  const w3 = world();
  w3.S.receive(listen(tA(0), tIO(1)));
  assert.deepStrictEqual(w3.takeOps(), [abortOp('UNKNOWN_ANSWER')]);
});

test('SES-LSN-2: wantsPartial changes nothing', () => {
  const run = (partial: boolean): Op[] => {
    const w = world();
    const p = w.V.makePromise();
    w.V.send(w.S.bootstrap(), [p.promise]);
    w.S.receive(listen(tE(1), tIO(3), partial));
    w.S.receive(listen(tE(0), tIO(4), partial));
    w.V.resolve(p.resolver, 2n);
    return w.takeOps();
  };
  assert.deepStrictEqual(run(true), run(false));
  assert.equal(run(true).length, 5);
});

test('SES-SET-1: a callback waits on a pending End, follows it, listens once per import-promise, and gets the settlement taken at enqueue time', () => {
  const w = world();
  const got: U.Settlement[] = [];
  const rec = (s: U.Settlement): void => { got.push(s); };
  const rIP = importOf(w, w.S, 6, true);
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, rIP);
  w.V.whenSettled(p.promise, rec);
  w.V.whenSettled(rIP, rec);
  assert.equal(w.turns.length, 0);
  assert.deepStrictEqual(w.takeOps(), [listen(tE(6), tIO(1))]);
  w.S.receive(deliver(tE(1), [sym('fulfill'), 'done'], false, false));
  w.run();
  assert.deepStrictEqual(got, [{ state: 'fulfilled', value: 'done' }, { state: 'fulfilled', value: 'done' }]);
  // followed through a chain of local promises
  const [a, b] = [w.V.makePromise(), w.V.makePromise()];
  w.V.whenSettled(a.promise, rec);
  w.V.resolve(a.resolver, b.promise);
  assert.equal(w.turns.length, 0);
  w.V.breakPromise(b.resolver, 'no');
  assert.equal(w.turns.length, 1);
  w.run();
  assert.deepStrictEqual(got[2], { state: 'broken', reason: 'no' });
  // taken at enqueue time
  const r = importOf(w, w.S, 7);
  w.V.whenSettled(r, rec);
  w.V.release(r);
  w.run();
  assert.equal(fulfilledValue(got[3] ?? assert.fail()), r);
  const o = w.V.makeObject(() => 1n);
  w.V.whenSettled(o, rec);
  w.run();
  assert.equal(fulfilledValue(got[4] ?? assert.fail()), o);
});

test('SES-SET-2: settlement returns a new frozen object and has no other effect', () => {
  const w = world();
  const rIP = importOf(w, w.S, 6, true);
  const s1 = w.V.settlement(rIP);
  const s2 = w.V.settlement(rIP);
  assert.notEqual(s1, s2);
  assert.ok(Object.isFrozen(s1));
  assert.deepStrictEqual(s1, { state: 'pending' });
  assert.deepEqual(w.take(), []);
  assert.equal(w.turns.length, 0);
  const o = w.V.makeObject(() => 1n);
  assert.deepStrictEqual(w.V.settlement(o), { state: 'fulfilled', value: o });
  const p = w.V.makePromise();
  assert.deepStrictEqual(w.V.settlement(p.resolver), { state: 'fulfilled', value: p.resolver });
  const b = w.S.bootstrap();
  assert.deepStrictEqual(w.V.settlement(b), { state: 'fulfilled', value: b });
  const q = w.V.send(b, [], { answer: true }) ?? assert.fail();
  assert.deepStrictEqual(w.V.settlement(q), { state: 'pending' });
  w.V.breakPromise(p.resolver, 'r');
  assert.ok(Object.isFrozen(w.V.settlement(p.promise)));
  assert.deepStrictEqual(w.V.settlement(p.promise), { state: 'broken', reason: 'r' });
});
