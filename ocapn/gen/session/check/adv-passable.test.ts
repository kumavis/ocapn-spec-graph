// Adversary tests (hole session-0027, mutation round 2026-12-08, from passable.test.ts),
// kept apart from the blind checks until the node's next revision promotes them:
// passable values and the export hook (SES-EXP-3, SES-HOOK-1, SES-NOT-1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { peerLocator } from '../../locators/index.ts';
import { buildStartSession, descToSyrup } from '../../messages/index.ts';
import type { DescHandoffGive } from '../../messages/index.ts';
import type { Value } from '../index.ts';
import { E, A, IO, deliver, listen, sym, err, gcE, kp } from './fixtures.ts';
import { world, START_P, START_C, LOC_X, bytes, td, asRef } from './adv-helpers.ts';

function record_give(): ReturnType<typeof descToSyrup> {
  return descToSyrup({
    type: 'desc:handoff-give', receiverKey: kp('bb'.repeat(32)).publicKey, exporterLocation: LOC_X,
    session: new Uint8Array(32).fill(1), gifterSide: new Uint8Array(32).fill(2), giftId: bytes('g'),
  });
}
/** td(record_give()), the handoff-give the reviewer's export hook returns. */
function hookGive(): DescHandoffGive {
  const d = td(record_give());
  if (d.type !== 'desc:handoff-give') throw new Error('not a handoff-give: ' + d.type);
  return d;
}

test('SES-NOT-1, SES-EXP-3: a listener told about a promise fulfilled with a collected import of its own session gets break unpassable value', () => {
  const w = world();
  let r: Value | undefined;
  const keep = w.V.makeObject((args) => { r = args[0]; return true; });
  const S = w.open('S', { fetch: () => keep });
  S.receive(START_P);
  S.receive(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  w.run();
  S.receive(deliver(A(0), [IO(4)], false, false));
  w.run();
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, r!);
  w.V.send(S.bootstrap(), [p.promise]);
  w.take();
  w.V.release(asRef(r, 'the imported object r'));
  assert.deepEqual(w.take(), [{ S: gcE([4], [1]) }]);
  S.receive(listen(E(1), IO(5)));
  assert.deepEqual(w.take(), [
    { S: deliver(E(5), [sym('break'), err('unpassable value')], false, false) },
    { S: gcE([5], [1]) },
  ]);
});

test('SES-HOOK-1, SES-EXP-3: a Value holding a live Ref of session T and then a Ref of an ended session U is unpassable on S and calls no hook', () => {
  const calls: unknown[] = [];
  const w = world({ exportHook: (ref) => { calls.push(ref); return hookGive(); } });
  const refs: Record<string, Value> = {};
  const mk = (name: string) => w.V.makeObject((args) => { refs[name] = args[0]!; return true; });
  const keepT = mk('t');
  const keepU = mk('u');
  const S = w.open('S');
  const T = w.open('T', { fetch: () => keepT });
  const U = w.open('U', { fetch: () => keepU });
  S.receive(START_P);
  T.receive(START_C);
  U.receive(buildStartSession(kp('aa'.repeat(32)).privateKey, peerLocator('tcp-testing-only', 'peer-y')));
  assert.equal(U.state, 'established');
  T.receive(deliver(E(0), [sym('fetch'), bytes('k')], 0, false));
  U.receive(deliver(E(0), [sym('fetch'), bytes('k')], 0, false));
  w.run();
  T.receive(deliver(A(0), [IO(4)], false, false));
  U.receive(deliver(A(0), [IO(4)], false, false));
  w.run();
  U.disconnected();
  const a = w.V.send(S.bootstrap(), [refs['t']!, refs['u']!], { answer: true });
  w.run();
  assert.equal(calls.length, 0, 'the export hook was called');
  assert.equal(w.V.settlement(a!).state, 'broken');
});

test('SES-RTE-1, SES-HOOK-1: a message to a remote target of an ended session writes nothing there, so its Refs of another session call no export hook', () => {
  const calls: unknown[] = [];
  const w = world({ exportHook: (ref) => { calls.push(ref); return hookGive(); } });
  let u: Value | undefined;
  const keepU = w.V.makeObject((args) => { u = args[0]; return true; });
  const S = w.open('S');
  const U = w.open('U', { fetch: () => keepU });
  S.receive(START_P);
  U.receive(START_C);
  U.receive(deliver(E(0), [sym('fetch'), bytes('k')], 0, false));
  w.run();
  U.receive(deliver(A(0), [IO(4)], false, false));
  w.run();
  const b = S.bootstrap();
  S.abort('x');
  w.V.send(b, [u!]);
  const a = w.V.send(b, [u!], { answer: true });
  w.run();
  assert.equal(calls.length, 0, 'the export hook was called');
  assert.equal(w.V.settlement(a!).state, 'broken');
});

test('SES-NOT-1, SES-HOOK-1: a listener of a session that has ended is not notified: resolving its promise with a Ref of another session calls no export hook', () => {
  const calls: unknown[] = [];
  const w = world({ exportHook: (ref) => { calls.push(ref); return hookGive(); } });
  let u: Value | undefined;
  const keepU = w.V.makeObject((args) => { u = args[0]; return true; });
  const p = w.V.makePromise();
  const S = w.open('S', { fetch: () => p.promise });
  const U = w.open('U', { fetch: () => keepU });
  S.receive(START_P);
  U.receive(START_C);
  U.receive(deliver(E(0), [sym('fetch'), bytes('k')], 0, false));
  w.run();
  U.receive(deliver(A(0), [IO(4)], false, false));
  S.receive(deliver(E(0), [sym('fetch'), bytes('p')], 0, false));
  w.run();
  S.receive(listen(A(0), IO(6))); // registered on p
  S.abort('x');
  w.V.resolve(p.resolver, u!);
  w.run();
  assert.equal(calls.length, 0, 'the export hook was called');
});
