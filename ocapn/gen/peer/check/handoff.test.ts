// Gifter and Receiver: the deposit before its give (PEER-GIVE-1, PEER-GIVE-2), and the withdrawal before
// the application's messages (PEER-RCV-1 to PEER-RCV-4), over random values and random interleavings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { Ref } from '../../session/index.ts';
import type { Value, Session } from '../../session/index.ts';
import type { DescHandoffGive, DescHandoffReceive, DescSigEnvelope, Op, OpDeliver } from '../../messages/index.ts';
import { descFromSyrup, descToSyrup, signEnvelope, verifyEnvelope } from '../../messages/index.ts';
import { publicId, keyPairFromSeed } from '../../crypto/index.ts';
import { samePeer, peerLocator } from '../../locators/index.ts';
import { symbol, record, encode } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { Net, RecordingRandom, drawn, rawKey, deliverOp, toE, toA, loc, bytes, toHex, sameBytes, errText } from './net.ts';
import type { RawPeer } from './net.ts';
import { Rng } from './prng.ts';

const isRec = (v: unknown, label: string): v is { kind: 'record'; label: symbol; fields: readonly SyrupValue[] } =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Uint8Array) && !(v instanceof Ref)
  && Reflect.get(v, 'kind') === 'record' && Reflect.get(v, 'label') === symbol(label);

const startKey = (w: RawPeer): Uint8Array => {
  const op = w.wire.sent.find((o) => o.type === 'op:start-session');
  if (op === undefined || op.type !== 'op:start-session') throw new Error('no start sent');
  return op.sessionPubkey;
};

// ---------- Gifter ----------

interface RefInfo { readonly ref: Ref; readonly session: number | 'S' | 'local'; readonly desc: SyrupValue | undefined }

function gifterWorld(seed: number): {
  net: Net; rr: RecordingRandom; T: RawPeer[]; r: RawPeer; pool: RefInfo[]; S: Session;
} {
  const net = new Net(Unit);
  const rr = new RecordingRandom((n) => drawn('a', n));
  const a = net.mk('a', { random: rr.fn });
  const held: Ref[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { const x = args[0]; if (x instanceof Ref) held.push(x); return true; }));
  const T = [net.raw('x', rawKey(seed, 1), 'a'), net.raw('y', rawKey(seed, 2), 'a')];
  const r = net.raw('r', rawKey(seed, 3), 'a');
  const pool: RefInfo[] = [];
  for (const [i, x] of T.entries()) {
    x.start();
    x.send(deliverOp(toE(0), [symbol('fetch'), bytes('keep')], 0, false));
    x.send(deliverOp(toA(0), [record(symbol('desc:import-object'), [5n])], false, false));
    x.send(deliverOp(toA(0), [record(symbol('desc:import-promise'), [6n])], false, false));
    net.tn('a');
    pool.push({ ref: held[held.length - 2]!, session: i, desc: record(symbol('desc:export'), [5n]) });
    pool.push({ ref: held[held.length - 1]!, session: i, desc: record(symbol('desc:export'), [6n]) });
    const before = x.wire.sent.length;
    const q = a.vat.send(x.conn.session!.bootstrap(), [symbol('make')], { answer: true })!;
    const mk = x.wire.sent.slice(before).find((o): o is OpDeliver => o.type === 'op:deliver');
    if (mk === undefined || mk.answerPos === false) throw new Error('setup: no question emitted');
    pool.push({ ref: q, session: i, desc: record(symbol('desc:answer'), [BigInt(mk.answerPos)]) });
  }
  r.start();
  r.send(deliverOp(toE(0), [symbol('fetch'), bytes('keep')], 0, false));
  r.send(deliverOp(toA(0), [record(symbol('desc:import-object'), [5n])], false, false));
  net.tn('a');
  pool.push({ ref: held[held.length - 1]!, session: 'S', desc: undefined });
  pool.push({ ref: a.vat.makeObject(() => 1n), session: 'local', desc: undefined });
  return { net, rr, T, r, pool, S: r.conn.session! };
}

