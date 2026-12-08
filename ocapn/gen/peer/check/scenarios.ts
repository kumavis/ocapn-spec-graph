// The three scaling cases PEER-NQ-2 names, as scenarios of size n: a setup that is not timed,
// the timed part, and a check that the run did what it should. Not a check file.
import assert from 'node:assert/strict';
import { publicId } from '../../crypto/index.ts';
import { descToSyrup, decodeOp, encodeOp } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import { sturdyRef } from '../../locators/index.ts';
import type { SturdyRef } from '../../locators/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import type { Ref } from '../../session/index.ts';
import {
  Net, bytes, sym, E, A, IO, eRec, deliver, loc, gift, receiveEnv, answerOf, ioPos, kpOf, drawn, settled,
  SEED_G, SEED_R,
} from './net.ts';
import type { CreatePeer } from './net.ts';

/** Prepares a run of size n (not timed) and returns the timed part and a check of its outcome. */
export type Scenario = (n: number) => { run(): void; verify(): void };

const pre = (op: Op): Op => decodeOp(encodeOp(op));

/** n deposits and then n withdrawals of distinct gifts between one gifter and one receiving session. */
export const depositsThenWithdrawals = (createPeer?: CreatePeer): Scenario => (n) => {
  const net = new Net(createPeer);
  const a = net.mk('a');
  a.register(bytes('o'), a.vat.makeObject(() => 'gift'));
  const g = net.raw('g', SEED_G, 'a'); g.start();
  const r = net.raw('r', SEED_R, 'a'); r.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('o')], false, IO(1)));
  net.drain();
  const pos = ioPos(net.opsOn(g.wire).map(answerOf).find((x) => x?.pos === 1)!.value)!;
  const G = g.conn.session!;
  const R = r.conn.session!;
  const k = keyPairFromSeed(drawn('k', 1));
  const deps: Op[] = [];
  const wds: Op[] = [];
  for (let i = 0; i < n; i++) {
    const id = new Uint8Array(32); id[0] = i & 255; id[1] = i >> 8; id[2] = 1;
    deps.push(pre(deliver(E(0), [sym('deposit-gift'), id, eRec(pos)], false, false)));
    const give = gift(g.kp, { receiverKey: k.publicKey, exporterLocation: loc('a'), session: G.sessionId!, gifterSide: publicId(g.kp.publicKey), giftId: id });
    const env = receiveEnv(k, { receivingSession: R.sessionId!, receivingSide: publicId(r.kp.publicKey), handoffCount: i, signedGive: give });
    wds.push(pre(deliver(E(0), [sym('withdraw-gift'), descToSyrup(env)], false, IO(i + 1))));
  }
  return {
    run() {
      for (const op of deps) g.conn.receive(op);
      net.drain();
      for (const op of wds) r.conn.receive(op);
      net.drain();
    },
    verify() {
      const answers = net.opsOn(r.wire).map(answerOf).filter((x) => x !== undefined && x.kind === 'fulfill');
      assert.equal(answers.length, n, 'every withdrawal got its gift');
    },
  };
};

/** n gives received on one session for one exporter reached by one dial, then the dial opened. */
export const givesThenDialOpened = (createPeer?: CreatePeer): Scenario => (n) => {
  const net = new Net(createPeer);
  const a = net.mk('a');
  a.register(bytes('keep'), a.vat.makeObject(() => true));
  const g = net.raw('g', SEED_G, 'a'); g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  net.drain();
  const gives: Op[] = [];
  for (let i = 0; i < n; i++) {
    const id = new Uint8Array(32); id[0] = i & 255; id[1] = i >> 8;
    const give = gift(g.kp, { receiverKey: kpOf('a', 1).publicKey, exporterLocation: loc('x'), session: new Uint8Array(32).fill(1), gifterSide: publicId(g.kp.publicKey), giftId: id });
    gives.push(pre(deliver(A(0), [descToSyrup(give)], false, false)));
  }
  let x: ReturnType<Net['raw']> | undefined;
  return {
    run() {
      for (const op of gives) g.conn.receive(op);
      net.drain();
      x = net.raw('x', SEED_R, 'a', 0);
      x.start();
      net.drain();
    },
    verify() {
      assert.equal(net.calls.filter((c) => c.kind === 'dial').length, 1);
      const w = net.opsOn(x!.wire).filter((o) => o.type === 'op:deliver' && o.args[0] === sym('withdraw-gift'));
      assert.equal(w.length, n, 'every give was withdrawn');
    },
  };
};

/** n requests waiting on one dial, then the dial failed. */
export const requestsThenDialFailed = (createPeer?: CreatePeer): Scenario => (n) => {
  const net = new Net(createPeer);
  const a = net.mk('a');
  const refs: SturdyRef[] = [];
  for (let i = 0; i < n; i++) refs.push(sturdyRef(loc('z'), bytes(`swiss${i}`)));
  const ps: Ref[] = [];
  return {
    run() {
      for (const s of refs) ps.push(a.enliven(s));
      net.refuse(0, 'no route');
      net.drain();
    },
    verify() {
      assert.equal(net.calls.filter((c) => c.kind === 'dial').length, 1);
      assert.equal(ps.length, n);
      for (const p of [ps[0]!, ps[n - 1]!]) assert.equal(settled(a, p), 'broken err("no route")');
    },
  };
};

