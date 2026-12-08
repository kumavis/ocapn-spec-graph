// Generated cases for the Receiver (PEER-RCV-1 to PEER-RCV-4, PEER-DIAL-1, PEER-DIAL-3,
// PEER-DIAL-4): a gifter g played by hand sends peer `a` gives (valid ones, and ones `a` must
// refuse) while the application sends messages to the promises it got, the turns run one at a
// time, and the dial to the exporter x opens, x starts and a dial to y fails, all in an order a
// PRNG chooses. The checker derives what must appear on x's connection and how each promise
// settles. Not a check file.
import { publicId, sessionId } from '../../crypto/index.ts';
import { descToSyrup, verifyEnvelope, encodeOp } from '../../messages/index.ts';
import type { Op, DescHandoffGive, DescSigEnvelope, Descriptor } from '../../messages/index.ts';
import { isSymbol } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { Ref } from '../../session/index.ts';
import type { Value } from '../../session/index.ts';
import {
  Net, Rng, bytes, sym, E, A, deliver, loc, toHex, sameBytes, descriptorsIn, isReceiveEnvelope, gift,
  settled, enc, SEED_G, SEED_R, kpOf,
} from './net.ts';
import type { CreatePeer, RawPeer } from './net.ts';

type Kind = 'valid' | 'not-receiver' | 'this-peer' | 'to-y' | 'bare';

export interface ReceiverRun {
  readonly problems: readonly string[];
  readonly withdrawals: number;
  readonly messages: number;
  /** Every operation emitted, as `<wire> <hex>`, and every final settlement, for comparison. */
  readonly trace: readonly string[];
}

