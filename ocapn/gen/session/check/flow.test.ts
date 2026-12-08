// Directed checks of delivery, routing, turns, objects and the bootstrap object:
// SES-DLV-1 to SES-DLV-3, SES-RTE-1 to SES-RTE-3, SES-TURN-1, SES-TURN-2,
// SES-OBJ-1, SES-OBJ-2, SES-BOOT-1, SES-BOOT-2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../index.ts';
import { record } from '../../syrup/index.ts';
import type { Op } from '../../messages/index.ts';
import { world, importOf, asList, brokenReason, fulfilledValue } from './world.ts';
import type { World } from './world.ts';
import {
  sym, bytes, err, E, A, IO, IP, tE, tA, tIO, tIP, deliver, listen, gcE, gcA, abortOp, peers, ownKey, LOC_S,
} from './scenario.ts';

const fetchOp = (name: string, answerPos: number | false, resolveMe: ReturnType<typeof tIO> | false = false): Op =>
  deliver(tE(0), [sym('fetch'), bytes(name)], answerPos, resolveMe);
const faultOf = (setup: (w: World) => void, op: Op): Op[] => {
  const w = world();
  w.fix.set('echo', w.V.makeObject((args) => args));
  setup(w);
  w.take();
  const before = w.turns.length;
  w.S.receive(op);
  assert.equal(w.turns.length, before, 'no turn from the operation');
  return w.takeOps();
};

test('SES-DLV-1: to, then args (decoding, then each occurrence in walk order), then answerPos, then resolveMe', () => {
  const none = (): void => undefined;
  const answer0 = (w: World): void => { w.S.receive(fetchOp('echo', 0)); };
  const badExport = record(sym('desc:export'), [-1n]);
  assert.deepStrictEqual(faultOf(none, deliver(tE(9), [IP(0)], false, false)), [abortOp('UNKNOWN_EXPORT')]);
  assert.deepStrictEqual(faultOf(none, deliver(tA(9), [badExport], false, false)), [abortOp('UNKNOWN_ANSWER')]);
  assert.deepStrictEqual(faultOf(none, deliver(tE(0), [E(9), IP(0), badExport], false, false)), [abortOp('INVALID_MESSAGE')]);
  assert.deepStrictEqual(faultOf(none, deliver(tE(0), [IP(0), E(9)], false, false)), [abortOp('IMPORT_KIND')]);
  assert.deepStrictEqual(faultOf(none, deliver(tE(0), [[E(9)], IP(0)], false, false)), [abortOp('UNKNOWN_EXPORT')]);
  assert.deepStrictEqual(faultOf(none, deliver(tE(0), [A(9), IP(0)], false, false)), [abortOp('UNKNOWN_ANSWER')]);
  assert.deepStrictEqual(faultOf(answer0, deliver(tE(0), [IP(0)], 0, false)), [abortOp('IMPORT_KIND')]);
  assert.deepStrictEqual(faultOf(answer0, deliver(tE(0), [E(9)], 0, tIP(0))), [abortOp('UNKNOWN_EXPORT')]);
  assert.deepStrictEqual(faultOf(answer0, deliver(tE(0), [], 0, tIP(0))), [abortOp('ANSWER_IN_USE')]);
  assert.deepStrictEqual(faultOf(none, deliver(tE(0), [IO(2)], false, tIP(2))), [abortOp('IMPORT_KIND')]);
  assert.deepStrictEqual(faultOf(answer0, deliver(tA(0), [A(0), E(0), IO(0)], 1, tIO(0))), []);
});

test('SES-DLV-2: the answer is recorded at answerPos with resolveMe as its first listener, then the message is routed', () => {
  const w = world();
  w.S.receive(fetchOp('echo', 0, tIO(1)));
  w.S.receive(listen(tA(0), tIO(2)));
  w.S.receive(deliver(tA(0), ['m'], 1, false));
  assert.deepEqual(w.take(), []);
  assert.equal(w.turns.length, 1);
  w.run();
  w.S.receive(listen(tA(1), tIO(3)));
  assert.deepStrictEqual(w.takeOps(), [
    deliver(tE(1), [sym('fulfill'), IO(1)], false, false), gcE([1], [1]),
    deliver(tE(2), [sym('fulfill'), IO(1)], false, false), gcE([2], [1]),
    deliver(tE(3), [sym('fulfill'), ['m']], false, false), gcE([3], [1]),
  ]);
  // resolveMe without answerPos: an answer promise all the same, recorded nowhere
  w.S.receive(deliver(tE(0), [sym('fetch'), bytes('nope')], false, tIO(4)));
  w.run();
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(4), [sym('break'), err('unknown swiss number')], false, false), gcE([4], [1])]);
  w.S.receive(listen(tA(2), tIO(5)));
  assert.deepStrictEqual(w.takeOps(), [abortOp('UNKNOWN_ANSWER')]);
});

