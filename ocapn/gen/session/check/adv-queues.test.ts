// Adversary tests (hole session-0027, mutation round 2026-12-08, from queues.test.ts),
// kept apart from the blind checks until the node's next revision promotes them:
// messages and callbacks queued on a promise that is fulfilled with another pending
// promise which already has its own (SES-PRM-1, SES-RTE-1, SES-SET-1), and Refs
// handed out frozen (SES-API-6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Value } from '../index.ts';
import { world, get } from './adv-helpers.ts';

test('SES-PRM-1, SES-RTE-1: messages queued on p, fulfilled with a pending promise e that has its own queue, follow e\'s messages and none is lost', () => {
  const w = world();
  const got: Value[] = [];
  const o = w.V.makeObject((args) => { got.push(args[0]!); return true; });
  const e = w.V.makePromise();
  const p = w.V.makePromise();
  w.V.send(e.promise, ['e1']);
  w.V.send(e.promise, ['e2']);
  w.V.send(p.promise, ['p1']);
  w.V.resolve(p.resolver, e.promise);
  w.V.send(p.promise, ['p2']);
  w.V.resolve(e.resolver, o);
  w.run();
  assert.deepEqual(got, ['e1', 'e2', 'p1', 'p2']);
});

test('SES-PRM-1, SES-SET-1: callbacks registered on p, fulfilled with a pending promise e that has its own callbacks, all run once e is resolved', () => {
  const w = world();
  const got: string[] = [];
  const e = w.V.makePromise();
  const p = w.V.makePromise();
  w.V.whenSettled(e.promise, () => { got.push('e'); });
  w.V.whenSettled(p.promise, () => { got.push('p'); });
  w.V.resolve(p.resolver, e.promise);
  w.V.resolve(e.resolver, 1n);
  w.run();
  assert.deepEqual(got.sort(), ['e', 'p']);
});

test('SES-API-6 (Contract Values): a Ref handed out in a Value is frozen', () => {
  const w = world();
  const o = w.V.makeObject(() => true);
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, [o]);
  const s = w.V.settlement(p.promise);
  assert.ok(Object.isFrozen(get(get(s, 'value'), 0)));
  assert.ok(Object.isFrozen(o));
});

test('SES-PRM-1, SES-PRM-2: messages queued on p are broken with e\'s reason when p is fulfilled with an already broken promise e', () => {
  const w = world();
  const e = w.V.makePromise();
  const reason = ['why'];
  w.V.breakPromise(e.resolver, reason);
  const p = w.V.makePromise();
  const a = w.V.send(p.promise, ['m'], { answer: true });
  w.V.resolve(p.resolver, e.promise);
  w.run();
  const s = w.V.settlement(a!);
  assert.equal(s.state, 'broken');
  assert.deepEqual(get(s, 'reason'), reason);
});