export function runReceiverCase(seed: number, steps: number, createPeer?: CreatePeer): ReceiverRun {
  const rng = new Rng(seed);
  const net = new Net(createPeer);
  const a = net.mk('a');
  const problems: string[] = [];
  const got: Value[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { got.push(args[0] ?? false); return true; }));
  const g = net.raw('g', SEED_G, 'a');
  g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  net.drain();
  const kS = kpOf('a', 1).publicKey; // K(S): the first key a draws, for its session with g
  const sent: { kind: Kind; give: DescSigEnvelope<DescHandoffGive> }[] = [];
  const msgs: { target: number; n: bigint }[] = [];
  let x: RawPeer | undefined;
  let xStarted = false;
  const dialTo = (name: string): number => net.dials.findIndex((d) => d.peer.designator === name);
  for (let i = 0; i < steps; i++) {
    const roll = rng.next();
    if (roll < 0.35) {
      const r = rng.next();
      const kind: Kind = r < 0.68 ? 'valid' : r < 0.76 ? 'not-receiver' : r < 0.83 ? 'this-peer' : r < 0.95 ? 'to-y' : 'bare';
      const give = gift(g.kp, {
        receiverKey: kind === 'not-receiver' ? g.kp.publicKey : kS,
        exporterLocation: kind === 'this-peer' ? loc('a', [['port', String(i)]]) : kind === 'to-y' ? loc('y') : loc('x'),
        session: rng.bytes(32), gifterSide: publicId(g.kp.publicKey), giftId: bytes(`g${i}`),
      });
      sent.push({ kind, give });
      const d: Descriptor = kind === 'bare' ? give.signed : give;
      g.send(deliver(A(0), [descToSyrup(d)], false, false));
    } else if (roll < 0.6) {
      net.turn('a');
    } else if (roll < 0.85) {
      const refs = got.map((v, j) => [v, j] as const).filter(([v]) => v instanceof Ref);
      if (refs.length > 0) {
        const [p, j] = rng.pick(refs);
        if (p instanceof Ref) { a.vat.send(p, ['m', BigInt(i)]); msgs.push({ target: j, n: BigInt(i) }); }
      }
    } else if (roll < 0.92) {
      const k = dialTo('x');
      if (x === undefined && k >= 0) x = net.raw('x', SEED_R, 'a', k);
      else if (x !== undefined && !xStarted) { x.start(); xStarted = true; }
    } else {
      const k = dialTo('y');
      if (k >= 0) net.refuse(k, 'no route');
    }
  }
  net.drain();
  for (let guard = 0; guard < 10; guard++) {
    const k = dialTo('x');
    if (x === undefined && k >= 0) x = net.raw('x', SEED_R, 'a', k);
    if (x !== undefined && !xStarted) { x.start(); xStarted = true; }
    const ky = dialTo('y');
    if (ky >= 0) net.refuse(ky, 'no route');
    net.drain();
    if (dialTo('x') < 0 && dialTo('y') < 0) break;
  }

  // ---- the checker ----
  if (got.length !== sent.length) problems.push(`${sent.length} gives sent, ${got.length} delivered to the application`);
  const valid: number[] = [];
  sent.forEach((s, j) => {
    const v = got[j];
    if (v === undefined) return;
    if (s.kind === 'bare') {
      if (v instanceof Ref || typeof v !== 'object' || v === null || !('type' in v) || v.type !== 'desc:handoff-give') problems.push(`give ${j}: a bare give is not left as a typed descriptor`);
      return;
    }
    if (!(v instanceof Ref) || v.type !== 'promise') { problems.push(`give ${j}: not a promise Ref`); return; }
    const st = settled(a, v);
    const want = s.kind === 'not-receiver' ? 'broken err("not the receiver")' : s.kind === 'this-peer' ? 'broken err("exporter is this peer")'
      : s.kind === 'to-y' ? 'broken err("no route")' : 'pending';
    if (st !== want) problems.push(`give ${j} (${s.kind}): ${st}, expected ${want}`);
    if (s.kind === 'valid') valid.push(j);
  });
  if (x === undefined) {
    if (valid.length > 0) problems.push('no dial to the exporter');
    return { problems, withdrawals: 0, messages: msgs.length, trace: [] };
  }
  const xops = net.opsOn(x.wire);
  const start = xops[0];
  if (start === undefined || start.type !== 'op:start-session') { problems.push('no start on the exporter session'); return { problems, withdrawals: 0, messages: 0, trace: [] }; }
  const kE = start.sessionPubkey;
  const sid = sessionId(publicId(kE), publicId(x.kp.publicKey));
  const withdrawals: { idx: number; answerPos: number }[] = [];
  xops.forEach((op, idx) => {
    if (op.type !== 'op:deliver' || op.args.length === 0 || !isSymbol(op.args[0]!, 'withdraw-gift')) return;
    const n = withdrawals.length;
    if (op.to.type !== 'desc:export' || op.to.position !== 0) problems.push(`withdrawal ${n}: not sent to the bootstrap object`);
    if (op.answerPos === false) { problems.push(`withdrawal ${n}: asks no answer`); return; }
    if (op.args.length !== 2) problems.push(`withdrawal ${n}: arguments are not [withdraw-gift envelope]`);
    const envs = op.args[1] === undefined ? [] : descriptorsIn(op.args[1]);
    const env = envs[0];
    if (env === undefined || !isReceiveEnvelope(env)) { problems.push(`withdrawal ${n}: not an enveloped handoff-receive`); return; }
    const rcv = env.signed;
    if (rcv.handoffCount !== n) problems.push(`withdrawal ${n}: handoffCount ${rcv.handoffCount}`);
    if (!sameBytes(rcv.receivingSession, sid)) problems.push(`withdrawal ${n}: receivingSession is not E.sessionId`);
    if (!sameBytes(rcv.receivingSide, publicId(kE))) problems.push(`withdrawal ${n}: receivingSide is not publicId(K(E).publicKey)`);
    if (!verifyEnvelope(kS, env)) problems.push(`withdrawal ${n}: not signed with K(S)`);
    const want = sent[valid[n] ?? -1]?.give;
    if (want === undefined || enc(descToSyrup(want)) !== enc(descToSyrup(rcv.signedGive))) problems.push(`withdrawal ${n}: signedGive is not the ${n}-th valid give received`);
    withdrawals.push({ idx, answerPos: op.answerPos });
  });
  const xDials = net.calls.filter((c) => c.kind === 'dial' && c.to.designator === 'x').length;
  if (xDials !== 1) problems.push(`${xDials} dials to the exporter`);
  if (withdrawals.length !== valid.length) problems.push(`${valid.length} valid gives, ${withdrawals.length} withdrawals`);
  // Messages to each valid promise: on x, to desc:answer of its withdrawal, after it, in send order.
  const toAnswer = (op: Op, pos: number): boolean => op.type === 'op:deliver' && op.to.type === 'desc:answer' && op.to.position === pos;
  valid.forEach((j, n) => {
    const w = withdrawals[n];
    if (w === undefined) return;
    const want = msgs.filter((m) => m.target === j).map((m) => `m ${m.n}`);
    const seen: string[] = [];
    xops.forEach((op, idx) => {
      if (!toAnswer(op, w.answerPos) || op.type !== 'op:deliver') return;
      if (idx < w.idx) problems.push(`give ${j}: a message to its promise precedes its withdrawal`);
      const [m, k] = op.args;
      seen.push(`${typeof m === 'string' ? m : '?'} ${typeof k === 'bigint' ? k : '?'}`);
    });
    if (JSON.stringify(seen) !== JSON.stringify(want)) problems.push(`give ${j}: messages ${seen.join(',')} for ${want.join(',')}`);
  });
  const invalidTargets = new Set(sent.map((s, j) => (s.kind === 'valid' ? -1 : j)));
  for (const m of msgs) if (invalidTargets.has(m.target)) {
    for (const e of net.out) if (e.item !== 'close' && e.item.type === 'op:deliver' && e.wire !== g.wire) {
      const args: readonly SyrupValue[] = e.item.args;
      if (args[0] === 'm' && args[1] === m.n) problems.push(`a message to refused give ${m.target} was sent`);
    }
  }
  const trace = net.out.map((e) => `${e.wire.label} ${e.item === 'close' ? 'close' : toHex(encodeOp(e.item))}`);
  for (const v of got) trace.push(v instanceof Ref ? settled(a, v) : 'desc');
  return { problems, withdrawals: withdrawals.length, messages: msgs.length, trace };
}
