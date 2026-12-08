// Gifter and Receiver order, over random runs.
//
// giverRun: peer 'a' holds presences of objects of two Exporters ('x', 'y', played by hand) and sends
// random values holding them to two receivers ('r', 's', played by hand). Every give written on a
// receiver's session must follow the deposit of its gift id on the Exporter's session, with the fields
// of PEER-GIVE-1, one gift id and one deposit per occurrence in walk order (PEER-GIVE-2), the gift ids
// being the peer's next draws (PEER-KEY-2).
//
// receiverRun: peer 'a' receives gives from a gifter 'g' (played by hand) naming Exporters 'x' and
// 'y' (played by hand, dialled when the scheduler chooses); its application sends messages to each
// promise it got at random times. On each Exporter's session, every withdraw-gift precedes the
// messages sent to its promise, which follow in the order sent (PEER-RCV-1 to PEER-RCV-4).
import { Harness, bytes, loc, kpOf, drawn, hex, toHex, CLOSE, deliver, E, A, IO, sym, SEED_G, SEED_R, SEED_M, SEED_S } from './harness.ts';
import type { CreatePeer, RawPeer, Half } from './harness.ts';
import { prng, below, choose, linkDiscipline } from './network.ts';
import type { Rand } from './network.ts';
import { publicId, keyPairFromSeed } from '../../crypto/index.ts';
import { signEnvelope, verifyEnvelope, collectDescriptors, descToSyrup } from '../../messages/index.ts';
import type { Op, Descriptor, DescHandoffGive, DescSigEnvelope, DescHandoffReceive } from '../../messages/index.ts';
import { samePeer } from '../../locators/index.ts';
import { Ref } from '../../session/index.ts';
import type { Value, Session } from '../../session/index.ts';

const eqBytes = (a: Uint8Array, b: Uint8Array): boolean => toHex(a) === toHex(b);
const labelOf = (w: Half): string => w.label;

/** The descriptors of an op's arguments, in walk order. */
function descsOf(op: Op): readonly Descriptor[] {
  return op.type === 'op:deliver' ? collectDescriptors(op.args) : [];
}
function giveOf(d: Descriptor): DescSigEnvelope<DescHandoffGive> | undefined {
  if (d.type !== 'desc:sig-envelope' || d.signed.type !== 'desc:handoff-give') return undefined;
  const g = d.signed;
  return { type: 'desc:sig-envelope', signed: g, signature: d.signature };
}

export interface RunOutcome { readonly problems: readonly string[]; readonly trace: readonly string[]; readonly transcript: readonly string[] }

