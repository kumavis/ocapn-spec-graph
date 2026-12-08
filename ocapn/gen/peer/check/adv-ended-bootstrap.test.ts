// Adversary test (hole peer-0013, mutation round 2026-12-08, ended-bootstrap), kept apart from the blind
// checks until the node's next revision promotes it.
// PEER-EXP-1: after X has ended, a call of its bootstrapMethods (for a message to X's bootstrap object
// that was not received on X: here one the application sends to the Ref of X's bootstrap object it was
// given) "changes no table and uses no count". With X kept by PEER-END-1 (it ended holding a gift), a
// deposit-gift the application sends to X's bootstrap object after X ended must not add a gift under X:
// a withdrawal of that gift id naming X is then refused 'gifter session ended' (PEER-EXP-3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { Ref } from '../../session/index.ts';
import { descToSyrup, signEnvelope } from '../../messages/index.ts';
import { publicId, keyPairFromSeed } from '../../crypto/index.ts';
import { symbol } from '../../syrup/index.ts';
import { Net, rawKey, deliverOp, toE, toA, E, IO, loc, bytes, answersIn, errText, importObjectPos } from './net.ts';

test('PEER-EXP-1, PEER-END-1, PEER-EXP-3: a deposit sent by the application to a kept ended session\'s bootstrap object adds no gift', () => {
  const net = new Net(Unit);
  const a = net.mk('a');
  const keep: unknown[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { keep.push(args[0]); return true; }));
  const o = a.vat.makeObject(() => 'o');
  const k = keyPairFromSeed(new Uint8Array(32).fill(9));       // the receiver key the gives name
  const r = net.raw('r', rawKey(51, 1), 'a');                   // gifter session R
  const t = net.raw('t', rawKey(51, 2), 'a');                   // receiving session T
  r.start(); t.start();
  const R = r.conn.session!; const T = t.conn.session!;
  // The application gets a Ref of R's bootstrap object (a's export 0 on R).
  r.send(deliverOp(toE(0), [symbol('fetch'), bytes('keep')], 0, false));
  r.send(deliverOp(toA(0), [E(0)], false, false));
  // R deposits a gift, so that R is kept when it ends.
  r.send(deliverOp(toE(0), [symbol('deposit-gift'), bytes('held'), IO(5)], false, false));
  net.go();
  const boot = keep[0];
  assert.ok(boot instanceof Ref, 'the application holds the bootstrap Ref');
  r.abort('bye');
  net.go();
  assert.equal(R.state, 'ended');
  // After R ended: the application deposits under R through R's bootstrap object.
  a.vat.send(boot, [symbol('deposit-gift'), bytes('late'), o]);
  net.go();
  // T withdraws 'late' naming R.
  const give = signEnvelope(r.kp.privateKey, {
    type: 'desc:handoff-give', receiverKey: k.publicKey, exporterLocation: loc('a'),
    session: R.sessionId!, gifterSide: publicId(r.kp.publicKey), giftId: bytes('late'),
  });
  const receive = signEnvelope(k.privateKey, {
    type: 'desc:handoff-receive', receivingSession: T.sessionId!, receivingSide: publicId(t.kp.publicKey),
    handoffCount: 0, signedGive: give,
  });
  const before = t.wire.sent.length;
  t.send(deliverOp(toE(0), [symbol('withdraw-gift'), descToSyrup(receive)], false, 7));
  net.go();
  const ans = answersIn(t.wire.sent.slice(before)).filter((x) => x.resolveMe === 7);
  assert.equal(ans.length, 1, 'the withdrawal is answered');
  assert.ok(ans[0]!.kind === 'break' && errText(ans[0]!.value) === 'gifter session ended',
    `want break 'gifter session ended', got ${ans[0]!.kind} ${errText(ans[0]!.value) ?? importObjectPos(ans[0]!.value)}`);
});
