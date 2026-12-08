// Checks of routing, turns, objects, the bootstrap object, promises,
// resolvers, notification, sending and settlement that the vector rows do not
// pin (spec/nodes/session.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ref } from '../index.ts';
import type { Value, ValueList, Settlement } from '../index.ts';
import {
  established, deliver, listen, gcE, gcA, abortOp, note, dE, dA, dIO, sym, bytes, err, VOID,
  E, A, IO, IP, fetchExport, hand, refAt, assertThrowsCode,
} from './helpers.ts';

test('SES-RTE-1, SES-PRM-1: a message to a pending promise waits in its queue and is routed on resolution', () => {
  const h = established();
  const S = h.S;
  const seen: ValueList[] = [];
  const o = S.makeObject((args) => { seen.push(args); return 'r'; });
  const p = S.makePromise();
  const a1 = S.send(p.promise, ['m1'], { answer: true });
  S.send(p.promise, ['m2']);
  assert.ok(a1);
  assert.equal(a1.type, 'promise');
  assert.equal(h.TURNS.length, 0);
  S.resolve(p.resolver, o);
  assert.equal(h.TURNS.length, 2);
  h.run();
  assert.deepStrictEqual(seen, [['m1'], ['m2']]);
  assert.deepStrictEqual(S.settlement(a1), { state: 'fulfilled', value: 'r' });
});

test('SES-RTE-1, SES-PRM-2: messages to a broken promise, queued or later, break their answers with the same reason', () => {
  const h = established();
  const S = h.S;
  const p = S.makePromise();
  const before = S.send(p.promise, [], { answer: true });
  S.breakPromise(p.resolver, ['reason', 1n]);
  const later = S.send(p.promise, [], { answer: true });
  assert.ok(before && later);
  const sp = S.settlement(p.promise);
  const sb = S.settlement(before);
  const sl = S.settlement(later);
  assert.ok(sp.state === 'broken' && sb.state === 'broken' && sl.state === 'broken');
  assert.deepStrictEqual(sp.reason, ['reason', 1n]);
  assert.equal(sb.reason, sp.reason);
  assert.equal(sl.reason, sp.reason);
  assert.equal(h.TURNS.length, 0);
});

test('SES-RTE-1: messages queued on a promise fulfilled with a non-Ref break with not a reference', () => {
  const h = established();
  const S = h.S;
  const p = S.makePromise();
  const a = S.send(p.promise, [], { answer: true });
  S.resolve(p.resolver, 'plain');
  assert.ok(a);
  assert.deepStrictEqual(S.settlement(a), { state: 'broken', reason: err('not a reference') });
});

test('SES-RTE-1: after the end, a message routed to a remote target breaks its answer with err(endReason)', () => {
  const h = established();
  const S = h.S;
  const p = S.makePromise();
  const a = S.send(p.promise, ['x'], { answer: true });
  assert.ok(a);
  const boot = S.bootstrap();
  S.abort('closing');
  h.take();
  S.resolve(p.resolver, boot);
  assert.deepStrictEqual(S.settlement(a), { state: 'broken', reason: err('closing') });
  assert.deepStrictEqual(h.take(), []);
});

test('SES-RTE-1, SES-EXP-3: a message to a released import breaks with released reference', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const r = refAt(hand(h, hold, [IO(5)]), 0);
  const p = S.makePromise();
  S.resolve(p.resolver, r);
  S.release(r);
  h.take();
  const a = S.send(p.promise, ['x'], { answer: true });
  assert.ok(a);
  assert.equal(a.type, 'promise');
  assert.deepStrictEqual(S.settlement(a), { state: 'broken', reason: err('released reference') });
  S.send(p.promise, ['y']);
  assert.deepStrictEqual(h.take(), []);
});

test('SES-RTE-1, SES-EXP-3: a queued message whose arguments are no longer passable breaks with unpassable value', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const p = S.makePromise();
  S.send(S.bootstrap(), [p.promise]);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [IP(2)], false, false)]);
  h.rx(deliver(dE(2), [IO(7)], 5, false));
  h.rx(deliver(dE(2), [IO(7)], false, false));
  const r = refAt(hand(h, hold, [IO(7)]), 0);
  S.release(r);
  assert.deepStrictEqual(h.take(), [gcE([7], [3])]);
  h.rx(listen(dA(5), dIO(8)));
  S.resolve(p.resolver, S.bootstrap());
  assert.deepStrictEqual(h.take(), [note(8, 'break', err('unpassable value')), gcE([8], [1])]);
});

