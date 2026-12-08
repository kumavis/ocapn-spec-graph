// Adversary tests (hole session-0027, mutation round 2026-12-08, from question-live.test.ts),
// kept apart from the blind checks until the node's next revision promotes them:
// a released question is not live (SES-EXP-3, SES-REL-2, SES-RTE-1, SES-NOT-1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { E, IO, deliver, listen, sym, err, gcA, gcE } from './fixtures.ts';
import { world, START_P } from './adv-helpers.ts';

test('SES-RTE-1, SES-EXP-3, SES-REL-2: a message routed through a promise to a question the application released is broken with released reference, and nothing is sent', () => {
  const w = world();
  const S = w.open('S');
  S.receive(START_P);
  const q = w.V.send(S.bootstrap(), [sym('a')], { answer: true });
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, q!);
  w.take();
  w.V.release(q!);
  assert.deepEqual(w.take(), [{ S: gcA([0]) }]);
  const a = w.V.send(p.promise, [sym('m')], { answer: true });
  w.V.send(p.promise, [sym('n')]);
  w.run();
  assert.deepEqual(w.take(), []);
  assert.ok(isDeepStrictEqual(w.V.settlement(a!), { state: 'broken', reason: err('released reference') }));
});

test('SES-NOT-1, SES-EXP-3, SES-REL-2: a listener told about a promise fulfilled with a released question of its own session gets break unpassable value', () => {
  const w = world();
  const S = w.open('S');
  S.receive(START_P);
  const q = w.V.send(S.bootstrap(), [sym('a')], { answer: true }); // resolver at export 1
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, q!);
  w.V.send(S.bootstrap(), [p.promise]); // p at export 2
  w.V.release(q!);
  w.take();
  S.receive(listen(E(2), IO(5)));
  assert.deepEqual(w.take(), [
    { S: deliver(E(5), [sym('break'), err('unpassable value')], false, false) },
    { S: gcE([5], [1]) },
  ]);
});
