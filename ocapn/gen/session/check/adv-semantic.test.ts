// Adversary tests (hole session-0027, mutation round 2026-12-08, from semantic.test.ts),
// kept apart from the blind checks until the node's next revision promotes them:
// the flush response's End (SES-FL-5), promise cycles through a chain (SES-PRM-3),
// the order of export positions of a question (SES-SND-2, SES-VAL-3), and export
// positions never reused (SES-EXP-1).
// The promise-cycle test is killed by a mutant that loops for ever: as in the
// original, it relies on the runner's timeout for that mutant, and on the
// unmutated code it ends at once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symbol } from '../../syrup/index.ts';
import type { Session } from '../index.ts';
import { E, A, IO, deliver, sym, err, gcE, flushOp } from './fixtures.ts';
import { world, START_P, START_C, bytes, get } from './adv-helpers.ts';

test('SES-FL-5, SES-FL-6: the flush response passes End of the flush target taken when its turn runs, past a promise the target was fulfilled with since', () => {
  const w = world();
  let T: Session | undefined;
  const fwd = w.V.makeObject(() => w.V.send(T!.bootstrap(), [sym('y1')], { answer: true })!);
  const S = w.open('S', { flush: true, fetch: () => fwd });
  S.receive(START_P);
  T = w.open('T');
  T.receive(START_C);
  S.receive(deliver(E(0), [sym('fetch'), bytes('fwd')], 0, false));
  S.receive(deliver(A(0), [], 1, IO(1)));
  w.run();
  T.receive(flushOp(E(1), IO(7)));   // T's peer flushes the question y1: it is fulfilled with a new promise f
  w.run();
  T.receive(deliver(E(2), [sym('fulfill'), E(0)], false, false)); // f fulfilled with T's bootstrap object
  w.run();
  w.take();
  S.receive(deliver(E(1), [sym('fulfill'), IO(3)], false, false)); // the response to S's flush
  w.run();
  const out = w.take();
  const op = get(out[0], 'S');
  assert.equal(get(op, 'type'), 'op:deliver');
  assert.equal(get(get(op, 'args'), 0), sym('fulfill'));
  assert.equal(get(get(get(op, 'args'), 1), 'label'), symbol('desc:import-object'), 'End(e) is T\'s bootstrap object, a local object');
});

test('SES-PRM-3, SES-PRM-1: fulfilling p with q, which is fulfilled with p, breaks p with promise cycle', () => {
  const w = world();
  const p = w.V.makePromise();
  const q = w.V.makePromise();
  w.V.resolve(q.resolver, p.promise);
  w.V.resolve(p.resolver, q.promise);
  assert.deepEqual(w.V.settlement(p.promise), { state: 'broken', reason: err('promise cycle') });
});

test('SES-SND-2, SES-VAL-3, SES-EXP-1: a question\'s args are written before its resolver\'s export position is allocated', () => {
  const w = world();
  const S = w.open('S');
  S.receive(START_P);
  w.take();
  const o = w.V.makeObject(() => true);
  w.V.send(S.bootstrap(), [o], { answer: true });
  assert.deepEqual(w.take(), [{ S: deliver(E(0), [IO(1)], 0, IO(2)) }]);
});

test('SES-EXP-1, SES-GC-5: a Ref written again after its export was collected gets a new position, never the old one', () => {
  const w = world();
  const S = w.open('S');
  S.receive(START_P);
  const o = w.V.makeObject(() => true);
  w.V.send(S.bootstrap(), [o]);
  S.receive(gcE([1], [1]));
  w.take();
  w.V.send(S.bootstrap(), [o]);
  assert.deepEqual(w.take(), [{ S: deliver(E(0), [IO(2)], false, false) }]);
});
