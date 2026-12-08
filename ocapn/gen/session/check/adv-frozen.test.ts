// Adversary tests (hole session-0027, mutation round 2026-12-08, from frozen.test.ts),
// kept apart from the blind checks until the node's next revision promotes them:
// the Contract's "Values" rule (every Value handed out is deeply frozen except its
// Uint8Arrays) on the paths the blind checks do not reach. (The tests of hole
// session-0023 on the same rule are in adv-frozen-values.test.ts.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { peerLocator } from '../../locators/index.ts';
import type { DescHandoffGive, DescHandoffReceive } from '../../messages/index.ts';
import { E, deliver, sym, kp, SEED_P } from './fixtures.ts';
import { world, deeplyFrozen, START_P, bytes } from './adv-helpers.ts';

const LOC_H = peerLocator('tcp-testing-only', 'peer-h', [['host', '10.0.0.1'], ['port', '9']]);
const give = (): DescHandoffGive => ({
  type: 'desc:handoff-give', receiverKey: kp(SEED_P).publicKey, exporterLocation: LOC_H,
  session: new Uint8Array(32).fill(0x11), gifterSide: new Uint8Array(32).fill(0x22), giftId: bytes('gift'),
});
const receiveDesc = (): DescHandoffReceive => ({
  type: 'desc:handoff-receive', receivingSession: new Uint8Array(32).fill(3), receivingSide: new Uint8Array(32).fill(4),
  handoffCount: 1, signedGive: { type: 'desc:sig-envelope', signed: give(), signature: new Uint8Array(64).fill(5) },
});

test('SES-OBJ-1, SES-SET-2 (Contract Values): the Value a handler returns is handed out deeply frozen as the answer\'s settlement value', () => {
  const w = world();
  const o = w.V.makeObject(() => [['inner'], { kind: 'record', label: sym('r'), fields: ['f'] }]);
  const a = w.V.send(o, [], { answer: true });
  w.run();
  const s = w.V.settlement(a!);
  assert.equal(s.state, 'fulfilled');
  assert.ok(deeplyFrozen(s), 'the settlement value is not deeply frozen');
});

test('SES-RSV-1, SES-SET-2 (Contract Values): a record and a struct the application resolves with are handed out deeply frozen', () => {
  const w = world();
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, [
    { kind: 'record', label: sym('r'), fields: ['f', ['g']] },
    { kind: 'struct', entries: [['k', ['v']]] },
  ]);
  const s = w.V.settlement(p.promise);
  assert.ok(deeplyFrozen(s), 'the settlement value is not deeply frozen');
});

test('SES-SND-1, SES-OBJ-1 (Contract Values): a struct sent by the application reaches the handler deeply frozen', () => {
  const w = world();
  let got: unknown;
  const o = w.V.makeObject((args) => { got = args; return true; });
  w.V.send(o, [{ kind: 'struct', entries: [['k', 'v']] }]);
  w.run();
  assert.ok(deeplyFrozen(got), 'the handler\'s arguments are not deeply frozen');
});

test('SES-VAL-2, SES-OBJ-1 (Contract Values): a struct received in args reaches the handler deeply frozen', () => {
  let got: unknown;
  const w = world();
  const S = w.open('S', { bootstrapMethods: (args) => { got = args; return true; } });
  S.receive(START_P);
  S.receive(deliver(E(0), [{ kind: 'struct', entries: [['k', 'v'], [sym('s'), ['x']]] }], false, false));
  w.run();
  assert.ok(got !== undefined);
  assert.ok(deeplyFrozen(got), 'the handler\'s arguments are not deeply frozen');
});

test('SES-RSV-1, SES-SET-2 (Contract Values): a handoff-give with location hints and a handoff-receive the application passes are handed out deeply frozen', () => {
  const w = world();
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, [give(), receiveDesc()]);
  const s = w.V.settlement(p.promise);
  assert.ok(deeplyFrozen(s), 'the settlement value is not deeply frozen');
});