test('SES-RTE-2, SES-SND-2: a forwarded message with an answer gets a question whose resolver is exported after the args', () => {
  const h = established();
  const S = h.S;
  const p = S.makePromise();
  const fresh = S.makeObject(() => 1n);
  const a = S.send(p.promise, [fresh], { answer: true });
  assert.ok(a);
  S.resolve(p.resolver, S.bootstrap());
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [IO(1)], 0, dIO(2))]);
  const s = S.settlement(a);
  assert.deepStrictEqual(s, { state: 'pending' });
  h.rx(deliver(dE(2), [sym('fulfill'), 'answered'], false, false));
  h.run();
  assert.deepStrictEqual(S.settlement(a), { state: 'fulfilled', value: 'answered' });
});

test('SES-TURN-1: the engine enqueues one turn per delivery, in order, and never runs one itself', () => {
  const h = established();
  const S = h.S;
  const calls: string[] = [];
  const o1 = S.makeObject(() => { calls.push('o1'); return 1n; });
  const o2 = S.makeObject(() => { calls.push('o2'); return 2n; });
  S.send(o1, []);
  S.send(o2, []);
  h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], false, false));
  assert.deepStrictEqual(calls, []);
  assert.equal(h.TURNS.length, 3);
  assert.deepEqual(h.calls.fetch, []);
  // the third turn is the fetch: run the turns last first, each runs when called
  const [t1, t2, t3] = h.TURNS.splice(0);
  t3?.();
  assert.equal(h.calls.fetch.length, 1);
  assert.deepStrictEqual(calls, []);
  t2?.();
  assert.deepStrictEqual(calls, ['o2']);
  t1?.();
  assert.deepStrictEqual(calls, ['o2', 'o1']);
});

test('SES-TURN-1: turns created inside a turn are enqueued, not run', () => {
  const h = established();
  const S = h.S;
  const calls: string[] = [];
  const inner = S.makeObject(() => { calls.push('inner'); return 1n; });
  const outer = S.makeObject(() => { calls.push('outer'); S.send(inner, []); calls.push('outer done'); return 2n; });
  S.send(outer, []);
  h.TURNS.shift()?.();
  assert.deepStrictEqual(calls, ['outer', 'outer done']);
  assert.equal(h.TURNS.length, 1);
  h.run();
  assert.deepStrictEqual(calls, ['outer', 'outer done', 'inner']);
});

test('SES-TURN-2: a delivery turn run after the end does nothing; a settlement-callback turn runs', () => {
  const h = established();
  const S = h.S;
  const calls: string[] = [];
  const o = S.makeObject(() => { calls.push('handler'); return 1n; });
  const a = S.send(o, [], { answer: true });
  assert.ok(a);
  const p = S.makePromise();
  S.resolve(p.resolver, 'v');
  S.whenSettled(p.promise, h.rec('p'));
  h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], false, dIO(3)));
  S.abort('x');
  h.take();
  h.run();
  assert.deepStrictEqual(calls, []);
  assert.deepEqual(h.calls.fetch, []);
  assert.deepStrictEqual(h.SETTLED, [['p', { state: 'fulfilled', value: 'v' }]]);
  assert.deepStrictEqual(S.settlement(a), { state: 'pending' });
  assert.deepStrictEqual(h.take(), []);
});

test('SES-OBJ-1: a delivery calls the handler once with the frozen arguments and fulfills the answer with its result', () => {
  const h = established();
  const S = h.S;
  const seen: ValueList[] = [];
  const o = S.makeObject((args) => { seen.push(args); return [args[0] ?? false, 'r']; });
  const a = S.send(o, [[1n], 'b'], { answer: true });
  assert.ok(a);
  h.run();
  assert.equal(seen.length, 1);
  assert.deepStrictEqual(seen[0], [[1n], 'b']);
  assert.ok(Object.isFrozen(seen[0]));
  assert.ok(Object.isFrozen(seen[0]?.[0]));
  const s = S.settlement(a);
  assert.deepStrictEqual(s, { state: 'fulfilled', value: [[1n], 'r'] });
  assert.ok(s.state === 'fulfilled' && Object.isFrozen(s.value));
});

