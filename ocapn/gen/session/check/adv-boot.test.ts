// Adversary tests (hole session-0027, mutation round 2026-12-08, from boot.test.ts),
// kept apart from the blind checks until the node's next revision promotes them:
// the bootstrap object's fetch (SES-BOOT-1, SES-BOOT-2, SES-VAL-4) and routing to a
// broken promise (SES-RTE-1, SES-PRM-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVat } from '../index.ts';
import { E, IO, deliver, sym, err, gcE } from './fixtures.ts';
import { world, START_P, bytes, get } from './adv-helpers.ts';

test('SES-BOOT-1, SES-BOOT-2: a fetch delivery calls fetch once and not bootstrapMethods', () => {
  let fetched = 0; let methods = 0;
  const w = world();
  const o = w.V.makeObject(() => true);
  const S = w.open('S', { fetch: () => { fetched++; return o; }, bootstrapMethods: () => { methods++; return true; } });
  S.receive(START_P);
  S.receive(deliver(E(0), [sym('fetch'), bytes('x')], 0, false));
  w.run();
  assert.equal(fetched, 1);
  assert.equal(methods, 0);
});

test('SES-BOOT-1: with no fetch option a fetch breaks the answer with unknown swiss number', () => {
  const w = world();
  const S = w.open('S');
  S.receive(START_P);
  w.take();
  S.receive(deliver(E(0), [sym('fetch'), bytes('x')], 0, IO(3)));
  w.run();
  assert.deepEqual(w.take(), [{ S: deliver(E(3), [sym('break'), err('unknown swiss number')], false, false) }, { S: gcE([3], [1]) }]);
});

test('SES-BOOT-1, SES-VAL-4: a fetch that returns a Ref of another Vat breaks the answer with unpassable value', () => {
  const other = createVat({ enqueue: () => {} });
  const foreign = other.makeObject(() => true);
  const w = world();
  const S = w.open('S', { fetch: () => foreign });
  S.receive(START_P);
  w.take();
  S.receive(deliver(E(0), [sym('fetch'), bytes('x')], 0, IO(3)));
  w.run();
  assert.deepEqual(w.take(), [{ S: deliver(E(3), [sym('break'), err('unpassable value')], false, false) }, { S: gcE([3], [1]) }]);
});

test('SES-RTE-1, SES-PRM-2: a message the application sends to an already broken promise has its answer broken with the same reason (===)', () => {
  const w = world();
  const p = w.V.makePromise();
  w.V.breakPromise(p.resolver, ['why']);
  const reason = get(w.V.settlement(p.promise), 'reason');
  const a = w.V.send(p.promise, ['m'], { answer: true });
  const s = w.V.settlement(a!);
  assert.equal(s.state, 'broken');
  assert.equal(get(s, 'reason'), reason);
});