function randomValue(rng: Rng, pool: readonly RefInfo[], depth: number): Value {
  const c = rng.int(depth > 0 ? 7 : 4);
  if (c === 0) return 'txt';
  if (c === 1) return BigInt(rng.int(100));
  if (c <= 3) return rng.pick(pool).ref;
  const n = rng.int(4);
  const items: Value[] = [];
  for (let i = 0; i < n; i++) items.push(randomValue(rng, pool, depth - 1));
  if (c === 4) return items;
  if (c === 5) return { kind: 'record', label: symbol('rec'), fields: items };
  return { kind: 'struct', entries: items.map((v, i): readonly [Value, Value] => [`k${i}`, v]) };
}

interface Found { readonly give: DescSigEnvelope<DescHandoffGive>; readonly info: RefInfo }

/** Walks the sent Value and what was emitted for it side by side; returns each give with the Ref it stands for. */
function walk(sent: Value, emitted: SyrupValue, pool: readonly RefInfo[], out: Found[]): void {
  if (sent instanceof Ref) {
    const info = pool.find((p) => p.ref === sent)!;
    if (typeof info.session === 'number') {
      assert.ok(isRec(emitted, 'desc:sig-envelope'), 'a Ref of another session is written as a signed give');
      const d = descFromSyrup(emitted);
      assert.ok(d.type === 'desc:sig-envelope' && d.signed.type === 'desc:handoff-give');
      const give: DescSigEnvelope<DescHandoffGive> = { type: d.type, signed: d.signed, signature: d.signature };
      out.push({ give, info });
    } else {
      assert.ok(!isRec(emitted, 'desc:sig-envelope'), 'a Ref of this session or a local one is not a give');
    }
    return;
  }
  if (Array.isArray(sent)) {
    assert.ok(Array.isArray(emitted) && emitted.length === sent.length);
    sent.forEach((v, i) => { walk(v, emitted[i]!, pool, out); });
    return;
  }
  if (typeof sent === 'object' && sent !== null && !(sent instanceof Uint8Array) && 'kind' in sent) {
    if (sent.kind === 'record') {
      assert.ok(isRec(emitted, 'rec') && emitted.fields.length === sent.fields.length);
      sent.fields.forEach((v, i) => { walk(v, emitted.fields[i]!, pool, out); });
      return;
    }
    if (sent.kind === 'struct') {
      assert.ok(typeof emitted === 'object' && emitted !== null && !Array.isArray(emitted) && !(emitted instanceof Uint8Array) && 'kind' in emitted && emitted.kind === 'struct');
      for (const [k, v] of sent.entries) {
        const e = emitted.entries.find(([ek]) => ek === k);
        assert.ok(e !== undefined);
        walk(v, e[1], pool, out);
      }
    }
  }
}