export function giverRun(createPeer: CreatePeer, seed: number, steps: number): RunOutcome {
  const r: Rand = prng(seed);
  const h = new Harness(createPeer, false);
  const a = h.mk('a');
  const held: Ref[][] = [[], []];
  a.register(bytes('keep'), a.vat.makeObject((args) => {
    for (const x of args) if (x instanceof Ref) held[h.v['who'] === 'x' ? 0 : 1]!.push(x);
    return true;
  }));
  // Exporters x and y: each gives a three presences, at its export positions 5, 6, 7.
  const exporters: RawPeer[] = [];
  const exporterWire: Half[] = [];
  const exporterSession: Session[] = [];
  ['x', 'y'].forEach((name, i) => {
    const raw = h.raw(name, i === 0 ? SEED_G : SEED_R, 'a');
    raw.start();
    exporters.push(raw);
    exporterWire.push(h.WIRES[h.WIRES.length - 1]!);
    exporterSession.push(raw.conn.session!);
    h.v['who'] = name;
    raw.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
    raw.send(deliver(A(0), [IO(5), IO(6), IO(7)], false, false));
    h.go();
  });
  const receivers: RawPeer[] = [];
  const receiverWire: Half[] = [];
  ['r', 's'].forEach((name, i) => {
    const raw = h.raw(name, i === 0 ? SEED_M : SEED_S, 'a');
    raw.start();
    receivers.push(raw);
    receiverWire.push(h.WIRES[h.WIRES.length - 1]!);
  });
  h.go();
  if (held[0]!.length !== 3 || held[1]!.length !== 3) throw new Error('setup: presences not received');
  // Draws so far: one key pair per session, in the order opened (PEER-KEY-1): x, y, r, s.
  let draws = 4;
  const sessionKey = [kpOf('a', 1), kpOf('a', 2)];
  const local = a.vat.makeObject(() => true);
  const problems: string[] = [];
  const trace: string[] = [];
  const start = h.OUT.length;
  // The expected gift ids, in the order the hook is called: [exporter index, presence index, gift draw].
  const expected: [number, number, number][] = [];

  function randomValue(depth: number, occ: [number, number][]): Value {
    const k = below(r, depth > 1 ? 4 : 6);
    if (k === 0) return 'text';
    if (k === 1) return local;
    if (k === 2 || k === 4) { const e = below(r, 2); const p = below(r, 3); occ.push([e, p]); return held[e]![p]!; }
    if (k === 3 || k === 5) { const n = 1 + below(r, 3); const xs: Value[] = []; for (let i = 0; i < n; i++) xs.push(randomValue(depth + 1, occ)); return xs; }
    return 1n;
  }

  for (let i = 0; i < steps; i++) {
    const c = below(r, 10);
    if (c < 2) {
      // Something else on an Exporter's session, so that deposits follow other operations there.
      const e = below(r, 2);
      a.vat.send(exporterSession[e]!.bootstrap(), [sym('ping'), BigInt(i)]);
      trace.push(`ping ${e}`);
    } else {
      const ri = below(r, 2);
      const occ: [number, number][] = [];
      const value = randomValue(0, occ);
      a.vat.send(receivers[ri]!.conn.session!.bootstrap(), [sym('hi'), value], below(r, 2) === 0 ? { answer: true } : {});
      // The hook is called once per occurrence of a Ref of another session, in walk order.
      for (const [e, p] of occ) { draws += 1; expected.push([e, p, draws]); }
      trace.push(`send to ${ri}: ${occ.map(([e, p]) => `${e}.${p}`).join(',')}`);
    }
  }
  h.go();
  // What was emitted after the setup.
  const out = h.OUT.slice(start);
  const deposits: { at: number; wire: string; gid: string; pos: number }[] = [];
  const gives: { at: number; wire: string; give: DescSigEnvelope<DescHandoffGive> }[] = [];
  out.forEach(([label, item], at) => {
    if (item === CLOSE) return;
    if (item.type === 'op:deliver' && item.to.type === 'desc:export' && item.to.position === 0
      && typeof item.args[0] === 'symbol' && Symbol.keyFor(item.args[0]) === 'deposit-gift') {
      const [, gid, ref] = item.args;
      const d = ref !== undefined ? descsOf({ ...item, args: [ref] })[0] : undefined;
      if (!(gid instanceof Uint8Array) || d === undefined || d.type !== 'desc:export' || item.args.length !== 3) {
        problems.push(`a malformed deposit: ${h.show(item)}`);
        return;
      }
      if (item.answerPos !== false || item.resolveMe !== false) problems.push('a deposit asks for an answer');
      deposits.push({ at, wire: label, gid: toHex(gid), pos: d.position });
    }
    for (const d of descsOf(item)) {
      const g = giveOf(d);
      if (g !== undefined) gives.push({ at, wire: label, give: g });
    }
  });
  if (gives.length !== expected.length) problems.push(`${gives.length} gives for ${expected.length} occurrences`);
  if (deposits.length !== expected.length) problems.push(`${deposits.length} deposits for ${expected.length} occurrences`);
  expected.forEach(([e, p, draw], i) => {
    const gid = toHex(drawn('a', draw));
    const g = gives[i];
    const dep = deposits[i];
    if (g === undefined || dep === undefined) return;
    const give = g.give.signed;
    if (toHex(give.giftId) !== gid) problems.push(`give ${i}: gift id is not draw ${draw}`);
    if (dep.gid !== gid) problems.push(`deposit ${i}: gift id is not draw ${draw}`);
    if (dep.wire !== labelOf(exporterWire[e]!)) problems.push(`deposit ${i} on ${dep.wire}, not on the Exporter's session`);
    if (dep.pos !== 5 + p) problems.push(`deposit ${i} deposits E${dep.pos}, not the presence's E${5 + p}`);
    if (!(dep.at < g.at)) problems.push(`give ${i} is emitted before its deposit`);
    const ri = receiverWire.findIndex((w) => w.label === g.wire);
    if (ri < 0) { problems.push(`give ${i} on ${g.wire}`); return; }
    if (!eqBytes(give.receiverKey, receivers[ri]!.kp.publicKey)) problems.push(`give ${i}: receiverKey`);
    if (!samePeer(give.exporterLocation, loc(e === 0 ? 'x' : 'y'))) problems.push(`give ${i}: exporterLocation`);
    if (!eqBytes(give.session, exporterSession[e]!.sessionId!)) problems.push(`give ${i}: session`);
    if (!eqBytes(give.gifterSide, publicId(sessionKey[e]!.publicKey))) problems.push(`give ${i}: gifterSide`);
    if (!verifyEnvelope(sessionKey[e]!.publicKey, g.give)) problems.push(`give ${i}: not signed with K(T)`);
  });
  // PEER-KEY-2: the random source is called only with 32, once per session and once per gift.
  if (h.RANDOM.some(([, n]) => n !== 32)) problems.push('random called with a length other than 32');
  if (h.RANDOM.length !== draws) problems.push(`${h.RANDOM.length} draws, expected ${draws}`);
  const ld = linkDiscipline(h);
  if (ld !== undefined) problems.push(ld);
  return { problems, trace, transcript: h.OUT.map((x) => h.show(x)) };
}

