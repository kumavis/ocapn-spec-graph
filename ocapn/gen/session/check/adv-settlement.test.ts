// Adversary test (hole session-0027, mutation round 2026-12-08, from settlement.test.ts),
// kept apart from the blind checks until the node's next revision promotes it:
// settlement(r) is a new frozen object in every state (SES-SET-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './adv-helpers.ts';

test('SES-SET-2: settlement() of a broken promise, of an object, of a fulfilled and of a pending promise is a frozen object', () => {
  const w = world();
  const b = w.V.makePromise();
  w.V.breakPromise(b.resolver, 'no');
  const f = w.V.makePromise();
  w.V.resolve(f.resolver, 1n);
  const pend = w.V.makePromise();
  const o = w.V.makeObject(() => true);
  for (const [name, r] of [['broken', b.promise], ['object', o], ['fulfilled', f.promise], ['pending', pend.promise], ['resolver', b.resolver]] as const) {
    assert.ok(Object.isFrozen(w.V.settlement(r)), `${name}: settlement is not frozen`);
  }
});