test('SES-OBJ-2: whatever a handler throws breaks the answer with handler failed and does not leave the turn', () => {
  const h = established();
  const S = h.S;
  const thrown: unknown[] = [new Error('e'), 42, undefined, null, 'text', { code: 'X' }];
  for (const t of thrown) {
    const o = S.makeObject(() => { throw t; });
    const a = S.send(o, [], { answer: true });
    S.send(o, []);
    assert.ok(a);
    assert.doesNotThrow(() => h.run());
    assert.deepStrictEqual(S.settlement(a), { state: 'broken', reason: err('handler failed') });
  }
  h.rx(deliver(dE(0), [sym('fetch'), bytes('boom')], false, false));
  h.rx(deliver(dE(0), [sym('fetch'), bytes('boom')], 1, false));
  h.rx(deliver(dA(1), [], false, dIO(2)));
  assert.doesNotThrow(() => h.run());
  assert.deepStrictEqual(h.take(), [note(2, 'break', err('handler failed')), gcE([2], [1])]);
});

test('SES-BOOT-1: fetch is called once with the swiss number; without fetch the answer breaks with unknown swiss number', () => {
  const h = established();
  h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], false, false));
  h.run();
  assert.deepEqual(h.calls.fetch.map((b) => new TextDecoder().decode(b)), ['echo']);
  const n = established({ noFetch: true });
  n.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], false, dIO(4)));
  n.run();
  assert.deepStrictEqual(n.take(), [note(4, 'break', err('unknown swiss number')), gcE([4], [1])]);
});

test('SES-BOOT-1: fetch arguments other than exactly [fetch, bytes] break with bad fetch arguments without calling fetch', () => {
  const bad = [
    [sym('fetch'), 'echo'],
    [sym('fetch'), bytes('echo'), 1n],
    [sym('fetch'), [bytes('echo')]],
    [sym('fetch'), 7n],
  ];
  for (const args of bad) {
    const h = established();
    h.rx(deliver(dE(0), args, false, dIO(3)));
    h.run();
    assert.deepStrictEqual(h.take(), [note(3, 'break', err('bad fetch arguments')), gcE([3], [1])]);
    assert.deepEqual(h.calls.fetch, []);
  }
});

test('SES-BOOT-1: fetch that throws breaks the answer with handler failed', () => {
  const h = established({ fetch: () => { throw new Error('nope'); } });
  h.rx(deliver(dE(0), [sym('fetch'), bytes('x')], false, dIO(3)));
  assert.doesNotThrow(() => h.run());
  assert.deepStrictEqual(h.take(), [note(3, 'break', err('handler failed')), gcE([3], [1])]);
});

test('SES-BOOT-2: other messages to the bootstrap object go to bootstrapMethods, which may throw', () => {
  const h = established({ bootstrapMethods: (args) => { if (args.length === 0) throw new Error('empty'); return BigInt(args.length); } });
  h.rx(deliver(dE(0), [], false, dIO(3)));
  h.rx(deliver(dE(0), ['fetch', 1n], false, dIO(4)));
  h.rx(deliver(dE(0), [sym('fetched'), bytes('x'), 2n], false, dIO(5)));
  h.run();
  assert.deepStrictEqual(h.take(), [
    note(3, 'break', err('handler failed')), gcE([3], [1]),
    note(4, 'fulfill', 2n), gcE([4], [1]),
    note(5, 'fulfill', 3n), gcE([5], [1]),
  ]);
  assert.deepStrictEqual(h.calls.bootstrapMethods, [[], ['fetch', 1n], [sym('fetched'), bytes('x'), 2n]]);
  assert.deepEqual(h.calls.fetch, []);
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const boot = refAt(hand(h, hold, [E(0)]), 0);
  const a = S.send(boot, ['local'], { answer: true });
  assert.ok(a);
  h.run();
  assert.deepStrictEqual(S.settlement(a), { state: 'fulfilled', value: 1n });
});