test('PEER-GIVE-1, PEER-GIVE-2, PEER-KEY-2: random Values with Refs of other sessions: one gift id and one deposit per occurrence, each deposit before the give', () => {
  let gives = 0;
  for (let seed = 1; seed <= 80; seed++) {
    const rng = new Rng(seed);
    const { net, rr, T, r, pool, S } = gifterWorld(seed);
    const a = net.peer('a');
    const KT = T.map(startKey);
    for (let step = 0; step < 8; step++) {
      const value = randomValue(rng, pool, 3);
      const outAt = net.out.length;
      const drawAt = rr.draws.length;
      const answer = rng.bool();
      a.vat.send(S.bootstrap(), [value], { answer });
      net.tn('a');
      const emitted = net.out.slice(outAt);
      const carryAt = emitted.findIndex((e) => e.label === r.wire.label && e.item !== 'close' && e.item.type === 'op:deliver' && e.item.to.type === 'desc:export' && e.item.to.position === 0);
      assert.ok(carryAt >= 0, `seed ${seed}: the message is passed (the hook never declines)`);
      const carry = emitted[carryAt]!.item;
      assert.ok(carry !== 'close' && carry.type === 'op:deliver');
      const found: Found[] = [];
      walk(value, carry.args[0]!, pool, found);
      const deposits = emitted.map((e, i) => ({ e, i })).filter(({ e }) => e.item !== 'close' && e.item.type === 'op:deliver' && e.item.args[0] === symbol('deposit-gift'));
      const draws = rr.draws.slice(drawAt);
      assert.equal(found.length, deposits.length, 'one deposit per occurrence');
      assert.equal(draws.length, found.length, 'one gift id drawn per occurrence');
      assert.ok(rr.lengths.every((l) => l === 32));
      // Draws and deposits in the same order (each hook call draws, then deposits).
      deposits.forEach(({ e, i }, n) => {
        const op = e.item;
        assert.ok(op !== 'close' && op.type === 'op:deliver');
        assert.ok(op.args.length === 3 && op.args[1] instanceof Uint8Array);
        assert.equal(toHex(op.args[1]), toHex(draws[n]!), 'deposits in the order of the draws');
        assert.equal(op.answerPos, false, 'a deposit asks no answer');
        assert.equal(op.resolveMe, false);
        assert.ok(i < carryAt, 'the deposit precedes the operation that carries the give');
      });
      for (const f of found) {
        const g = f.give.signed;
        const t = f.info.session;
        assert.ok(typeof t === 'number');
        const Tsess = T[t]!.conn.session!;
        const dep = deposits.find(({ e }) => e.item !== 'close' && e.item.type === 'op:deliver' && e.item.args[1] instanceof Uint8Array && toHex(e.item.args[1]) === toHex(g.giftId));
        assert.ok(dep !== undefined, 'a deposit with the give\'s gift id');
        assert.equal(dep.e.label, T[t]!.wire.label, 'deposited on the session the Ref belongs to');
        const dop = dep.e.item;
        assert.ok(dop !== 'close' && dop.type === 'op:deliver');
        assert.equal(toHex(encode(dop.args[2]!)), toHex(encode(f.info.desc!)), 'the deposit names the Ref on T');
        assert.ok(sameBytes(g.receiverKey, r.kp.publicKey), 'receiverKey');
        assert.ok(samePeer(g.exporterLocation, Tsess.peerLocation!) && g.exporterLocation.designator === Tsess.peerLocation!.designator, 'exporterLocation');
        assert.ok(sameBytes(g.session, Tsess.sessionId), 'session');
        assert.ok(sameBytes(g.gifterSide, publicId(KT[t]!)), 'gifterSide');
        assert.ok(verifyEnvelope(KT[t]!, f.give), 'signed with K(T)');
        gives += 1;
      }
    }
    assert.deepEqual(net.violations(), []);
  }
  assert.ok(gives > 300, `${gives} gives`);
});

test('PEER-GIVE-2: on T the deposit follows every operation emitted on T before it', () => {
  const { net, T, pool, S } = gifterWorld(77);
  const a = net.peer('a');
  const x = T[0]!;
  const ref = pool.find((p) => p.session === 0)!.ref;
  const at = x.wire.sent.length;
  a.vat.send(x.conn.session!.bootstrap(), ['first'], { answer: true });
  a.vat.send(S.bootstrap(), [ref, ref]);
  a.vat.send(x.conn.session!.bootstrap(), ['last']);
  net.tn('a');
  const kinds = x.wire.sent.slice(at).map((o) => (o.type === 'op:deliver' ? o.args[0] : o.type));
  assert.deepEqual(kinds, ['first', symbol('deposit-gift'), symbol('deposit-gift'), 'last']);
});

// ---------- Receiver ----------

interface Got { readonly ref: Ref; readonly give: DescSigEnvelope<DescHandoffGive>; readonly valid: boolean; sent: string[] }