test('SES-DLV-3, SES-GC-7: op:gc-answers frees the position but leaves the answer promise and its listeners', () => {
  const w = world();
  w.S.receive(fetchOp('echo', 0, tIO(1)));
  w.S.receive(gcA([0]));
  w.run();
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(1), [sym('fulfill'), IO(1)], false, false), gcE([1], [1])]);
  w.S.receive(fetchOp('first', 0));
  w.S.receive(gcA([0]));
  w.S.receive(gcA([0]));
  assert.deepStrictEqual(w.takeOps(), [abortOp('GC_UNKNOWN_ANSWER')]);
  const w2 = world();
  w2.S.receive(fetchOp('echo', 3));
  w2.S.receive(gcA([3]));
  w2.S.receive(listen(tA(3), tIO(1)));
  assert.deepStrictEqual(w2.takeOps(), [abortOp('UNKNOWN_ANSWER')]);
});

test('SES-RTE-1: through a promise, a released import breaks the answer with released reference and an ended session with its reason', () => {
  const w = world({ two: true });
  const r5 = importOf(w, w.S, 5);
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, r5);
  w.V.release(r5);
  assert.deepStrictEqual(w.takeOps(), [gcE([5], [1])]);
  const a = w.V.send(p.promise, ['x'], { answer: true }) ?? assert.fail('a');
  w.V.send(p.promise, ['y']);
  assert.deepStrictEqual(brokenReason(w.V.settlement(a)), err('released reference'));
  assert.deepEqual(w.take(), []);
  // a question released by the application, its session then ended
  const q = w.V.send(w.T.bootstrap(), [], { answer: true }) ?? assert.fail('q');
  const p2 = w.V.makePromise();
  w.V.resolve(p2.resolver, q);
  w.V.release(q);
  w.T.abort('gone');
  w.take();
  assert.equal(w.V.settlement(p2.promise).state, 'pending');
  const a2 = w.V.send(p2.promise, [], { answer: true }) ?? assert.fail('a2');
  assert.deepStrictEqual(brokenReason(w.V.settlement(a2)), err('gone'));
  // unpassable on the target's session
  const rS = importOf(w, w.S, 6);
  const W = world({ two: true });
  const rT = importOf(W, W.T, 5);
  const rS2 = importOf(W, W.S, 6);
  const p3 = W.V.makePromise();
  W.V.resolve(p3.resolver, rT);
  const a3 = W.V.send(p3.promise, [rS2], { answer: true }) ?? assert.fail('a3');
  assert.deepStrictEqual(brokenReason(W.V.settlement(a3)), err('unpassable value'));
  assert.deepEqual(W.take(), []);
  assert.equal(rS.type, 'import-object');
  // an object or resolver: one delivery turn each
  const o = W.V.makeObject(() => 1n);
  const pr = W.V.makePromise();
  W.V.send(o, []);
  W.V.send(pr.resolver, ['not a resolver message']);
  assert.equal(W.turns.length, 2);
});