test('SES-PRM-1, SES-RSV-1: a promise resolves once; later resolutions do nothing', () => {
  const h = established();
  const S = h.S;
  const p = S.makePromise();
  S.resolve(p.resolver, 1n);
  S.resolve(p.resolver, 2n);
  S.breakPromise(p.resolver, 'late');
  assert.deepStrictEqual(S.settlement(p.promise), { state: 'fulfilled', value: 1n });
  const q = S.makePromise();
  S.breakPromise(q.resolver, 'first');
  S.resolve(q.resolver, 3n);
  assert.deepStrictEqual(S.settlement(q.promise), { state: 'broken', reason: 'first' });
  const a = S.send(q.resolver, [sym('fulfill'), 9n], { answer: true });
  assert.ok(a);
  h.run();
  assert.deepStrictEqual(S.settlement(a), { state: 'fulfilled', value: VOID });
  assert.deepStrictEqual(S.settlement(q.promise), { state: 'broken', reason: 'first' });
});

test('SES-PRM-1, SES-PRM-3: fulfilling a promise with itself or with a chain back to it breaks it with promise cycle', () => {
  const h = established();
  const S = h.S;
  const p = S.makePromise();
  S.resolve(p.resolver, p.promise);
  assert.deepStrictEqual(S.settlement(p.promise), { state: 'broken', reason: err('promise cycle') });
  const a = S.makePromise();
  const b = S.makePromise();
  const c = S.makePromise();
  S.resolve(a.resolver, b.promise);
  S.resolve(b.resolver, c.promise);
  S.resolve(c.resolver, a.promise);
  for (const r of [a, b, c]) assert.deepStrictEqual(S.settlement(r.promise), { state: 'broken', reason: err('promise cycle') });
});

test('SES-PRM-1: on resolution the queue is routed first, then listeners and callbacks in registration order', () => {
  const h = established();
  const S = h.S;
  const p = S.makePromise();
  S.send(S.bootstrap(), [p.promise]);
  h.take();
  const calls: string[] = [];
  const o = S.makeObject(() => { calls.push('delivery'); return 1n; });
  S.whenSettled(p.promise, () => { calls.push('cbA'); });
  h.rx(listen(dE(1), dIO(5)));
  S.send(p.promise, ['queued']);
  S.whenSettled(p.promise, () => { calls.push('cbB'); });
  h.rx(listen(dE(1), dIO(6)));
  const mark = h.LOG.length;
  S.resolve(p.resolver, o);
  const log = h.LOG.slice(mark).map((e) => (e.kind === 'output' ? `out:${e.op.type}` : e.kind));
  assert.deepStrictEqual(log, ['enqueue', 'enqueue', 'out:op:deliver', 'out:op:gc-exports', 'enqueue', 'out:op:deliver', 'out:op:gc-exports']);
  assert.deepStrictEqual(h.take(), [note(5, 'fulfill', IO(2)), gcE([5], [1]), note(6, 'fulfill', IO(2)), gcE([6], [1])]);
  h.run();
  assert.deepStrictEqual(calls, ['delivery', 'cbA', 'cbB']);
});

test('SES-PRM-4, SES-SET-2: End follows a chain of fulfilled promises to its last link', () => {
  const h = established();
  const S = h.S;
  const seen: ValueList[] = [];
  const o = S.makeObject((args) => { seen.push(args); return 'end'; });
  const a = S.makePromise();
  const b = S.makePromise();
  S.resolve(a.resolver, b.promise);
  assert.deepStrictEqual(S.settlement(a.promise), { state: 'pending' });
  S.resolve(b.resolver, o);
  assert.deepStrictEqual(S.settlement(a.promise), { state: 'fulfilled', value: o });
  const r = S.send(a.promise, ['via chain'], { answer: true });
  assert.ok(r);
  h.run();
  assert.deepStrictEqual(seen, [['via chain']]);
  assert.deepStrictEqual(S.settlement(r), { state: 'fulfilled', value: 'end' });
  const c = S.makePromise();
  const d = S.makePromise();
  S.resolve(c.resolver, d.promise);
  S.breakPromise(d.resolver, 'broken at the end');
  assert.deepStrictEqual(S.settlement(c.promise), { state: 'broken', reason: 'broken at the end' });
});

