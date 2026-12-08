// Gifter: PEER-GIVE-1, PEER-GIVE-2. Peer a holds imports from hand-played x and y and sends
// Values holding them to hand-played r; every occurrence is a deposit on its session and a signed
// give on r's, in that order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { samePeer } from '../../locators/index.ts';
import { publicId } from '../../crypto/index.ts';
import { descFromSyrup, verifyEnvelope } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import type { Value, Ref } from '../../session/index.ts';
import { isRecord } from '../../syrup/index.ts';
import { Net, prng, pick, seedOf, isRef } from './net.ts';
import { loc, bytes, deliver, E, A, IO, sym, drawn, kpOf, CLOSE, isEnvelope } from './vector-harness.ts';

const eqb = (x: Uint8Array, y: Uint8Array): boolean => Buffer.from(x).equals(Buffer.from(y));

function setup(seed: number): { net: Net; imports: Map<string, Ref[]>; wires: Record<string, string>; keyDraw: Record<string, number> } {
  const net = new Net();
  const a = net.mk('a');
  const got: Ref[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { for (const v of args) if (isRef(v)) got.push(v); return true; }));
  const wires: Record<string, string> = {};
  const keyDraw: Record<string, number> = {};
  let draw = 0;
  for (const n of ['x', 'r', 'y']) {
    const raw = net.raw(n, seedOf(`${n}-${seed}`), 'a');
    keyDraw[n] = ++draw;
    wires[n] = net.WIRES[net.WIRES.length - 1]!.label;
    raw.start();
    if (n !== 'r') {
      raw.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
      raw.send(deliver(A(0), [IO(5), IO(6), IO(7)], false, false));
    }
    net.go();
  }
  const imports = new Map<string, Ref[]>([['x', got.slice(0, 3)], ['y', got.slice(3, 6)]]);
  return { net, imports, wires, keyDraw };
}

