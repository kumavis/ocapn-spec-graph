// Adversary tests (hole session-0027, mutation round 2026-12-08, from hs6.test.ts),
// kept apart from the blind checks until the node's next revision promotes them:
// one session per peer (SES-HS-6, SES-HS-3, SES-HS-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kp, SEED_X, LOC_P } from './fixtures.ts';
import { world, LOC_X, START_P, START_S } from './adv-helpers.ts';

test('SES-HS-6, SES-HS-3: a session opened with accepted: true and an expectedPeer is not dialled: it compares the dialled sessions and beats one with a smaller public identifier', () => {
  const w = world();
  // O: dialled to LOC_P with key X (the smallest); N: accepted, with expectedPeer.
  const O = w.open('O', { keyPair: kp(SEED_X), expectedPeer: LOC_P });
  const N = w.open('N', { accepted: true, expectedPeer: LOC_P });
  w.take();
  N.receive(START_P); // key P: comparePublicIds(X, P) === -1, so O is ended
  assert.equal(O.state, 'ended');
  assert.equal(O.endReason, 'CROSSED_HELLOS');
  assert.equal(N.state, 'established');
  assert.deepEqual(w.take(), [{ O: { type: 'op:abort', reason: 'CROSSED_HELLOS' } }, { N: START_S }]);
});

test('SES-HS-6: a dialled session that became established and then ended is not compared as crossed hellos with a later session from that peer', () => {
  const w = world();
  const O = w.open('O', { expectedPeer: LOC_P }); // key S, the greatest: it would win a comparison
  O.receive(START_P);
  assert.equal(O.state, 'established');
  O.disconnected();
  const N = w.open('N');
  N.receive(START_P);
  assert.equal(N.state, 'established', `N ended with ${N.endReason}`);
});

test('SES-HS-6: an established session that ended no longer makes a later session from that peer a duplicate', () => {
  const w = world();
  const O = w.open('O');
  O.receive(START_P);
  O.abort('bye');
  const N = w.open('N');
  N.receive(START_P);
  assert.equal(N.state, 'established', `N ended with ${N.endReason}`);
});

test('SES-HS-2: a start with this side\'s own key from an unexpected location is SAME_KEY, checked before WRONG_PEER', () => {
  const w = world();
  const S = w.open('S', { expectedPeer: LOC_X });
  S.receive(START_S); // own key, location LOC_S (not LOC_X)
  assert.equal(S.endReason, 'SAME_KEY');
});
