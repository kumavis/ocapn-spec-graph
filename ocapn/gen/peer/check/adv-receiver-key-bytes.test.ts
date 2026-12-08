// Adversary test (hole peer-0013, mutation round 2026-12-08, receiver-key-bytes), kept apart from the
// blind checks until the node's next revision promotes it.
// PEER-RCV-2: "give.receiverKey differs from K(S).publicKey -> err('not the receiver')", byte arrays
// compared byte for byte (Requirements, Terms). A key that differs from K(S).publicKey in one byte only,
// the first or the last, is not the receiver's key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { Ref } from '../../session/index.ts';
import { descToSyrup, signEnvelope } from '../../messages/index.ts';
import { publicId } from '../../crypto/index.ts';
import { symbol } from '../../syrup/index.ts';
import { Net, rawKey, deliverOp, toE, toA, loc, bytes, errText } from './net.ts';
import type { RawPeer } from './net.ts';

function startKey(w: RawPeer): Uint8Array {
  const op = w.wire.sent.find((o) => o.type === 'op:start-session');
  if (op === undefined || op.type !== 'op:start-session') throw new Error('no start sent');
  return op.sessionPubkey;
}

for (const at of [0, 31, 15]) {
  test(`PEER-RCV-2: a give whose receiverKey differs from K(S).publicKey only in byte ${at} is refused 'not the receiver'`, () => {
    const net = new Net(Unit);
    const a = net.mk('a');
    const got: Ref[] = [];
    a.register(bytes('keep'), a.vat.makeObject((args) => { const x = args[0]; if (x instanceof Ref) got.push(x); return true; }));
    const g = net.raw('g', rawKey(77, 1), 'a');
    g.start();
    const KS = Uint8Array.from(startKey(g));
    g.send(deliverOp(toE(0), [symbol('fetch'), bytes('keep')], 0, false));
    net.tn('a');
    const near = Uint8Array.from(KS);
    near[at] = near[at]! ^ 0x01;
    const give = signEnvelope(g.kp.privateKey, {
      type: 'desc:handoff-give', receiverKey: near, exporterLocation: loc('x'),
      session: new Uint8Array(32), gifterSide: publicId(g.kp.publicKey), giftId: bytes('id'),
    });
    g.send(deliverOp(toA(0), [descToSyrup(give)], false, false));
    net.tn('a');
    assert.equal(got.length, 1);
    const s = a.vat.settlement(got[0]!);
    assert.ok(s.state === 'broken' && errText(s.reason) === 'not the receiver', JSON.stringify(s, (_k, v: unknown) => typeof v === 'bigint' ? String(v) : v));
    assert.equal(net.allDials.length, 0, 'no request made');
  });
}
