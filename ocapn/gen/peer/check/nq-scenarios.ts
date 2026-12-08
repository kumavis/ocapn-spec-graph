// Helper, not a check: the scenarios of PEER-NQ-2, each built at size n and returned as the part
// to time (inputs the test signs are built beforehand).
import { sturdyRef } from '../../locators/index.ts';
import { publicId } from '../../crypto/index.ts';
import { descToSyrup, signEnvelope } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import type { createPeer } from '../index.ts';
import { Net, seedOf } from './net.ts';
import { loc, bytes, deliver, E, A, IO, sym, hex, kpOf } from './vector-harness.ts';

/** n deposits, then n withdrawals of distinct gifts, between one gifter session and one receiving session. */
export function depositsThenWithdrawals(n: number, factory?: typeof createPeer): () => void {
  const net = new Net(factory);
  const a = net.mk('a');
  a.register(bytes('o'), a.vat.makeObject(() => 1n));
  const k = net.key('k', seedOf('k'));
  const g = net.raw('g', seedOf('g'), 'a');
  const r = net.raw('r', seedOf('r'), 'a');
  g.start(); r.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('o')], false, IO(1)));
  net.go();
  const G = g.conn.session!;
  const R = r.conn.session!;
  const deposits: Op[] = [];
  const withdrawals: Op[] = [];
  for (let i = 0; i < n; i++) {
    const id = bytes(`gift-${i}`);
    deposits.push(deliver(E(0), [sym('deposit-gift'), id, E(1)], false, false));
    const give = signEnvelope(g.kp.privateKey, { type: 'desc:handoff-give', receiverKey: k.publicKey, exporterLocation: loc('a'), session: G.sessionId!, gifterSide: publicId(g.kp.publicKey), giftId: id });
    const rcv = signEnvelope(k.privateKey, { type: 'desc:handoff-receive', receivingSession: R.sessionId!, receivingSide: publicId(r.kp.publicKey), handoffCount: i, signedGive: give });
    withdrawals.push(deliver(E(0), [sym('withdraw-gift'), descToSyrup(rcv)], false, false));
  }
  return () => {
    for (const op of deposits) g.send(op);
    net.go();
    for (const op of withdrawals) r.send(op);
    net.go();
  };
}

/** n handoff gives received on one session, for one exporter reached by one dial, then the dial opened. */
export function givesThenDial(n: number, factory?: typeof createPeer): () => void {
  const net = new Net(factory);
  const a = net.mk('a');
  a.register(bytes('keep'), a.vat.makeObject(() => true));
  const g = net.raw('g', seedOf('g'), 'a');
  g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  net.go();
  const ops: Op[] = [];
  for (let i = 0; i < n; i++) {
    const give = signEnvelope(g.kp.privateKey, { type: 'desc:handoff-give', receiverKey: kpOf('a', 1).publicKey, exporterLocation: loc('x'), session: hex('11'.repeat(32)), gifterSide: publicId(g.kp.publicKey), giftId: bytes(`g${i}`) });
    ops.push(deliver(A(0), [descToSyrup(give)], false, false));
  }
  return () => {
    for (const op of ops) g.send(op);
    net.tn('a');
    const x = net.raw('x', seedOf('x'), 'a', 0);
    x.start();
    net.tn('a');
  };
}

/** n requests waiting on one dial, then the dial failed. */
export function requestsThenFail(n: number, factory?: typeof createPeer): () => void {
  const net = new Net(factory);
  const a = net.mk('a');
  const refs = Array.from({ length: n }, (_, i) => sturdyRef(loc('z'), bytes(`s${i}`)));
  return () => {
    for (const s of refs) a.enliven(s);
    net.refuse(0, 'no');
    net.tn('a');
  };
}