test('SES-PRM-4, SES-API-7: a question or import-promise cannot be resolved through resolve()', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const ip = refAt(hand(h, hold, [IP(6)]), 0);
  const q = S.send(S.bootstrap(), [], { answer: true });
  assert.ok(q);
  assertThrowsCode(() => S.resolve(q, 1n), 'NOT_RESOLVER');
  assertThrowsCode(() => S.breakPromise(ip, 1n), 'NOT_RESOLVER');
  assert.deepStrictEqual(S.settlement(q), { state: 'pending' });
  assert.deepStrictEqual(S.settlement(ip), { state: 'pending' });
});

test('SES-RSV-1: resolve and breakPromise act at once, in the call', () => {
  const h = established();
  const S = h.S;
  const p = S.makePromise();
  const fulfilled: Settlement[] = [];
  S.whenSettled(p.promise, (s) => { fulfilled.push(s); });
  S.resolve(p.resolver, ['v']);
  assert.deepStrictEqual(S.settlement(p.promise), { state: 'fulfilled', value: ['v'] });
  assert.equal(h.TURNS.length, 1);
  h.run();
  assert.deepStrictEqual(fulfilled, [{ state: 'fulfilled', value: ['v'] }]);
  const q = S.makePromise();
  S.breakPromise(q.resolver, 'r');
  assert.deepStrictEqual(S.settlement(q.promise), { state: 'broken', reason: 'r' });
});

test('SES-RSV-1: a delivered resolver message must be exactly [fulfill|break, x]', () => {
  const h = established();
  const S = h.S;
  const p = S.makePromise();
  const bad: Value[][] = [[sym('fulfill')], [sym('fulfill'), 1n, 2n], ['fulfill', 1n], [sym('resolve'), 1n], []];
  for (const args of bad) {
    const a = S.send(p.resolver, args, { answer: true });
    assert.ok(a);
    h.run();
    assert.deepStrictEqual(S.settlement(a), { state: 'broken', reason: err('bad resolver message') });
    assert.deepStrictEqual(S.settlement(p.promise), { state: 'pending' });
  }
  const ok = S.send(p.resolver, [sym('break'), 'why'], { answer: true });
  assert.ok(ok);
  assert.deepStrictEqual(S.settlement(p.promise), { state: 'pending' }, 'not before the turn');
  h.run();
  assert.deepStrictEqual(S.settlement(ok), { state: 'fulfilled', value: VOID });
  assert.deepStrictEqual(S.settlement(p.promise), { state: 'broken', reason: 'why' });
});

test('SES-NOT-1: a listener is told about a resolver, a pending import-promise, and a broken question', () => {
  const h = established();
  const S = h.S;
  const res = S.makePromise().resolver;
  const o = S.makeObject((args) => (args[0] === 'res' ? res : 0n));
  S.send(S.bootstrap(), [o]);
  h.take();
  h.rx(deliver(dE(1), ['res'], 3, false));
  h.run();
  h.rx(listen(dA(3), dIO(4)));
  assert.deepStrictEqual(h.take(), [note(4, 'fulfill', IO(2)), gcE([4], [1])]);
  // an answer fulfilled with a pending import-promise: the listener gets desc:export
  h.rx(deliver(dE(0), [sym('fetch'), bytes('first')], 5, false));
  h.run();
  h.rx(deliver(dA(5), [IP(6)], 6, false));
  h.run();
  h.rx(listen(dA(6), dIO(7)));
  assert.deepStrictEqual(h.take(), [note(7, 'fulfill', E(6)), gcE([7], [1])]);
  // a question broken by its resolver
  const p = S.makePromise();
  const fw = S.send(p.promise, [], { answer: true });
  S.resolve(p.resolver, S.bootstrap());
  const out = h.take();
  assert.equal(out.length, 1);
  const d = out[0];
  assert.ok(d && d.type === 'op:deliver' && d.answerPos === 0 && d.resolveMe !== false);
  const resolverPos = d.resolveMe.position;
  assert.ok(fw);
  S.send(S.bootstrap(), [fw]);
  const exp = h.take()[0];
  assert.ok(exp && exp.type === 'op:deliver');
  h.rx(listen(dE(Number(exportPos(exp.args[0]))), dIO(8)));
  assert.deepStrictEqual(h.take(), [note(8, 'fulfill', A(0)), gcE([8], [1])]);
  h.rx(deliver(dE(resolverPos), [sym('break'), 'peer says no'], false, false));
  h.run();
  h.rx(listen(dE(Number(exportPos(exp.args[0]))), dIO(9)));
  assert.deepStrictEqual(h.take(), [note(9, 'break', 'peer says no'), gcE([9], [1])]);
  assert.deepStrictEqual(S.settlement(fw), { state: 'broken', reason: 'peer says no' });
});

