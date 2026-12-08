// Receiver: PEER-RCV-1 to PEER-RCV-4. A hand-played gifter g sends peer a gives naming
// hand-played exporters; a turns each into a promise, checks it in a turn and withdraws it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { peerLocator } from '../../locators/index.ts';
import { publicId } from '../../crypto/index.ts';
import { descFromSyrup, descToSyrup, verifyEnvelope, signEnvelope } from '../../messages/index.ts';
import type { DescSigEnvelope, DescHandoffGive } from '../../messages/index.ts';
import type { Ref } from '../../session/index.ts';
import { Net, prng, pick, seedOf, isRef } from './net.ts';
import { loc, bytes, deliver, E, A, sym, hex, kpOf, CLOSE, isEnvelope } from './vector-harness.ts';

const eqb = (x: Uint8Array, y: Uint8Array): boolean => Buffer.from(x).equals(Buffer.from(y));

function setup(seed: number): { net: Net; g: ReturnType<Net['raw']>; got: unknown[]; send(d: DescSigEnvelope | DescHandoffGive): void } {
  const net = new Net();
  const a = net.mk('a');
  const got: unknown[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { got.push(args[0]); return true; }));
  const g = net.raw('g', seedOf(`g-${seed}`), 'a');
  g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  net.go();
  return { net, g, got, send: (d) => g.send(deliver(A(0), [descToSyrup(d)], false, false)) };
}

interface Withdrawal { giftId: string; count: number; answerPos: number; at: number }
/** The withdraw-gift deliveries on wire `label`: their gift ids, counts and answer positions, after checking each receive. */
function withdrawals(net: Net, label: string, eKey: Uint8Array, eSession: Uint8Array): Withdrawal[] {
  const out: Withdrawal[] = [];
  net.OUT.forEach(([l, op], at) => {
    if (l !== label || op === CLOSE || op.type !== 'op:deliver' || op.args[0] !== sym('withdraw-gift')) return;
    assert.equal(op.to.type, 'desc:export');
    assert.equal(op.to.position, 0, 'withdraw-gift goes to the bootstrap object');
    assert.equal(op.args.length, 2);
    const env = descFromSyrup(op.args[1]!);
    assert.ok(isEnvelope(env) && env.signed.type === 'desc:handoff-receive');
    if (!isEnvelope(env) || env.signed.type !== 'desc:handoff-receive') return;
    const r = env.signed;
    assert.ok(eqb(r.receivingSession, eSession), 'receivingSession is E.sessionId');
    assert.ok(eqb(r.receivingSide, publicId(eKey)), 'receivingSide is publicId(K(E).publicKey)');
    assert.equal(verifyEnvelope(kpOf('a', 1).publicKey, env), true, 'signed with K(S)');
    assert.notEqual(op.answerPos, false, 'asks for an answer');
    out.push({ giftId: new TextDecoder().decode(r.signedGive.signed.giftId), count: r.handoffCount, answerPos: Number(op.answerPos), at });
  });
  return out;
}

