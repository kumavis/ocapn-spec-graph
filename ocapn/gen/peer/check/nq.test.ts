// The NQ-1 scaling tests of PEER-NQ-2, at n and 8n: CPU time (process.cpuUsage), the minimum of 5
// runs per size after a warm-up, the ratio below 24, a failing comparison repeated 3 times. Each run
// builds its network first and times only the work PEER-NQ-2 names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPeer } from '../index.ts';
import { Harness, bytes, loc, kpOf, deliver, E, A, IO, sym, gift, SEED_G, SEED_R, SEED_M } from './harness.ts';
import { sturdyRef } from '../../locators/index.ts';
import { publicId, keyPairFromSeed } from '../../crypto/index.ts';
import { signEnvelope, descToSyrup } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';

const cpu = (): number => { const u = process.cpuUsage(); return u.user + u.system; };

/** Builds a run of size n and returns the work to time; the work returns a check of its result. */
type Prepare = (n: number) => () => () => void;

function scaling(prepare: Prepare, n: number): void {
  const time = (size: number): number => {
    const work = prepare(size);
    const t0 = cpu();
    const verify = work();
    const t = cpu() - t0;
    verify();
    return t;
  };
  let last = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    time(n); time(8 * n); // warm-up
    let small = Infinity; let big = Infinity;
    for (let i = 0; i < 5; i++) { small = Math.min(small, time(n)); big = Math.min(big, time(8 * n)); }
    const ratio = big / Math.max(small, 1);
    if (ratio < 24) return;
    last = `n=${n}: ${small}us, 8n=${8 * n}: ${big}us, ratio ${ratio.toFixed(1)}`;
  }
  assert.fail(`not O(n log n): ${last}`);
}

// n deposits, then n withdrawals of distinct gifts, between one gifter session and one receiving session.
const depositsThenWithdrawals: Prepare = (n) => {
  const h = new Harness(createPeer, false);
  const a = h.mk('a');
  a.register(bytes('obj'), a.vat.makeObject(() => 'obj'));
  const g = h.raw('g', SEED_G, 'a');
  const r = h.raw('r', SEED_R, 'a');
  g.start(); r.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('obj')], false, IO(1)));
  h.go();
  const k = keyPairFromSeed(Uint8Array.from(Array(32).fill(4)));
  const G = g.conn.session!; const R = r.conn.session!;
  const deposits: Op[] = []; const withdrawals: Op[] = [];
  for (let i = 0; i < n; i++) {
    const id = bytes(`gift-${i}`);
    deposits.push(deliver(E(0), [sym('deposit-gift'), id, E(1)], false, false));
    const give = gift(g.kp, { receiverKey: k.publicKey, exporterLocation: loc('a'), session: G.sessionId!, gifterSide: publicId(g.kp.publicKey), giftId: id });
    const env = signEnvelope(k.privateKey, { type: 'desc:handoff-receive', receivingSession: R.sessionId!, receivingSide: publicId(r.kp.publicKey), handoffCount: i, signedGive: give });
    withdrawals.push(deliver(E(0), [sym('withdraw-gift'), descToSyrup(env)], false, IO(i + 1)));
  }
  return () => {
    for (const op of deposits) g.send(op);
    h.go();
    for (const op of withdrawals) r.send(op);
    h.go();
    return () => {
      const fulfilled = h.OUT.filter(([l, op]) => l === '2:a>r' && op !== 'close' && op.type === 'op:deliver' && h.show(op).includes("'fulfill")).length;
      assert.equal(fulfilled, n);
    };
  };
};

// n handoff gives received on one session, for one Exporter reached by one dial, then the dial opened.
const givesThenDial: Prepare = (n) => {
  const h = new Harness(createPeer, false);
  const a = h.mk('a');
  a.register(bytes('keep'), a.vat.makeObject(() => true));
  const g = h.raw('g', SEED_G, 'a');
  g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  h.go();
  const gives: Op[] = [];
  for (let i = 0; i < n; i++) {
    const d = gift(g.kp, { receiverKey: kpOf('a', 1).publicKey, exporterLocation: loc('x'), session: Uint8Array.from(Array(32).fill(1)), gifterSide: publicId(g.kp.publicKey), giftId: bytes(`gift-${i}`) });
    gives.push(deliver(A(0), [descToSyrup(d)], false, false));
  }
  return () => {
    for (const op of gives) g.send(op);
    h.go();
    const x = h.raw('x', SEED_M, 'a', 0);
    x.start();
    h.go();
    return () => {
      assert.equal(h.DIALLED.length, 1);
      const withdrawals = h.OUT.filter(([l, op]) => l.endsWith('a>x') && op !== 'close' && op.type === 'op:deliver').length;
      assert.equal(withdrawals, n);
    };
  };
};

// n requests waiting on one dial, then the dial failed.
const requestsThenFailure: Prepare = (n) => {
  const h = new Harness(createPeer, false);
  const a = h.mk('a');
  const swiss = Array.from({ length: n }, (_, i) => sturdyRef(loc('z'), bytes(`s${i}`)));
  return () => {
    const ps = swiss.map((s) => a.enliven(s));
    h.refuse(0, 'no route');
    return () => {
      assert.equal(h.DIALLED.length, 1);
      assert.ok(ps.every((p) => h.st('a', p) === 'broken err("no route")'));
    };
  };
};

test('NQ-1, PEER-NQ-1, PEER-NQ-2: n deposits then n withdrawals of distinct gifts between one gifter session and one receiving session', () => {
  scaling(depositsThenWithdrawals, 40);
});

test('NQ-1, PEER-NQ-1, PEER-NQ-2: n handoff gives received on one session for one Exporter reached by one dial, then the dial opened', () => {
  scaling(givesThenDial, 40);
});

test('NQ-1, PEER-NQ-1, PEER-NQ-2: n requests waiting on one dial, then the dial failed', () => {
  scaling(requestsThenFailure, 400);
});