test('PEER-GIVE-1, PEER-GIVE-2, PEER-KEY-2: over random Values, each Ref of another session is one deposit on its session, then a signed give in its place on the receiving session', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rnd = prng(seed);
    const { net, imports, wires, keyDraw } = setup(seed);
    const a = net.P['a']!;
    const R = a.vat.sessions.find((s) => samePeer(s.peerLocation!, loc('r')))!;
    const sessOf = (n: string) => a.vat.sessions.find((s) => samePeer(s.peerLocation!, loc(n)))!;
    let draw = 3;
    for (let step = 0; step < 6; step++) {
      // sometimes an operation on x or y first: the deposit follows it on that session
      const before = pick(rnd, 3);
      const pre = before === 0 ? 'x' : before === 1 ? 'y' : '';
      if (pre !== '') a.vat.send(sessOf(pre).bootstrap(), [sym('ping'), `pre-${step}`]);
      const n = 1 + pick(rnd, 5);
      const args: Value[] = [];
      const occ: { from: string; idx: number }[] = [];
      for (let i = 0; i < n; i++) {
        const c = pick(rnd, 3);
        if (c === 2) { args.push(`plain-${i}`); continue; }
        const from = c === 0 ? 'x' : 'y';
        const idx = pick(rnd, 3);
        args.push(imports.get(from)![idx]!);
        occ.push({ from, idx });
      }
      const outStart = net.OUT.length;
      const ret = a.vat.send(R.bootstrap(), args, { answer: true });
      assert.ok(ret !== undefined);
      const emitted = net.OUT.slice(outStart).filter(([, op]) => op !== CLOSE);
      // the deposits, one per occurrence in order, each a deliver with no answer to the bootstrap object
      const deposits: { label: string; op: Op; at: number }[] = [];
      emitted.forEach(([label, op], at) => { if (op !== CLOSE && op.type === 'op:deliver' && op.args[0] === sym('deposit-gift')) deposits.push({ label, op, at }); });
      assert.equal(deposits.length, occ.length, `seed ${seed} step ${step}: deposits`);
      const carrierAt = emitted.findIndex(([label, op]) => label === wires['r'] && op !== CLOSE && op.type === 'op:deliver');
      assert.ok(carrierAt >= 0, `seed ${seed}: the message to r was not sent`);
      const carrier = emitted[carrierAt]![1];
      if (carrier === CLOSE || carrier.type !== 'op:deliver') throw new Error('unreachable');
      occ.forEach((o, i) => {
        const d = deposits[i]!;
        const op = d.op;
        if (op.type !== 'op:deliver') throw new Error('unreachable');
        draw += 1;
        assert.equal(d.label, wires[o.from], `seed ${seed}: deposit ${i} on the gifter's session`);
        assert.ok(d.at < carrierAt, `seed ${seed}: deposit ${i} after the give`);
        assert.equal(op.to.type, 'desc:export');
        assert.equal(op.to.position, 0);
        assert.equal(op.answerPos, false);
        assert.equal(op.resolveMe, false);
        assert.equal(op.args.length, 3);
        const g = op.args[1];
        assert.ok(g instanceof Uint8Array && eqb(g, drawn('a', draw)), `seed ${seed}: gift id ${i} is draw ${draw}`);
        assert.equal(net.show(op.args[2]), `E${5 + o.idx}`, `seed ${seed}: the deposited reference`);
        // the give written in place of the Ref
        const pos = nthRefPosition(args, i);
        const w = carrier.args[pos];
        assert.ok(isRecord(w ?? false), `seed ${seed}: no descriptor at ${pos}`);
        const env = descFromSyrup(w!);
        assert.ok(isEnvelope(env) && env.signed.type === 'desc:handoff-give', `seed ${seed}: not a signed give`);
        if (!isEnvelope(env) || env.signed.type !== 'desc:handoff-give') return;
        const give = env.signed;
        const T = sessOf(o.from);
        const kT = kpOf('a', keyDraw[o.from]!);
        assert.ok(eqb(give.receiverKey, R.peerPublicKey!), 'receiverKey');
        assert.ok(samePeer(give.exporterLocation, T.peerLocation!), 'exporterLocation');
        assert.ok(eqb(give.session, T.sessionId!), 'session');
        assert.ok(eqb(give.gifterSide, publicId(kT.publicKey)), 'gifterSide');
        assert.ok(eqb(give.giftId, drawn('a', draw)), 'giftId');
        assert.equal(verifyEnvelope(kT.publicKey, env), true, 'signed with K(T)');
      });
      // GIVE-2: on T the deposit follows the operation emitted on T before it
      if (pre !== '' && occ.some((o) => o.from === pre)) {
        const firstDeposit = deposits.find((d) => d.label === wires[pre])!;
        const preAt = emitted.findIndex(([label, op]) => label === wires[pre] && op !== CLOSE && op.type === 'op:deliver' && op.args[1] === `pre-${step}`);
        assert.ok(preAt >= 0 ? preAt < firstDeposit.at : net.OUT.slice(0, outStart).some(([l, op]) => l === wires[pre] && op !== CLOSE && op.type === 'op:deliver' && op.args[1] === `pre-${step}`), `seed ${seed}: deposit before an earlier operation on T`);
      }
      net.go();
    }
    assert.equal(net.randomCalls['a']!.length, draw, `seed ${seed}: one draw per gift id`);
  }
});

/** The index in `args` of the i-th Ref (they are the occurrences, in order, for a flat list). */
function nthRefPosition(args: readonly Value[], i: number): number {
  let n = -1;
  for (let p = 0; p < args.length; p++) if (isRef(args[p])) { n += 1; if (n === i) return p; }
  return -1;
}

test('PEER-GIVE-1, PEER-GIVE-2: a nested Value with repeated Refs of two sessions makes one deposit per occurrence on each, and the hook never declines', () => {
  const { net, imports, wires } = setup(99);
  const a = net.P['a']!;
  const R = a.vat.sessions.find((s) => samePeer(s.peerLocation!, loc('r')))!;
  const q = a.vat.send(R.bootstrap(), [imports.get('x')![0]!, [imports.get('y')![1]!, imports.get('x')![0]!]], { answer: true })!;
  assert.equal(net.wire(wires['x']!).filter((s) => s.includes("'deposit-gift")).length, 2);
  assert.equal(net.wire(wires['y']!).filter((s) => s.includes("'deposit-gift")).length, 1);
  assert.notEqual(net.st('a', q), 'broken err("unpassable value")');
});
