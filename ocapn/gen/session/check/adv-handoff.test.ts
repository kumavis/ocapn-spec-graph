// Adversary tests (hole session-0027, mutation round 2026-12-08, from handoff.test.ts),
// kept apart from the blind checks until the node's next revision promotes them:
// handoff descriptors the application passes are written as themselves (SES-VAL-3)
// and handed out frozen; a faulty operation calls no import hook (SES-ERR-2, SES-HOOK-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { descToSyrup } from '../../messages/index.ts';
import type { DescHandoffGive, DescHandoffReceive, DescSigEnvelope } from '../../messages/index.ts';
import { E, deliver, kp, SEED_P, LOC_P } from './fixtures.ts';
import { world, deeplyFrozen, START_P, bytes } from './adv-helpers.ts';

const give = (): DescHandoffGive => ({
  type: 'desc:handoff-give', receiverKey: kp(SEED_P).publicKey, exporterLocation: LOC_P,
  session: new Uint8Array(32).fill(0x11), gifterSide: new Uint8Array(32).fill(0x22), giftId: bytes('gift'),
});
const env = (): DescSigEnvelope<DescHandoffGive> => ({ type: 'desc:sig-envelope', signed: give(), signature: new Uint8Array(64).fill(5) });
const recv = (): DescHandoffReceive => ({
  type: 'desc:handoff-receive', receivingSession: new Uint8Array(32).fill(3), receivingSide: new Uint8Array(32).fill(4),
  handoffCount: 1, signedGive: env(),
});

test('SES-VAL-3: a desc:sig-envelope (over a give and over a receive), a desc:handoff-give with location hints and a desc:handoff-receive the application sends are written on the session as descToSyrup of themselves', () => {
  const w = world();
  const S = w.open('S');
  S.receive(START_P);
  w.take();
  const envR = (): DescSigEnvelope<DescHandoffReceive> => ({ type: 'desc:sig-envelope', signed: recv(), signature: new Uint8Array(64).fill(6) });
  w.V.send(S.bootstrap(), [env(), recv(), give(), envR()]);
  assert.deepEqual(w.take(), [{ S: deliver(E(0), [descToSyrup(env()), descToSyrup(recv()), descToSyrup(give()), descToSyrup(envR())], false, false) }]);
});

test('SES-RSV-1, SES-SET-2 (Contract Values): a desc:sig-envelope and a desc:handoff-receive the application resolves with are handed out deeply frozen', () => {
  const w = world();
  for (const d of [env(), recv()]) {
    const p = w.V.makePromise();
    w.V.resolve(p.resolver, [d]);
    const s = w.V.settlement(p.promise);
    assert.ok(deeplyFrozen(s), `${d.type}: the settlement value is not deeply frozen`);
  }
});

test('SES-ERR-2, SES-DLV-1, SES-HOOK-2: an op:deliver to an unknown export carrying a handoff descriptor aborts and calls no import hook', () => {
  let calls = 0;
  const w = world({ importHook: () => { calls++; return undefined; } });
  const S = w.open('S');
  S.receive(START_P);
  S.receive(deliver(E(9), [descToSyrup(give())], false, false));
  assert.equal(S.endReason, 'UNKNOWN_EXPORT');
  assert.equal(calls, 0);
  assert.equal(w.turns.length, 0);
});
