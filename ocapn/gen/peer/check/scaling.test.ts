// NQ-1 scaling checks for this unit, as PEER-NQ-2 lists them: CPU time at n and 8n, ratio below 24.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { sturdyRef } from '../../locators/index.ts';
import type { DescHandoffGive, DescHandoffReceive, DescSigEnvelope } from '../../messages/index.ts';
import { signEnvelope, descToSyrup } from '../../messages/index.ts';
import { publicId } from '../../crypto/index.ts';
import { symbol } from '../../syrup/index.ts';
import { Net, loc, bytes, rawKey, deliverOp, toE, toA, E, answersIn } from './net.ts';
import { RECEIVER } from './exporter.ts';

const RATIO = 24;
/** CPU milliseconds of `f`, failing once it exceeds `budget` (a quadratic run must not run for hours). */
function cpu(f: (check: () => void) => void, budget: number): number {
  const t0 = process.cpuUsage();
  const used = (): number => { const t = process.cpuUsage(t0); return (t.user + t.system) / 1000; };
  f(() => { if (used() > budget) assert.fail(`over the time budget of ${budget} ms CPU`); });
  return used();
}
/** `prepare(n)` builds what the run needs (signatures included) outside the measured time. */
function ratio(prepare: (n: number) => (check: () => void) => void, n: number, budget: number): { small: number; large: number } {
  prepare(Math.max(4, n >> 3))(() => {}); // warm up
  const small = Math.min(cpu(prepare(n), budget), cpu(prepare(n), budget));
  const large = cpu(prepare(8 * n), budget);
  return { small, large };
}

/** Prepares n deposits and n withdrawals between gifter session g and receiving session r of peer a. */
function giftsSetup(n: number): { run: (check: () => void) => void; answered: () => number } {
  const net = new Net(Unit);
  const a = net.mk('a');
  a.register(bytes('o'), a.vat.makeObject(() => 'o'));
  const g = net.raw('g', rawKey(30, 1), 'a'); g.start();
  const r = net.raw('r', rawKey(30, 2), 'a'); r.start();
  g.send(deliverOp(toE(0), [symbol('fetch'), bytes('o')], false, 1));
  net.tn('a');
  const G = g.conn.session!; const R = r.conn.session!;
  const envs: DescSigEnvelope<DescHandoffReceive>[] = [];
  for (let i = 0; i < n; i++) {
    const give = signEnvelope(g.kp.privateKey, {
      type: 'desc:handoff-give', receiverKey: RECEIVER.publicKey, exporterLocation: loc('a'), session: G.sessionId!,
      gifterSide: publicId(g.kp.publicKey), giftId: bytes(`gift-${i}`),
    } satisfies DescHandoffGive);
    envs.push(signEnvelope(RECEIVER.privateKey, {
      type: 'desc:handoff-receive', receivingSession: R.sessionId!, receivingSide: publicId(r.kp.publicKey), handoffCount: i, signedGive: give,
    } satisfies DescHandoffReceive));
  }
  return {
    run: (check) => {
      for (let i = 0; i < n; i++) { g.send(deliverOp(toE(0), [symbol('deposit-gift'), bytes(`gift-${i}`), E(1)], false, false)); if (i % 64 === 0) { net.tn('a'); check(); } }
      net.tn('a');
      for (let i = 0; i < n; i++) { r.send(deliverOp(toE(0), [symbol('withdraw-gift'), descToSyrup(envs[i]!)], false, 10 + i)); if (i % 64 === 0) { net.tn('a'); check(); } }
      net.tn('a');
    },
    answered: () => answersIn(r.wire.sent).filter((x) => x.kind === 'fulfill').length,
  };
}

test('NQ-1, PEER-NQ-1, PEER-NQ-2: n deposits and then n withdrawals of distinct gifts between one gifter session and one receiving session', (t) => {
  const prepare = (n: number) => { const s = giftsSetup(n); return (check: () => void): void => { s.run(check); assert.equal(s.answered(), n); }; };
  const { small, large } = ratio(prepare, 150, 60000);
  t.diagnostic(`CPU ${small.toFixed(1)} ms at n, ${large.toFixed(1)} ms at 8n, ratio ${(large / small).toFixed(2)}`);
  assert.ok(large / small < RATIO, `CPU ${small.toFixed(1)} ms at n, ${large.toFixed(1)} ms at 8n`);
});

test('NQ-1, PEER-NQ-1, PEER-NQ-2: n handoff gives received on one session for one exporter reached by one dial, then the dial opened', (t) => {
  const prepare = (n: number) => {
    const net = new Net(Unit);
    const a = net.mk('a');
    a.register(bytes('keep'), a.vat.makeObject(() => true));
    const g = net.raw('g', rawKey(31, 1), 'a'); g.start();
    const KS = g.wire.sent.find((op) => op.type === 'op:start-session');
    if (KS === undefined || KS.type !== 'op:start-session') throw new Error('no start');
    g.send(deliverOp(toE(0), [symbol('fetch'), bytes('keep')], 0, false));
    net.tn('a');
    const gives = Array.from({ length: n }, (_v, i) => descToSyrup(signEnvelope(g.kp.privateKey, {
      type: 'desc:handoff-give', receiverKey: KS.sessionPubkey, exporterLocation: loc('x'), session: new Uint8Array(32),
      gifterSide: publicId(g.kp.publicKey), giftId: bytes(`g${i}`),
    } satisfies DescHandoffGive)));
    return (check: () => void): void => {
      for (let i = 0; i < n; i++) { g.send(deliverOp(toA(0), [gives[i]!], false, false)); if (i % 64 === 0) { net.tn('a'); check(); } }
      net.tn('a');
      assert.equal(net.allDials.length, 1);
      const x = net.raw('x', rawKey(31, 2), 'a', 0);
      x.start();
      net.tn('a');
      assert.equal(x.wire.sent.filter((op) => op.type === 'op:deliver' && op.args[0] === symbol('withdraw-gift')).length, n);
    };
  };
  const { small, large } = ratio(prepare, 150, 60000);
  t.diagnostic(`CPU ${small.toFixed(1)} ms at n, ${large.toFixed(1)} ms at 8n, ratio ${(large / small).toFixed(2)}`);
  assert.ok(large / small < RATIO, `CPU ${small.toFixed(1)} ms at n, ${large.toFixed(1)} ms at 8n`);
});

test('NQ-1, PEER-NQ-1, PEER-NQ-2: n requests waiting on one dial, then the dial failed', (t) => {
  const prepare = (n: number) => (check: () => void): void => {
    const net = new Net(Unit);
    const a = net.mk('a');
    const ps = [];
    for (let i = 0; i < n; i++) { ps.push(a.enliven(sturdyRef(loc('m'), bytes(`s${i}`)))); if (i % 256 === 0) check(); }
    assert.equal(net.allDials.length, 1);
    net.refuse(0, 'no');
    assert.equal(a.vat.settlement(ps[n - 1]!).state, 'broken');
  };
  const { small, large } = ratio(prepare, 4000, 60000);
  t.diagnostic(`CPU ${small.toFixed(1)} ms at n, ${large.toFixed(1)} ms at 8n, ratio ${(large / small).toFixed(2)}`);
  assert.ok(large / small < RATIO, `CPU ${small.toFixed(1)} ms at n, ${large.toFixed(1)} ms at 8n`);
});