function exportPos(x: unknown): bigint {
  if (typeof x === 'object' && x !== null && 'fields' in x && Array.isArray(x.fields) && typeof x.fields[0] === 'bigint') return x.fields[0];
  throw new Error('not a descriptor');
}

test('SES-NOT-1, SES-SND-3: notifying with a released question sends unpassable value', () => {
  const h = established();
  const S = h.S;
  const q = S.send(S.bootstrap(), [], { answer: true });
  assert.ok(q);
  const p = S.makePromise();
  S.resolve(p.resolver, q);
  S.send(S.bootstrap(), [p.promise]);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [], 0, dIO(1)), deliver(dE(0), [IP(2)], false, false)]);
  S.release(q);
  assert.deepStrictEqual(h.take(), [gcA([0])]);
  h.rx(listen(dE(2), dIO(5)));
  assert.deepStrictEqual(h.take(), [note(5, 'break', err('unpassable value')), gcE([5], [1])]);
});

test('SES-NOT-1, SES-GC-2: in state ended a notification does nothing', () => {
  const h = established();
  const S = h.S;
  const p = S.makePromise();
  S.send(S.bootstrap(), [p.promise]);
  h.rx(listen(dE(1), dIO(5)));
  h.rx(deliver(dE(1), [], false, dIO(6)));
  S.disconnected();
  h.take();
  S.resolve(p.resolver, S.makeObject(() => 1n));
  h.run();
  assert.deepStrictEqual(h.take(), []);
});

test('SES-LSN-1: op:listen checks to, then the resolver; notifies within receive', () => {
  const a = established();
  a.rx(listen(dE(9), { type: 'desc:import-promise', position: 0 }));
  assert.deepStrictEqual(a.take(), [abortOp('UNKNOWN_EXPORT')]);
  const b = established();
  b.rx(listen(dE(0), dIO(3)));
  assert.deepStrictEqual(b.take(), [note(3, 'fulfill', IO(0)), gcE([3], [1])]);
  assert.equal(b.TURNS.length, 0);
});

test('SES-LSN-2: wantsPartial has no effect', () => {
  const run = (wp: boolean): unknown[] => {
    const h = established();
    const p = h.S.makePromise();
    h.S.send(h.S.bootstrap(), [p.promise]);
    h.rx(listen(dE(1), dIO(4), wp));
    h.rx(listen(dE(0), dIO(5), wp));
    h.S.resolve(p.resolver, 'v');
    return [...h.take(), h.S.state];
  };
  assert.deepStrictEqual(run(true), run(false));
});

test('SES-SND-1: send without answer returns undefined and copies the arguments', () => {
  const h = established();
  const S = h.S;
  const seen: ValueList[] = [];
  const o = S.makeObject((args) => { seen.push(args); return 1n; });
  const args: Value[] = ['a', 'b'];
  assert.equal(S.send(o, args), undefined);
  assert.equal(S.send(o, args, {}), undefined);
  assert.equal(S.send(o, args, { answer: false }), undefined);
  args.push('c');
  h.run();
  assert.deepStrictEqual(seen, [['a', 'b'], ['a', 'b'], ['a', 'b']]);
  assert.ok(seen.every((s) => Object.isFrozen(s)));
  assert.deepStrictEqual(h.take(), []);
});

test('SES-SND-2: answer positions count from 0 and are never reused; a local target gives a promise', () => {
  const h = established();
  const S = h.S;
  const q0 = S.send(S.bootstrap(), ['a'], { answer: true });
  assert.ok(q0);
  S.release(q0);
  const q1 = S.send(S.bootstrap(), ['b'], { answer: true });
  assert.ok(q1);
  assert.equal(q1.type, 'question');
  assert.notEqual(q1, q0);
  assert.deepStrictEqual(h.take(), [
    deliver(dE(0), ['a'], 0, dIO(1)), gcA([0]), deliver(dE(0), ['b'], 1, dIO(2)),
  ]);
  const local = S.send(S.makeObject(() => 1n), [], { answer: true });
  assert.ok(local);
  assert.equal(local.type, 'promise');
  const q2 = S.send(q1, ['c'], { answer: true });
  assert.ok(q2);
  assert.equal(q2.type, 'question');
  assert.deepStrictEqual(h.take(), [deliver(dA(1), ['c'], 2, dIO(3))]);
});