test('PEER-RCV-1, PEER-RCV-2, PEER-RCV-3, PEER-RCV-4, PEER-DIAL-1, PEER-DIAL-3: random gives and sends: each withdrawal precedes the messages sent to its promise, in order', () => {
  let checked = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const rng = new Rng(seed);
    const net = new Net(Unit);
    const rr = new RecordingRandom((n) => drawn('a', n));
    const a = net.mk('a', { random: rr.fn });
    const received: Ref[] = [];
    a.register(bytes('keep'), a.vat.makeObject((args) => { const x = args[0]; if (x instanceof Ref) received.push(x); return true; }));
    const g = net.raw('g', rawKey(seed, 9), 'a');
    g.start();
    const KS = startKey(g);
    g.send(deliverOp(toE(0), [symbol('fetch'), bytes('keep')], 0, false));
    net.tn('a');
    const exporters = ['x', 'y'];
    const raws = new Map<string, RawPeer>();
    const gives: DescSigEnvelope<DescHandoffGive>[] = [];
    const gots: Got[] = [];
    let ngive = 0; let nmsg = 0;
    const turnsAt: number[] = [];
    const sendGive = (): void => {
      const kind = rng.int(10);
      const valid = kind > 1;
      // kind 2: a give whose signature does not verify; the Receiver does not check it (PEER-RCV-2).
      const give = signEnvelope(kind === 2 ? rawKey(seed, 77).privateKey : g.kp.privateKey, {
        type: 'desc:handoff-give',
        receiverKey: kind === 0 ? g.kp.publicKey : KS,
        exporterLocation: kind === 1 ? peerLocator('tcp-testing-only', 'a', [['port', '1']]) : loc(rng.pick(exporters)),
        session: new Uint8Array(32).fill(0x11), gifterSide: publicId(g.kp.publicKey), giftId: bytes(`gift${ngive++}`),
      } satisfies DescHandoffGive);
      gives.push(give);
      const before = net.enqueued.get('a')!;
      g.send(deliverOp(toA(0), [descToSyrup(give)], false, false));
      turnsAt.push(net.enqueued.get('a')! - before);
    };
    const step = (): boolean => {
      // Match newly received promises to their gives (the keep object runs in a turn).
      while (gots.length < received.length) {
        const i = gots.length;
        const give = gives[i]!;
        gots.push({ ref: received[i]!, give, valid: sameBytes(give.signed.receiverKey, KS) && give.signed.exporterLocation.designator !== 'a', sent: [] });
      }
      const r = rng.next();
      if (r < 0.2 && ngive < 6) { sendGive(); return true; }
      if (r < 0.5 && gots.length > 0) {
        const t = rng.pick(gots);
        const tag = `${gots.indexOf(t)}.${t.sent.length}`;
        a.vat.send(t.ref, ['m', tag], { answer: rng.bool() });
        t.sent.push(tag);
        nmsg += 1;
        return true;
      }
      if (r < 0.75 && net.turns.get('a')!.length > 0) { net.runTurn('a'); return true; }
      if (r < 0.88 && net.dials.length > 0) {
        const i = rng.int(net.dials.length);
        const d = net.dials[i]!;
        const x = net.raw(d.peer.designator, rawKey(seed, 100 + raws.size), 'a', i);
        raws.set(d.peer.designator, x);
        return true;
      }
      const unstarted = [...raws.values()].filter((x) => x.conn.session?.state === 'handshaking');
      if (unstarted.length > 0) { rng.pick(unstarted).start(); return true; }
      return ngive < 6 || nmsg < 12 || net.turns.get('a')!.length > 0 || net.dials.length > 0;
    };
    for (let i = 0; i < 400 && step(); i++);
    // Finish: every give sent, every dial served and started, every turn run.
    for (;;) {
      while (gots.length < received.length) {
        const i = gots.length; const give = gives[i]!;
        gots.push({ ref: received[i]!, give, valid: sameBytes(give.signed.receiverKey, KS) && give.signed.exporterLocation.designator !== 'a', sent: [] });
      }
      if (net.turns.get('a')!.length > 0) { net.runTurn('a'); continue; }
      if (net.dials.length > 0) { const d = net.dials[0]!; raws.set(d.peer.designator, net.raw(d.peer.designator, rawKey(seed, 100 + raws.size), 'a', 0)); continue; }
      const un = [...raws.values()].find((x) => x.conn.session?.state === 'handshaking');
      if (un !== undefined) { un.start(); continue; }
      break;
    }
    // PEER-RCV-1: each enveloped give queued one turn when received.
    assert.ok(turnsAt.every((n) => n >= 1));
    assert.equal(gots.length, gives.length, 'every give reached the application as a Ref');
    // PEER-DIAL-1: one dial per exporter.
    const dialled = net.allDials.map((d) => d.peer.designator).sort();
    assert.deepEqual(dialled, [...new Set(dialled)], 'at most one dial per exporter');
    for (const [name, x] of raws) {
      const E = x.conn.session!;
      assert.equal(E.state, 'established');
      const KE = startKey(x);
      const ops = x.wire.sent;
      const wds = ops.map((o, i) => ({ o, i })).filter(({ o }) => o.type === 'op:deliver' && o.args[0] === symbol('withdraw-gift'));
      const mine = gots.filter((t) => t.valid && t.give.signed.exporterLocation.designator === name);
      assert.equal(wds.length, mine.length, `${name}: one withdrawal per valid give`);
      wds.forEach(({ o, i }, n) => {
        assert.ok(o.type === 'op:deliver' && o.to.type === 'desc:export' && o.to.position === 0);
        assert.ok(typeof o.answerPos === 'number', 'the withdrawal asks an answer');
        const env = descFromSyrup(o.args[1]!);
        assert.ok(env.type === 'desc:sig-envelope' && env.signed.type === 'desc:handoff-receive');
        const rec: DescHandoffReceive = env.signed;
        assert.equal(rec.handoffCount, n, 'counts 0, 1, 2, ... on E');
        assert.ok(sameBytes(rec.receivingSession, E.sessionId));
        assert.ok(sameBytes(rec.receivingSide, publicId(KE)));
        assert.ok(verifyEnvelope(KS, env), 'signed with K(S)');
        const t = mine.find((m) => toHex(encode(descToSyrup(m.give))) === toHex(encode(descToSyrup(rec.signedGive))));
        assert.ok(t !== undefined, 'signedGive is the give received');
        // Messages sent to its promise: after it, in order, addressed to its answer.
        const msgs = ops.map((q, j) => ({ q, j })).filter(({ q }) => q.type === 'op:deliver' && q.to.type === 'desc:answer' && q.to.position === o.answerPos && q.args[0] === 'm');
        assert.deepEqual(msgs.map(({ q }) => (q.type === 'op:deliver' ? q.args[1] : '')), t.sent, `${name}: every message, in the order sent`);
        assert.ok(msgs.every(({ j }) => j > i), 'the withdrawal precedes every message sent to its promise');
        checked += 1;
      });
    }
    for (const t of gots) {
      if (t.valid) continue;
      const s = a.vat.settlement(t.ref);
      assert.equal(s.state, 'broken');
    }
    assert.deepEqual(net.violations(), []);
  }
  assert.ok(checked > 200);
});