test('PEER-RCV-1, PEER-RCV-2, PEER-RCV-3, PEER-RCV-4, PEER-DIAL-1: over random gives, refusals and dials, each give becomes a promise checked in a turn, withdrawn in order with counts 0, 1, 2, ..., and messages to it follow its withdrawal', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rnd = prng(seed);
    const { net, g, got, send } = setup(seed);
    const a = net.P['a']!;
    const kS = kpOf('a', 1);
    const exporters = ['x0', 'x1'];
    const est = new Map<string, { label: string; key: Uint8Array; session: Uint8Array }>();
    const expect = new Map<string, string>(); // giftId -> expected settlement ('withdrawn ex' / 'broken ...')
    const sentTo = new Map<string, string[]>(); // giftId -> messages sent to its promise
    const promiseOf = new Map<string, Ref>();
    const order = new Map<string, string[]>(); // exporter -> gift ids in the order their withdrawals ran
    const pendingDial = new Map<string, string[]>();
    let draws = 1;
    let gid = 0;
    let nconn = 0;
    for (let step = 0; step < 25; step++) {
      const k = pick(rnd, 6);
      if (k <= 2) {
        const id = `g${gid++}`;
        const ex = pick(rnd, 8);
        const wrongKey = pick(rnd, 6) === 0;
        const exporterLocation = ex === 0 ? peerLocator('tcp-testing-only', 'a', [['port', '7']]) : loc(exporters[ex % 2]!);
        const give: DescHandoffGive = {
          type: 'desc:handoff-give', receiverKey: wrongKey ? g.kp.publicKey : kS.publicKey, exporterLocation,
          session: hex('11'.repeat(32)), gifterSide: publicId(g.kp.publicKey), giftId: bytes(id),
        };
        // the give's signature is not checked: some are signed with the wrong key
        const env = signEnvelope(pick(rnd, 3) === 0 ? kS.privateKey : g.kp.privateKey, give);
        const before = net.TURNS['a']!.length;
        const outBefore = net.OUT.length;
        const ngot = got.length;
        send(env);
        assert.ok(net.TURNS['a']!.length > before, `seed ${seed}: no handoff turn passed to enqueue`);
        assert.equal(net.OUT.length, outBefore, `seed ${seed}: the import hook emitted something`);
        // run turns: the delivery hands keep the promise; the handoff turn checks and requests
        net.tn('a');
        assert.equal(got.length, ngot + 1);
        const p = got[got.length - 1];
        assert.ok(isRef(p) && p.type === 'promise', `seed ${seed}: keep got ${String(p)}`);
        if (!isRef(p)) continue;
        promiseOf.set(id, p);
        sentTo.set(id, []);
        if (wrongKey) expect.set(id, 'broken err("not the receiver")');
        else if (ex === 0) expect.set(id, 'broken err("exporter is this peer")');
        else {
          const x = exporters[ex % 2]!;
          expect.set(id, `withdrawn ${x}`);
          if (est.has(x)) order.get(x)!.push(id);
          else {
            const pd = pendingDial.get(x);
            if (pd === undefined) { pendingDial.set(x, [id]); }
            else pd.push(id);
          }
        }
        assert.equal(net.DIALS.length, pendingDial.size, `seed ${seed}: one dial per exporter`);
      } else if (k === 3) {
        // the application sends a message to a promise it got
        const ids = [...promiseOf.keys()];
        if (ids.length === 0) continue;
        const id = ids[pick(rnd, ids.length)]!;
        const m = `msg-${step}`;
        a.vat.send(promiseOf.get(id)!, [m]);
        sentTo.get(id)!.push(m);
        net.tn('a');
      } else if (k === 4 && pendingDial.size > 0) {
        const x = [...pendingDial.keys()][pick(rnd, pendingDial.size)]!;
        const i = net.DIALS.findIndex((d) => d.peer.designator === x);
        if (pick(rnd, 3) === 0) {
          net.refuse(i, `refused ${x}`);
          for (const id of pendingDial.get(x)!) expect.set(id, `broken err("refused ${x}")`);
          pendingDial.delete(x);
        } else {
          const raw = net.raw(x, seedOf(`${x}-${seed}-${nconn++}`), 'a', i);
          draws += 1;
          const label = net.WIRES[net.WIRES.length - 1]!.label;
          raw.start();
          const s = raw.conn.session!;
          est.set(x, { label, key: kpOf('a', draws).publicKey, session: s.sessionId! });
          order.set(x, [...pendingDial.get(x)!]);
          pendingDial.delete(x);
          net.tn('a');
        }
      }
    }
    net.tn('a');
    // Each exporter's wire: withdrawals in the order they ran, counts 0, 1, 2, ...; each promise's
    // messages, in the order sent, addressed to its withdrawal's answer and after it.
    for (const [x, e] of est) {
      const ws = withdrawals(net, e.label, e.key, e.session);
      assert.deepEqual(ws.map((w) => w.giftId), order.get(x), `seed ${seed}: withdrawals on ${x}`);
      assert.deepEqual(ws.map((w) => w.count), ws.map((_, i) => i), `seed ${seed}: handoff counts on ${x}`);
      for (const w of ws) {
        const msgs: { m: string; at: number }[] = [];
        net.OUT.forEach(([l, op], at) => {
          if (l === e.label && op !== CLOSE && op.type === 'op:deliver' && op.to.type === 'desc:answer' && op.to.position === w.answerPos && typeof op.args[0] === 'string') msgs.push({ m: op.args[0], at });
        });
        assert.deepEqual(msgs.map((x2) => x2.m), sentTo.get(w.giftId), `seed ${seed}: messages to the promise of ${w.giftId}`);
        assert.ok(msgs.every((x2) => x2.at > w.at), `seed ${seed}: a message before its withdrawal`);
      }
    }
    for (const [id, want] of expect) {
      const st = net.st('a', promiseOf.get(id)!);
      if (want.startsWith('withdrawn')) {
        const x = want.split(' ')[1]!;
        assert.ok(est.has(x) ? order.get(x)!.includes(id) : st === 'pending', `seed ${seed}: ${id} ${st}`);
      } else assert.equal(st, want, `seed ${seed}: ${id}`);
    }
  }
});