test('SES-RTE-2, SES-RTE-3, SES-OUT-1: a message received on S for an import of T is emitted on T at once, between T\'s other operations', () => {
  const w = world({ two: true });
  const rT = importOf(w, w.T, 5);
  const p = w.V.makePromise();
  w.fix.set('p', p.promise);
  w.S.receive(fetchOp('p', 0));
  w.S.receive(deliver(tA(0), [sym('m1')], false, false));
  w.S.receive(deliver(tA(0), [sym('m2')], 1, false));
  w.run();
  assert.deepEqual(w.take(), []);
  const bT = w.T.bootstrap();
  w.V.send(bT, ['before']);
  w.V.resolve(p.resolver, rT);
  w.V.send(bT, ['after']);
  w.S.receive(deliver(tA(1), [sym('m3')], false, false));
  w.S.receive(deliver(tA(0), [sym('m4')], false, false));
  w.S.receive(listen(tA(1), tIO(4)));
  assert.equal(w.turns.length, 0);
  assert.deepStrictEqual(w.take(), [
    { s: 'T', op: deliver(tE(0), ['before'], false, false) },
    { s: 'T', op: deliver(tE(5), [sym('m1')], false, false) },
    { s: 'T', op: deliver(tE(5), [sym('m2')], 0, tIO(1)) },
    { s: 'T', op: deliver(tE(0), ['after'], false, false) },
    { s: 'T', op: deliver(tA(0), [sym('m3')], false, false) },
    { s: 'T', op: deliver(tE(5), [sym('m4')], false, false) },
    { s: 'S', op: deliver(tE(4), [sym('break'), err('unpassable value')], false, false) },
    { s: 'S', op: gcE([4], [1]) },
  ]);
});

test('SES-TURN-1: one enqueue per turn in creation order; the vat never runs a turn; turns may run in any order', () => {
  const w = world();
  const log: string[] = [];
  const o = w.V.makeObject((args) => { log.push(String(args[0])); return true; });
  w.V.send(o, [1n]);
  w.V.send(o, [2n]);
  w.V.whenSettled(o, () => { log.push('cb'); });
  w.V.send(o, [3n]);
  assert.deepEqual(w.events, ['turn', 'turn', 'turn', 'turn']);
  assert.deepEqual(log, []);
  const ts = [...w.turns];
  w.turns.length = 0;
  for (const t of ts.reverse()) t();
  assert.deepEqual(log, ['3', 'cb', '2', '1']);
  assert.equal(w.turns.length, 0);
});

test('SES-TURN-2: a delivery received on a session that has ended does nothing; application deliveries and callbacks run', () => {
  const w = world({ two: true });
  const log: string[] = [];
  w.fix.set('mark', w.V.makeObject((args) => { log.push(String(args[0])); return true; }));
  w.S.receive(fetchOp('mark', 0));
  w.T.receive(fetchOp('mark', 0));
  w.run();
  w.S.receive(deliver(tA(0), ['s'], false, tIO(1)));
  w.T.receive(deliver(tA(0), ['t'], false, false));
  const mark = w.fix.get('mark') ?? assert.fail();
  const a = w.V.send(mark, ['app'], { answer: true }) ?? assert.fail('a');
  const p = w.V.makePromise();
  w.V.whenSettled(p.promise, () => { log.push('cb'); });
  w.V.resolve(p.resolver, 1n);
  w.S.abort('x');
  w.take();
  w.run();
  assert.deepEqual(log, ['t', 'app', 'cb']);
  assert.equal(fulfilledValue(w.V.settlement(a)), true);
  assert.deepEqual(w.take(), []);
});

test('SES-OBJ-1: a handler is called once per delivery with a frozen list; its result fulfills the answer, deeply frozen, or is discarded', () => {
  const w = world();
  const W2 = U.createVat({ enqueue: () => undefined });
  const calls: U.ValueList[] = [];
  const o = w.V.makeObject((args) => { calls.push(args); return [1n, [2n, { kind: 'record', label: sym('r'), fields: [3n] }]]; });
  const f = w.V.makeObject(() => W2.makeObject(() => 1n));
  const input: U.Value[] = ['a', ['b']];
  const a = w.V.send(o, input, { answer: true }) ?? assert.fail('a');
  input.push('late');
  w.V.send(f, []);
  w.run();
  assert.equal(calls.length, 1);
  const args = asList(calls[0]);
  assert.ok(Object.isFrozen(args));
  assert.ok(Object.isFrozen(args[1]));
  assert.deepStrictEqual(args, ['a', ['b']]);
  const v = asList(fulfilledValue(w.V.settlement(a)));
  assert.ok(Object.isFrozen(v));
  const inner = asList(v[1]);
  assert.ok(Object.isFrozen(inner));
  assert.ok(Object.isFrozen(inner[1]));
  assert.deepStrictEqual(v, [1n, [2n, record(sym('r'), [3n])]]);
});

