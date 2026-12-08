// Adversary tests (hole session-0027, mutation round 2026-12-08, from peer-faults.test.ts),
// kept apart from the blind checks until the node's next revision promotes them:
// peer faults, their order and check-before-apply (SES-DLV-1, SES-IMP-1, SES-GC-6,
// SES-GC-7, SES-FL-3, SES-ERR-2, SES-ERR-3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SessionOptions } from '../index.ts';
import { E, IO, IP, deliver, sym, gcE, gcA, flushOp, getOp } from './fixtures.ts';
import { world, START_P, bytes } from './adv-helpers.ts';

function est(extra: Partial<Omit<SessionOptions, 'output'>> = {}) {
  const w = world();
  const S = w.open('S', extra);
  S.receive(START_P);
  w.take();
  return { w, S };
}

test('SES-GC-6: an op:gc-exports naming one export twice is checked against what remains after the earlier entry (GC_DELTA)', () => {
  const { w, S } = est();
  const o = w.V.makeObject(() => true);
  w.V.send(S.bootstrap(), [o]); // export 1, count 1
  w.V.send(S.bootstrap(), [o]); // count 2
  w.take();
  S.receive(gcE([1, 1], [1, 2]));
  assert.equal(S.endReason, 'GC_DELTA');
});

test('SES-GC-7: a position listed twice in one op:gc-answers is GC_UNKNOWN_ANSWER', () => {
  const { w, S } = est();
  S.receive(deliver(E(0), [sym('x')], 0, false));
  w.take();
  S.receive(gcA([0, 0]));
  assert.equal(S.endReason, 'GC_UNKNOWN_ANSWER');
});

test('SES-IMP-1, SES-DLV-1: a resolveMe whose kind differs from an earlier occurrence of its position in args is IMPORT_KIND, with no turn', () => {
  const { w, S } = est();
  S.receive(deliver(E(0), [IP(7)], false, IO(7)));
  assert.equal(S.endReason, 'IMPORT_KIND');
  assert.equal(w.turns.length, 0);
});

test('SES-IMP-1: an occurrence whose kind differs from the live entry, in a later operation, is IMPORT_KIND', () => {
  const { S } = est();
  S.receive(deliver(E(0), [IO(7)], false, false));
  assert.equal(S.state, 'established');
  S.receive(deliver(E(0), [IP(7)], false, false));
  assert.equal(S.endReason, 'IMPORT_KIND');
});

test('SES-IMP-1, SES-DLV-1, SES-ERR-3: a resolveMe whose kind differs from the live entry is IMPORT_KIND, with no turn', () => {
  const { w, S } = est();
  S.receive(deliver(E(0), [IO(7)], false, false));
  w.run();
  S.receive(deliver(E(0), [sym('x')], 3, IP(7)));
  assert.equal(S.endReason, 'IMPORT_KIND');
  assert.equal(w.turns.length, 0);
});

test('SES-FL-3, SES-ERR-3: an op:flush whose confirm has the wrong kind is IMPORT_KIND and enqueues no flush turn', () => {
  const { w, S } = est();
  const p = w.V.makePromise();
  w.V.send(S.bootstrap(), [p.resolver]); // resolver at export 1
  S.receive(deliver(E(0), [IO(7)], false, false));
  w.run();
  S.receive(flushOp(E(1), IP(7)));
  assert.equal(S.endReason, 'IMPORT_KIND');
  assert.equal(w.turns.length, 0);
});

test('SES-FL-3, SES-TURN-1: op:flush is answered in a turn, not inside receive', () => {
  const { w, S } = est();
  const p = w.V.makePromise();
  w.V.send(S.bootstrap(), [p.resolver]);
  w.take();
  S.receive(flushOp(E(1), IO(7)));
  assert.deepEqual(w.take(), []);
  assert.equal(w.turns.length, 1);
});

test('SES-BOOT-1: [fetch] alone and [fetch, bytes, extra] break the answer with bad fetch arguments and call neither fetch nor bootstrapMethods', () => {
  let called = 0;
  const { w, S } = est({ fetch: () => { called++; return undefined; }, bootstrapMethods: () => { called++; return true; } });
  S.receive(deliver(E(0), [sym('fetch')], 0, false));
  S.receive(deliver(E(0), [sym('fetch'), bytes('x'), 1n], 1, false));
  w.run();
  assert.equal(called, 0);
});

test('SES-END-2: disconnected() emits nothing', () => {
  const { w, S } = est();
  S.disconnected();
  assert.deepEqual(w.take(), []);
});

test('SES-ERR-4, SES-DLV-1: op:get to an unknown export is UNKNOWN_EXPORT', () => {
  const { S } = est();
  S.receive(getOp(E(99), 'f', 0));
  assert.equal(S.endReason, 'UNKNOWN_EXPORT');
});

test('SES-ERR-4, SES-DLV-1: op:get whose newAnswerPos is a live answer is ANSWER_IN_USE', () => {
  const { S } = est();
  S.receive(deliver(E(0), [sym('x')], 0, false));
  S.receive(getOp(E(0), 'f', 0));
  assert.equal(S.endReason, 'ANSWER_IN_USE');
});

test('SES-DLV-1, SES-ERR-2, SES-ERR-3: an op:deliver whose args name an unknown export is UNKNOWN_EXPORT, with no turn', () => {
  const { w, S } = est();
  S.receive(deliver(E(0), [E(99)], false, false));
  assert.equal(S.endReason, 'UNKNOWN_EXPORT');
  assert.equal(w.turns.length, 0);
});

test('SES-FL-3, SES-ERR-2, SES-ERR-3: an op:flush to the bootstrap object is FLUSH_NOT_RESOLVER and enqueues no turn', () => {
  const { w, S } = est();
  S.receive(flushOp(E(0), IO(7)));
  assert.equal(S.endReason, 'FLUSH_NOT_RESOLVER');
  assert.equal(w.turns.length, 0);
});