test('PEER-RCV-2, PEER-CLOSE-2, PEER-TURN-1: a handoff turn checks closed, then the receiver key, then the exporter, whatever the state of S', () => {
  // bit 0: the peer is closed; bit 1: wrong receiver key; bit 2: the exporter is this peer; bit 3: S has ended.
  // The keep object's delivery turn is run before the handoff turn (turns in another order, PEER-TURN-1),
  // so that the application holds the promise when the handoff turn runs.
  for (let mask = 0; mask < 16; mask++) {
    const net = new Net(Unit);
    const a = net.mk('a');
    const got: Ref[] = [];
    a.register(bytes('keep'), a.vat.makeObject((args) => { const x = args[0]; if (x instanceof Ref) got.push(x); return true; }));
    const g = net.raw('g', rawKey(mask, 1), 'a');
    g.start();
    const KS = startKey(g);
    g.send(deliverOp(toE(0), [symbol('fetch'), bytes('keep')], 0, false));
    net.tn('a');
    const give = signEnvelope(g.kp.privateKey, {
      type: 'desc:handoff-give', receiverKey: (mask & 2) !== 0 ? g.kp.publicKey : KS,
      exporterLocation: (mask & 4) !== 0 ? loc('a') : loc('x'), session: new Uint8Array(32), gifterSide: publicId(g.kp.publicKey), giftId: bytes('id'),
    } satisfies DescHandoffGive);
    g.send(deliverOp(toA(0), [descToSyrup(give)], false, false));
    const q = net.turns.get('a')!;
    assert.equal(q.length, 2, 'the handoff turn and the delivery turn');
    q.pop()!();
    if (got.length !== 1) throw new Error('harness: the delivery turn was expected last');
    assert.equal(a.vat.settlement(got[0]!).state, 'pending', 'the promise is returned at once, pending');
    if ((mask & 8) !== 0) g.abort('gone');
    if ((mask & 1) !== 0) a.close('closing');
    net.tn('a');
    const want = (mask & 1) !== 0 ? 'closing' : (mask & 2) !== 0 ? 'not the receiver' : (mask & 4) !== 0 ? 'exporter is this peer' : undefined;
    const s = a.vat.settlement(got[0]!);
    if (want === undefined) {
      assert.equal(s.state, 'pending');
      assert.equal(net.dials.length, 1, 'a request for the exporter');
      assert.ok(samePeer(net.dials[0]!.peer, loc('x')));
    } else {
      assert.ok(s.state === 'broken' && errText(s.reason) === want, `mask ${mask}: ${JSON.stringify(s)}`);
      assert.equal(net.allDials.length, 0, 'no request made');
    }
  }
});

