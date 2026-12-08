// Adversary tests (hole session-0023), kept apart from the blind checks until
// the node's next revision promotes them. Contract, "Values": every Value the
// engine hands out (handler arguments, settlement values and reasons, the
// Values passed to the hooks) is deeply frozen except its Uint8Arrays. Two
// Values handed out are checked here: a Value an import hook returned, placed
// in a handler's arguments (SES-HOOK-2, SES-VAL-2), and a handoff descriptor
// the application passed to resolve() (SES-SET-2, SES-RSV-1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { descToSyrup } from '../../messages/index.ts';
import type { DescHandoffGive } from '../../messages/index.ts';
import { createVat } from '../index.ts';
import type { Turn, ValueList } from '../index.ts';
import { kp, loc, startOf, deliver, E } from './fixtures.ts';

const START_P = startOf(2, loc('peer-p'), 'adv-frozen-values P');
const giveDesc = (): DescHandoffGive => ({
  type: 'desc:handoff-give', receiverKey: kp(2).publicKey, exporterLocation: loc('peer-x'),
  session: new Uint8Array(32).fill(0x11), gifterSide: new Uint8Array(32).fill(0x22), giftId: new Uint8Array([1, 2]),
});

/** Deeply frozen except Uint8Arrays. */
function deeplyFrozen(x: unknown, seen = new Set<unknown>()): boolean {
  if (typeof x !== 'object' || x === null || x instanceof Uint8Array || seen.has(x)) return true;
  seen.add(x);
  if (!Object.isFrozen(x)) return false;
  return Object.values(x).every((v) => deeplyFrozen(v, seen));
}

test('SES-HOOK-2, SES-VAL-2: a Value the import hook returned is deeply frozen in the handler\'s arguments', () => {
  const turns: Turn[] = [];
  let args: ValueList | undefined;
  const vat = createVat({ enqueue: (t) => { turns.push(t); }, importHook: () => ['from the hook', ['inner']] });
  const S = vat.openSession({ keyPair: kp(1), location: loc('me'), output: () => {}, bootstrapMethods: (a) => { args = a; return true; } });
  S.receive(START_P);
  S.receive(deliver(E(0), [descToSyrup(giveDesc())], false, false));
  for (const t of turns.splice(0)) t();
  assert.deepEqual(args, [['from the hook', ['inner']]]);
  assert.ok(deeplyFrozen(args), 'the handler\'s arguments are not deeply frozen: the hook\'s list is handed out unfrozen');
});

test('SES-SET-2, SES-RSV-1: a settlement value holding a handoff descriptor the application passed is deeply frozen', () => {
  const vat = createVat({ enqueue: () => {} });
  const { promise, resolver } = vat.makePromise();
  vat.resolve(resolver, [giveDesc()]);
  const s = vat.settlement(promise);
  assert.equal(s.state, 'fulfilled');
  assert.ok(deeplyFrozen(s), 'settlement value is not deeply frozen: the descriptor object is handed out as given, unfrozen');
});
