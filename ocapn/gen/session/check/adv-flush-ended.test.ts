// Adversary test (hole session-0027, mutation round 2026-12-08, from flush-ended.test.ts),
// kept apart from the blind checks until the node's next revision promotes it:
// a flush turn of a session that has ended does nothing (SES-FL-3, SES-TURN-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, IO, flushOp } from './fixtures.ts';
import { world, START_P } from './adv-helpers.ts';

test('SES-FL-3, SES-TURN-2: a flush turn that runs after its session ended leaves the flushed promise unresolved', () => {
  const w = world();
  const S = w.open('S');
  S.receive(START_P);
  const p = w.V.makePromise();
  w.V.send(S.bootstrap(), [p.resolver]); // the resolver at export 1
  S.receive(flushOp(E(1), IO(7)));
  assert.equal(w.turns.length, 1);
  S.abort('x');
  w.run();
  assert.equal(w.V.settlement(p.promise).state, 'pending');
  w.V.resolve(p.resolver, 1n);
  assert.deepEqual(w.V.settlement(p.promise), { state: 'fulfilled', value: 1n });
});
