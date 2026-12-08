// Adversary tests (hole session-0027, mutation round 2026-12-08, from ending.test.ts),
// kept apart from the blind checks until the node's next revision promotes them:
// what ends with a session (SES-END-3, SES-TURN-2, SES-RTE-1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import type { Ref, Value } from '../index.ts';
import { E, A, IO, deliver, sym, err, abortOp } from './fixtures.ts';
import { world, START_P, bytes, asRef } from './adv-helpers.ts';

test('SES-END-3: ending breaks the session\'s pending questions in the order they were created', () => {
  const w = world();
  const S = w.open('S');
  S.receive(START_P);
  const order: string[] = [];
  const q1 = w.V.send(S.bootstrap(), [sym('a')], { answer: true });
  const q2 = w.V.send(S.bootstrap(), [sym('b')], { answer: true });
  w.V.whenSettled(q2!, () => { order.push('q2'); });
  w.V.whenSettled(q1!, () => { order.push('q1'); });
  S.receive(abortOp('bye'));
  w.run();
  assert.deepEqual(order, ['q1', 'q2']);
});

test('SES-END-3: a question the application released is not broken when its session ends', () => {
  const w = world();
  const S = w.open('S');
  S.receive(START_P);
  const q = w.V.send(S.bootstrap(), [sym('a')], { answer: true });
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, q!);
  let called = 0;
  w.V.whenSettled(q!, () => { called++; });
  w.V.release(q!);
  S.receive(abortOp('bye'));
  w.run();
  assert.equal(called, 0);
  assert.equal(w.V.settlement(p.promise).state, 'pending');
});

test('SES-TURN-2, SES-OBJ-1: a delivery turn for a message received with an answer position does nothing once its session has ended', () => {
  let ran = 0;
  const marker: { ref: Ref | undefined } = { ref: undefined };
  const w = world();
  const S = w.open('S', { fetch: () => marker.ref });
  marker.ref = w.V.makeObject(() => { ran++; return 1n; });
  S.receive(START_P);
  S.receive(deliver(E(0), [sym('fetch'), bytes('m')], 0, false));
  w.run();
  w.take();
  S.receive(deliver(A(0), [sym('x')], 1, false)); // to the object, through the fulfilled answer
  S.abort('x');
  w.run();
  assert.equal(ran, 0);
});

test('SES-TURN-2, SES-BOOT-1: a fetch received with an answer and a resolveMe calls no fetch once its session has ended', () => {
  let fetched = 0;
  const w = world();
  const S = w.open('S', { fetch: () => { fetched++; return undefined; } });
  S.receive(START_P);
  S.receive(deliver(E(0), [sym('fetch'), bytes('m')], 0, IO(3)));
  S.receive(abortOp('bye'));
  w.run();
  assert.equal(fetched, 0);
});

test('SES-TURN-2: a message received on S that waited at a promise stays received on S: once S has ended, its delivery calls no handler', () => {
  let ran = 0;
  const w = world();
  const p = w.V.makePromise();
  const S = w.open('S', { fetch: () => p.promise });
  S.receive(START_P);
  S.receive(deliver(E(0), [sym('fetch'), bytes('p')], 0, false));
  w.run();
  S.receive(deliver(A(0), [sym('m')], false, false)); // waits at p
  w.run();
  S.abort('x');
  w.V.resolve(p.resolver, w.V.makeObject(() => { ran++; return true; }));
  w.run();
  assert.equal(ran, 0);
});

test('SES-RTE-1: a message routed to a remote target of an ended session T that is also no longer live is broken with err(endReason) of T', () => {
  const w = world();
  let r: Value | undefined;
  const S = w.open('S', { fetch: () => keep });
  const keep = w.V.makeObject((args) => { r = args[0]; return true; });
  S.receive(START_P);
  S.receive(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  w.run();
  S.receive(deliver(A(0), [IO(4)], false, false));
  w.run();
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, r!);
  w.V.release(asRef(r, 'the imported object r')); // entry 4 collected: r is not live
  S.receive(abortOp('bye'));
  const a = w.V.send(p.promise, [], { answer: true });
  w.run();
  assert.ok(isDeepStrictEqual(w.V.settlement(a!), { state: 'broken', reason: err('bye') }), JSON.stringify(w.V.settlement(a!), (_k, v: unknown) => typeof v === 'symbol' ? String(v) : v));
});