test('PEER-RCV-1: a descriptor other than an enveloped give is left to the application and queues no turn', () => {
  const net = new Net(Unit);
  const a = net.mk('a');
  const got: unknown[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { got.push(args[0]); return true; }));
  const g = net.raw('g', rawKey(1, 1), 'a');
  g.start();
  const KS = startKey(g);
  g.send(deliverOp(toE(0), [symbol('fetch'), bytes('keep')], 0, false));
  net.tn('a');
  const give = signEnvelope(g.kp.privateKey, {
    type: 'desc:handoff-give', receiverKey: KS, exporterLocation: loc('x'), session: new Uint8Array(32), gifterSide: publicId(g.kp.publicKey), giftId: bytes('id'),
  } satisfies DescHandoffGive);
  const k = keyPairFromSeed(new Uint8Array(32).fill(3));
  const receive = signEnvelope(k.privateKey, { type: 'desc:handoff-receive', receivingSession: new Uint8Array(32), receivingSide: new Uint8Array(32), handoffCount: 0, signedGive: give } satisfies DescHandoffReceive);
  for (const d of [give.signed, receive, receive.signed]) {
    const before = net.enqueued.get('a')!;
    g.send(deliverOp(toA(0), [descToSyrup(d)], false, false));
    const queued = net.enqueued.get('a')! - before;
    net.tn('a');
    const last = got[got.length - 1];
    assert.ok(typeof last === 'object' && last !== null && !(last instanceof Ref) && Reflect.get(last, 'type') === d.type, `kept as a typed ${d.type}`);
    assert.equal(queued, 1, 'only the delivery turn');
  }
  assert.equal(net.allDials.length, 0);
});

export type { Op };