test('PEER-RCV-1: a descriptor other than a signed give is left to the engine as a typed descriptor', () => {
  const { net, got, send, g } = setup(1);
  const give: DescHandoffGive = {
    type: 'desc:handoff-give', receiverKey: kpOf('a', 1).publicKey, exporterLocation: loc('x'),
    session: hex('11'.repeat(32)), gifterSide: publicId(g.kp.publicKey), giftId: bytes('g'),
  };
  const before = net.TURNS['a']!.length;
  send(give);
  const receive = signEnvelope(g.kp.privateKey, { type: 'desc:handoff-receive', receivingSession: hex('11'.repeat(32)), receivingSide: hex('22'.repeat(32)), handoffCount: 0, signedGive: signEnvelope(g.kp.privateKey, give) });
  send(receive);
  const queued = net.TURNS['a']!.length - before;
  net.go();
  assert.equal(got.length, 2);
  assert.ok(typeof got[0] === 'object' && got[0] !== null && 'type' in got[0] && got[0].type === 'desc:handoff-give');
  assert.ok(isEnvelope(got[1]) && got[1].signed.type === 'desc:handoff-receive');
  assert.equal(net.DIALS.length, 0, 'no request was made');
  assert.equal(queued, 2, 'only the two deliveries were queued, no handoff turn');
});

test('PEER-RCV-2, PEER-TURN-1: the handoff turn uses K(S) and the state when it runs, also after S ended; the give\'s signature is not checked', () => {
  const { net, send, g } = setup(2);
  const give: DescHandoffGive = {
    type: 'desc:handoff-give', receiverKey: kpOf('a', 1).publicKey, exporterLocation: loc('x'),
    session: hex('11'.repeat(32)), gifterSide: publicId(g.kp.publicKey), giftId: bytes('g'),
  };
  send(signEnvelope(kpOf('a', 1).privateKey, give)); // signed by the wrong key
  // S ends before the handoff turn runs
  g.send({ type: 'op:abort', reason: 'bye' });
  net.tn('a');
  assert.equal(net.DIALS.length, 1, 'the withdrawal was requested');
  const x = net.raw('x', seedOf('x'), 'a', 0);
  x.start();
  const ws = withdrawals(net, net.WIRES[net.WIRES.length - 1]!.label, kpOf('a', 2).publicKey, x.conn.session!.sessionId!);
  assert.deepEqual(ws.map((w) => [w.giftId, w.count]), [['g', 0]]);
  // Closed when the handoff turn runs: its promise is broken with err of the close reason (or, if
  // the handoff turn ran before close, its request fails with err of the reason, PEER-CLOSE-1).
  const s2 = setup(3);
  s2.send(signEnvelope(s2.g.kp.privateKey, { ...give, gifterSide: publicId(s2.g.kp.publicKey) }));
  const q = s2.net.TURNS['a']!;
  while (q.length > 0 && s2.got.length === 0) q.shift()!();
  s2.net.P['a']!.close('closing');
  s2.net.tn('a');
  const p = s2.got[0];
  assert.ok(isRef(p));
  if (isRef(p)) assert.equal(s2.net.st('a', p), 'broken err("closing")');
  assert.equal(s2.net.DIALS.length <= 1, true);
});