test('SES-OBJ-2: whatever a handler throws breaks the answer with handler failed and does not leave the turn', () => {
  const w = world();
  const thrown: unknown[] = [new Error('e'), 42, undefined, new U.SessionError('ENDED', 'm')];
  const answers = thrown.map((x) => w.V.send(w.V.makeObject(() => { throw x; }), [], { answer: true }) ?? assert.fail());
  w.V.send(w.V.makeObject(() => { throw new Error('no answer'); }), []);
  assert.doesNotThrow(() => { w.run(); });
  for (const a of answers) assert.deepStrictEqual(brokenReason(w.V.settlement(a)), err('handler failed'));
});

test('SES-BOOT-1: fetch is called once per well-formed fetch; malformed fetch arguments never reach it; a missing fetch finds nothing', () => {
  const got: string[] = [];
  const w = world({ s: { fetch: (s) => { got.push(new TextDecoder().decode(s)); return s.length === 4 ? w.fix.get('echo') : undefined; } } });
  w.S.receive(deliver(tE(0), [sym('fetch'), bytes('echo'), 'extra'], false, tIO(1)));
  w.S.receive(deliver(tE(0), [sym('fetch'), 'echo'], false, tIO(2)));
  w.S.receive(deliver(tE(0), [sym('fetch'), bytes('echo')], false, false));
  w.S.receive(deliver(tE(0), [sym('fetch'), bytes('nope!')], false, tIO(3)));
  w.S.receive(deliver(tE(0), [sym('fetch'), bytes('echo')], false, tIO(4)));
  w.run();
  assert.deepEqual(got, ['echo', 'nope!', 'echo']);
  assert.deepStrictEqual(w.takeOps(), [
    deliver(tE(1), [sym('break'), err('bad fetch arguments')], false, false), gcE([1], [1]),
    deliver(tE(2), [sym('break'), err('bad fetch arguments')], false, false), gcE([2], [1]),
    deliver(tE(3), [sym('break'), err('unknown swiss number')], false, false), gcE([3], [1]),
    deliver(tE(4), [sym('fulfill'), IO(1)], false, false), gcE([4], [1]),
  ]);
  // a session opened without fetch
  const outs: Op[] = [];
  const queue: U.Turn[] = [];
  const V = U.createVat({ enqueue: (t) => { queue.push(t); } });
  const S = V.openSession({ keyPair: ownKey(), location: LOC_S, output: (op) => { outs.push(op); } });
  S.receive(peers()[0]?.start ?? assert.fail());
  S.receive(deliver(tE(0), [sym('fetch'), bytes('echo')], false, tIO(1)));
  while (queue.length > 0) queue.shift()?.();
  assert.deepStrictEqual(outs.slice(1), [deliver(tE(1), [sym('break'), err('unknown swiss number')], false, false), gcE([1], [1])]);
});

test('SES-BOOT-2: other messages to the bootstrap object go to bootstrapMethods as a handler, or break with unknown bootstrap method', () => {
  const seen: U.ValueList[] = [];
  const w = world({ two: true, s: { bootstrapMethods: (args) => { seen.push(args); if (args[0] === sym('bad')) throw new Error('x'); return [BigInt(args.length)]; } } });
  w.S.receive(deliver(tE(0), [], false, tIO(1)));
  w.S.receive(deliver(tE(0), [sym('bad')], false, tIO(2)));
  w.S.receive(deliver(tE(0), ['fetch', IP(3)], false, tIO(4)));
  w.T.receive(deliver(tE(0), [sym('other')], false, tIO(1)));
  w.run();
  assert.equal(seen.length, 3);
  assert.ok(Object.isFrozen(seen[0]));
  assert.equal(asList(seen[2]).length, 2);
  assert.deepStrictEqual(w.take(), [
    { s: 'S', op: deliver(tE(1), [sym('fulfill'), [0n]], false, false) }, { s: 'S', op: gcE([1], [1]) },
    { s: 'S', op: deliver(tE(2), [sym('break'), err('handler failed')], false, false) }, { s: 'S', op: gcE([2], [1]) },
    { s: 'S', op: deliver(tE(4), [sym('fulfill'), [2n]], false, false) }, { s: 'S', op: gcE([4], [1]) },
    { s: 'T', op: deliver(tE(1), [sym('break'), err('unknown bootstrap method')], false, false) }, { s: 'T', op: gcE([1], [1]) },
  ]);
});