test('SES-SET-1: whenSettled on a settled Ref enqueues a turn; on a chain it follows the new End', () => {
  const h = established();
  const S = h.S;
  const o = S.makeObject(() => 1n);
  S.whenSettled(o, h.rec('o'));
  assert.equal(h.TURNS.length, 1);
  assert.deepStrictEqual(h.SETTLED, []);
  h.run();
  assert.deepStrictEqual(h.SETTLED, [['o', { state: 'fulfilled', value: o }]]);
  const a = S.makePromise();
  const b = S.makePromise();
  S.whenSettled(a.promise, h.rec('a'));
  S.resolve(a.resolver, b.promise);
  assert.equal(h.TURNS.length, 0, 'still pending at the new End');
  S.resolve(b.resolver, 'done');
  assert.equal(h.TURNS.length, 1);
  h.run();
  assert.deepStrictEqual(h.SETTLED[1], ['a', { state: 'fulfilled', value: 'done' }]);
});

test('SES-SET-1: one op:listen per import-promise, even across several whenSettled calls', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const ip = refAt(hand(h, hold, [IP(6)]), 0);
  h.take();
  S.whenSettled(ip, h.rec('1'));
  S.whenSettled(ip, h.rec('2'));
  assert.deepStrictEqual(h.take(), [listen(dE(6), dIO(2))]);
  const p = S.makePromise();
  S.resolve(p.resolver, ip);
  S.whenSettled(p.promise, h.rec('3'));
  assert.deepStrictEqual(h.take(), []);
  h.rx(deliver(dE(2), [sym('fulfill'), 'x'], false, false));
  h.run();
  assert.deepStrictEqual(h.SETTLED.map((s) => s[0]), ['1', '2', '3']);
  assert.deepStrictEqual(h.SETTLED.map((s) => s[1]), [1, 2, 3].map(() => ({ state: 'fulfilled', value: 'x' })));
});

test('SES-SET-1: what a settlement callback throws propagates out of its turn unchanged', () => {
  const h = established();
  const S = h.S;
  const marker = new Error('from callback');
  const o = S.makeObject(() => 1n);
  S.whenSettled(o, () => { throw marker; });
  const turn = h.TURNS.shift();
  assert.ok(turn);
  assert.throws(() => turn(), (e: unknown) => e === marker);
  S.whenSettled(o, h.rec('after'));
  h.run();
  assert.equal(h.SETTLED.length, 1);
});

test('SES-SET-2: settlement returns a new frozen object of the right shape for every kind of Ref, with no effect', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const [io, ip] = [refAt(hand(h, hold, [IO(5)]), 0), refAt(hand(h, hold, [IP(6)]), 0)];
  h.take();
  const o = S.makeObject(() => 1n);
  const p = S.makePromise();
  const q = S.send(S.bootstrap(), [], { answer: true });
  assert.ok(q);
  h.take();
  const turns = h.TURNS.length;
  const cases: [Ref, Settlement][] = [
    [o, { state: 'fulfilled', value: o }],
    [p.resolver, { state: 'fulfilled', value: p.resolver }],
    [io, { state: 'fulfilled', value: io }],
    [S.bootstrap(), { state: 'fulfilled', value: S.bootstrap() }],
    [ip, { state: 'pending' }],
    [q, { state: 'pending' }],
    [p.promise, { state: 'pending' }],
  ];
  for (const [r, expected] of cases) {
    const s1 = S.settlement(r);
    const s2 = S.settlement(r);
    assert.deepStrictEqual(s1, expected);
    assert.ok(Object.isFrozen(s1));
    assert.notEqual(s1, s2);
    if (s1.state === 'fulfilled' && expected.state === 'fulfilled') assert.equal(s1.value, expected.value);
  }
  assert.deepStrictEqual(h.take(), []);
  assert.equal(h.TURNS.length, turns);
});

void Ref;