// --------------------------------------------------------------------------------------------

export function receiverRun(createPeer: CreatePeer, seed: number, steps: number): RunOutcome {
  const r: Rand = prng(seed);
  const h = new Harness(createPeer, false);
  const a = h.mk('a');
  const got: Value[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { got.push(args[0] ?? false); return true; }));
  const g = h.raw('g', SEED_G, 'a');
  g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  h.go();
  const S = g.conn.session!;
  const KS = kpOf('a', 1);
  const receiverKey = KS.publicKey;
  const names = ['x', 'y'];
  const seeds = [SEED_R, SEED_M];
  const exporter: (RawPeer | undefined)[] = [undefined, undefined];
  const exporterWire: (Half | undefined)[] = [undefined, undefined];
  // a's draws: 1 for its session with g, then one per dialled session in the order opened.
  const keyDraw: number[] = [0, 0];
  let sessionsOpened = 1;
  const started = [false, false];
  const otherKey = keyPairFromSeed(hex(SEED_S));
  // The gives, in the order sent: exporter index, whether it is good, the promise the app got.
  const gives: { e: number; good: boolean; d: DescSigEnvelope<DescHandoffGive>; sent: number }[] = [];
  const problems: string[] = [];
  const trace: string[] = [];
  let ngive = 0;
  const sendGive = (): void => {
    const e = below(r, 2);
    const good = below(r, 6) !== 0;
    const d = signEnvelope(keyPairFromSeed(hex(SEED_G)).privateKey, {
      type: 'desc:handoff-give',
      receiverKey: good ? receiverKey : otherKey.publicKey,
      exporterLocation: loc(names[e]!),
      session: hex('11'.repeat(32)),
      gifterSide: publicId(keyPairFromSeed(hex(SEED_G)).publicKey),
      giftId: bytes(`gift${ngive}`),
    });
    ngive += 1;
    g.send(deliver(A(0), [descToSyrup(d)], false, false));
    gives.push({ e, good, d, sent: 0 });
    trace.push(`give ${gives.length - 1} via ${names[e]!}${good ? '' : ' (not for a)'}`);
  };
  const turn = (): void => { const q = h.TURNS['a']!; if (q.length > 0) q.shift()!(); };
  const appSend = (): void => {
    if (got.length === 0) return;
    const i = below(r, got.length);
    const p = got[i];
    if (!(p instanceof Ref)) return;
    a.vat.send(p, ['msg', BigInt(i), BigInt(gives[i]!.sent)]);
    gives[i]!.sent += 1;
    trace.push(`app sends to ${i}`);
  };
  const open = (): void => {
    const di = h.DIALS.findIndex((d) => d.from === 'a');
    if (di < 0) return;
    const e = names.indexOf(h.DIALS[di]!.peer.designator);
    exporter[e] = h.raw(names[e]!, seeds[e]!, 'a', di);
    exporterWire[e] = h.WIRES[h.WIRES.length - 1];
    sessionsOpened += 1;
    keyDraw[e] = sessionsOpened;
    trace.push(`dial to ${names[e]!} opened`);
  };
  const start = (): void => {
    const e = below(r, 2);
    if (exporter[e] === undefined || started[e]) return;
    exporter[e]!.start();
    started[e] = true;
    trace.push(`${names[e]!} started`);
  };
  for (let i = 0; i < steps; i++) {
    const c = below(r, 10);
    if (c < 3) sendGive(); else if (c < 6) turn(); else if (c < 8) appSend(); else if (c < 9) open(); else start();
  }
  // Then let everything happen: every turn, every dial opened, every exporter started.
  for (;;) {
    const before = h.OUT.length + (h.TURNS['a']!.length) + h.DIALS.length;
    while (h.TURNS['a']!.length > 0) turn();
    while (h.DIALS.length > 0) open();
    for (let e = 0; e < 2; e++) if (exporter[e] !== undefined && !started[e]) { exporter[e]!.start(); started[e] = true; }
    if (h.OUT.length + h.TURNS['a']!.length + h.DIALS.length === before && h.TURNS['a']!.length === 0) break;
  }
  if (got.length !== gives.length) problems.push(`${got.length} values reached the application for ${gives.length} gives`);
  // Bad gives: the promise is broken with err('not the receiver') and nothing is withdrawn for them.
  gives.forEach((gv, i) => {
    const p = got[i];
    if (!(p instanceof Ref)) { problems.push(`give ${i} reached the application as ${h.show(p)}`); return; }
    if (!gv.good) {
      const s = h.st('a', p);
      if (s !== 'broken err("not the receiver")') problems.push(`give ${i} (not for a): ${s}`);
    }
  });
  for (let e = 0; e < 2; e++) {
    const raw = exporter[e];
    const mine = gives.map((gv, i) => ({ ...gv, i })).filter((gv) => gv.e === e && gv.good);
    if (raw === undefined) { if (mine.length > 0) problems.push(`no dial to ${names[e]!}`); continue; }
    const label = exporterWire[e]!.label;
    const ops: Op[] = [];
    for (const [l, it] of h.OUT) if (l === label && it !== CLOSE) ops.push(it);
    const E_ = raw.conn.session!;
    const KE = kpOf('a', keyDraw[e]!);
    let count = 0;
    const answerOf = new Map<number, number>(); // answerPos -> give index
    const nextSeq = new Map<number, number>();
    for (const op of ops) {
      if (op.type !== 'op:deliver') continue;
      const a0 = op.args[0];
      if (op.to.type === 'desc:export' && op.to.position === 0 && typeof a0 === 'symbol' && Symbol.keyFor(a0) === 'withdraw-gift') {
        const env = descsOf({ ...op, args: [op.args[1] ?? false] })[0];
        if (env === undefined || env.type !== 'desc:sig-envelope' || env.signed.type !== 'desc:handoff-receive') { problems.push('a malformed withdraw-gift'); continue; }
        const rc: DescHandoffReceive = env.signed;
        const want = mine[count];
        if (want === undefined) { problems.push(`an extra withdrawal on ${names[e]!}`); continue; }
        if (rc.handoffCount !== count) problems.push(`withdrawal ${count} on ${names[e]!} has handoffCount ${rc.handoffCount}`);
        if (!eqBytes(rc.receivingSession, E_.sessionId!)) problems.push('receivingSession');
        if (!eqBytes(rc.receivingSide, publicId(KE.publicKey))) problems.push('receivingSide');
        if (!verifyEnvelope(KS.publicKey, env)) problems.push('the receive is not signed with K(S)');
        if (toHex(rc.signedGive.signed.giftId) !== toHex(want.d.signed.giftId) || toHex(rc.signedGive.signature) !== toHex(want.d.signature)) {
          problems.push(`withdrawal ${count} on ${names[e]!} is for another give`);
        }
        if (!verifyEnvelope(keyPairFromSeed(hex(SEED_G)).publicKey, rc.signedGive)) problems.push('signedGive is not the give received');
        if (typeof op.answerPos !== 'number') problems.push('a withdrawal asks no answer');
        else answerOf.set(op.answerPos, want.i);
        count += 1;
      } else if (op.to.type === 'desc:answer') {
        const gi = answerOf.get(op.to.position);
        if (gi === undefined) { problems.push(`a message to A${op.to.position} before its withdrawal`); continue; }
        const [m, i, j] = op.args;
        if (m !== 'msg' || i !== BigInt(gi)) { problems.push(`A${op.to.position} got ${h.show(op.args)}`); continue; }
        const n = nextSeq.get(gi) ?? 0;
        if (j !== BigInt(n)) problems.push(`give ${gi}: message ${String(j)} arrived when ${n} was next`);
        nextSeq.set(gi, n + 1);
      }
    }
    if (count !== mine.length) problems.push(`${count} withdrawals on ${names[e]!} for ${mine.length} gives`);
    for (const gv of mine) if ((nextSeq.get(gv.i) ?? 0) !== gv.sent) problems.push(`give ${gv.i}: ${nextSeq.get(gv.i) ?? 0} of ${gv.sent} messages reached the Exporter`);
  }
  void S;
  const ld = linkDiscipline(h);
  if (ld !== undefined) problems.push(ld);
  return { problems, trace, transcript: h.OUT.map((x) => h.show(x)) };
}
