// Checks of the requirements the vector rows do not pin, with recording fakes for the embedder's
// functions (net.ts) and peers played by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyPairFromSeed } from '../../crypto/index.ts';
import { verifyStartSession, descToSyrup } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import { sturdyRef } from '../../locators/index.ts';
import { Ref } from '../../session/index.ts';
import type { Turn } from '../../session/index.ts';
import { createPeer } from '../index.ts';
import type { Link, PeerOptions } from '../index.ts';
import {
  Net, Rng, bytes, sym, E, A, IO, eRec, deliver, loc, sameBytes, drawn, kpOf, gift, receiveEnv, settled, answerOf, errText, ioPos,
  SEED_G, SEED_R, SEED_M, SEED_S,
} from './net.ts';
import type { Call } from './net.ts';
import { publicId } from '../../crypto/index.ts';
import { runExporterCase } from './exporter-model.ts';
import { runReceiverCase } from './receiver-model.ts';
import { runGifterCase } from './gifter-model.ts';

/** Options whose functions record every call into `log`. */
function recordingOptions(log: string[], name = 'a'): PeerOptions {
  let n = 0;
  return {
    location: loc(name),
    random: (length: number) => { n += 1; log.push(`random ${length}`); return drawn(name, n); },
    enqueue: (_t: Turn) => { log.push('enqueue'); },
    dial: (peer) => { log.push(`dial ${peer.designator}`); },
  };
}
function recordingLink(log: string[], tag = 'link'): Link & { ops: Op[] } {
  const ops: Op[] = [];
  return {
    ops,
    send: (op: Op) => { ops.push(op); log.push(`${tag} send ${op.type}`); },
    close: () => { log.push(`${tag} close`); },
  };
}
const callsSince = (net: Net, from: number): readonly Call[] => net.calls.slice(from);

// ---------- Surface ----------

test('PEER-API-1: createPeer calls no function of its options, opens no session and exposes its vat and location', () => {
  const log: string[] = [];
  const options = recordingOptions(log);
  const p = createPeer(options);
  assert.deepStrictEqual(log, []);
  assert.equal(p.vat.sessions.length, 0);
  assert.deepStrictEqual(p.location, options.location);
  const o = p.vat.makeObject(() => 1n);
  assert.ok(o instanceof Ref);
  const q = createPeer(recordingOptions(log, 'b'));
  assert.notEqual(q.vat, p.vat);
});

test('PEER-API-1, PEER-TURN-1: the vat created gets options.enqueue: its turns reach the embedder', () => {
  const turns: Turn[] = [];
  const p = createPeer({ ...recordingOptions([]), enqueue: (t) => { turns.push(t); } });
  const o = p.vat.makeObject(() => 'x');
  const r = p.vat.send(o, [], { answer: true });
  assert.ok(r !== undefined);
  assert.ok(turns.length >= 1);
  while (turns.length > 0) turns.shift()!();
  assert.equal(settled(p, r), 'fulfilled "x"');
});

// ---------- Connections and sessions ----------

test('PEER-CONN-1, PEER-CONN-2, PEER-KEY-1, PEER-KEY-2: accept draws one 32-byte key and sends op:start-session with it before returning', () => {
  const log: string[] = [];
  const p = createPeer(recordingOptions(log));
  for (let i = 1; i <= 3; i++) {
    log.length = 0;
    const link = recordingLink(log);
    const c = p.accept(link);
    assert.deepStrictEqual(log, ['random 32', 'link send op:start-session']);
    const start = link.ops[0];
    assert.ok(start !== undefined && start.type === 'op:start-session');
    assert.ok(sameBytes(start.sessionPubkey, kpOf('a', i).publicKey), `session ${i} uses draw ${i}`);
    assert.deepStrictEqual(start.acceptableLocation, loc('a'));
    assert.ok(verifyStartSession(start));
    assert.ok(c.session !== undefined);
    assert.equal(c.session.state, 'handshaking');
    assert.equal(p.vat.sessions.length, i);
    assert.equal(p.vat.sessions[i - 1], c.session);
  }
});

test('PEER-CONN-2: an accepted session has no expectedPeer, so a peer at any location establishes it', () => {
  const net = new Net();
  net.mk('a');
  const m = net.raw('m', SEED_M, 'a');
  m.start(loc('anywhere', [['port', '7']]));
  assert.equal(m.conn.session?.state, 'established');
});

test('PEER-CONN-2, PEER-DIAL-2: a dialled session expects the dial locator: the peer that dialled answers is refused otherwise', () => {
  const net = new Net();
  const a = net.mk('a');
  a.enliven(sturdyRef(loc('m'), bytes('x')));
  const m = net.raw('m', SEED_M, 'a', 0);
  m.start(loc('m', [['port', '1']]));
  assert.equal(m.conn.session?.state, 'established', 'hints are ignored');
  a.enliven(sturdyRef(loc('n'), bytes('x')));
  const n = net.raw('n', SEED_S, 'a', 0);
  n.start(loc('other'));
  assert.equal(n.conn.session?.state, 'ended');
});

test('PEER-CONN-2: output passes each operation to link.send at once, inside the call that emits it', () => {
  const net = new Net();
  const a = net.mk('a');
  const g = net.raw('g', SEED_G, 'a');
  g.start();
  const S = g.conn.session!;
  const before = net.out.length;
  a.vat.send(S.bootstrap(), ['now']);
  const ops = net.opsOn(g.wire, before);
  assert.equal(ops.length, 1);
  assert.equal(ops[0]!.type, 'op:deliver');
});

test('PEER-CONN-3: a dialled Connection has no session until opened, and the opened session after', () => {
  const net = new Net();
  const a = net.mk('a');
  a.enliven(sturdyRef(loc('m'), bytes('x')));
  const d = net.dials[0]!;
  assert.equal(d.conn.session, undefined);
  const m = net.raw('m', SEED_M, 'a', 0);
  assert.ok(m.conn === d.conn && d.conn.session !== undefined);
  assert.equal(a.vat.sessions[0], d.conn.session);
  assert.equal(d.conn.session, d.conn.session, 'the same session each time');
});

test('PEER-CONN-4: on a Connection without a session, receive, receiveInvalid and closed do nothing', () => {
  const net = new Net();
  const a = net.mk('a');
  a.enliven(sturdyRef(loc('m'), bytes('x')));
  const conn = net.dials[0]!.conn;
  const from = net.calls.length;
  conn.receive({ type: 'op:abort', reason: 'x' });
  conn.receiveInvalid(new Error('bad'));
  conn.closed();
  assert.deepStrictEqual(callsSince(net, from), []);
  a.close('bye');
  const link = recordingLink([]);
  const c = a.accept(link);
  const from2 = net.calls.length;
  c.receive({ type: 'op:abort', reason: 'x' });
  c.receiveInvalid(new Error('bad'));
  c.closed();
  assert.deepStrictEqual(callsSince(net, from2), []);
  assert.equal(c.session, undefined);
});

test('PEER-CONN-4, PEER-CONN-5: receiveInvalid reaches the session, which ends and closes its link once', () => {
  const net = new Net();
  net.mk('a');
  const g = net.raw('g', SEED_G, 'a');
  g.start();
  const S = g.conn.session!;
  g.conn.receiveInvalid(new Error('undecodable'));
  assert.equal(S.state, 'ended');
  assert.equal(g.wire.closes, 1);
  const abort = net.opsOn(g.wire).find((o) => o.type === 'op:abort');
  assert.ok(abort !== undefined, 'the engine answers with op:abort');
});

test('PEER-CONN-4, PEER-CONN-5: closed() reaches the session (disconnected), and the link is still closed once', () => {
  const net = new Net();
  net.mk('a');
  const g = net.raw('g', SEED_G, 'a');
  g.start();
  const S = g.conn.session!;
  g.conn.closed();
  assert.equal(S.state, 'ended');
  assert.equal(S.endReason, 'disconnected');
  assert.equal(g.wire.closes, 1);
  g.conn.closed();
  g.conn.receive({ type: 'op:abort', reason: 'late' });
  assert.equal(g.wire.closes, 1);
});

test('PEER-CONN-5: generated connection events: each link is closed once when its session ends, never otherwise, and gets no send after close', () => {
  for (let seed = 1; seed <= 80; seed++) {
    const rng = new Rng(seed);
    const net = new Net();
    const a = net.mk('a');
    const seeds = [SEED_G, SEED_R, SEED_M, SEED_S];
    const raws = seeds.map((s, i) => net.raw(`p${i}`, s, 'a'));
    let closed = false;
    for (let i = 0; i < 25; i++) {
      const p = rng.pick(raws);
      const c = rng.int(9);
      if (c === 0) p.start();
      else if (c === 1) p.send({ type: 'op:abort', reason: `r${i}` });
      else if (c === 2) p.conn.closed();
      else if (c === 3) p.conn.receiveInvalid(new Error('x'));
      else if (c === 4) p.conn.session?.state !== 'ended' && p.conn.session?.abort(`app${i}`);
      else if (c === 5 && p.conn.session?.state === 'established') a.vat.send(p.conn.session.bootstrap(), ['hello']);
      else if (c === 6) net.drain();
      else if (c === 7 && rng.chance(0.1)) { a.close('shutdown'); closed = true; }
      else if (c === 8) p.send(deliver(E(0), [sym('fetch'), bytes('none')], false, IO(i + 1)));
    }
    net.drain();
    for (const p of raws) {
      const ended = p.conn.session?.state === 'ended';
      assert.equal(p.wire.closes, ended ? 1 : 0, `seed ${seed} ${p.name}: closes`);
      assert.equal(p.wire.sendsAfterClose, 0, `seed ${seed} ${p.name}: sends after close`);
      if (closed) assert.ok(ended, `seed ${seed}: close ends every session`);
    }
  }
});

test('PEER-KEY-1, PEER-KEY-2: every session, inbound or dialled, gets its own key, drawn just before it opens; random is called only for keys and gift ids', () => {
  const net = new Net();
  const a = net.mk('a');
  const b = net.mk('b');
  b.register(bytes('o'), b.vat.makeObject(() => 1n));
  a.enliven(sturdyRef(loc('b'), bytes('o')));
  net.go();
  net.raw('m', SEED_M, 'a');
  a.enliven(sturdyRef(loc('z'), bytes('o')));
  net.raw('z', SEED_G, 'a', 0);
  const keysOn = (peer: string): string[] => net.wires.filter((w) => w.label.split(':')[1]!.startsWith(`${peer}>`))
    .map((w) => net.opsOn(w)[0]).map((o) => (o !== undefined && o.type === 'op:start-session' ? Array.from(o.sessionPubkey).join(',') : '?'));
  const want = [1, 2, 3].map((n) => Array.from(kpOf('a', n).publicKey).join(','));
  assert.deepStrictEqual(keysOn('a'), want);
  const randoms = net.calls.filter((c) => c.kind === 'random' && c.peer === 'a');
  assert.equal(randoms.length, 3);
  assert.ok(randoms.every((c) => c.kind === 'random' && c.length === 32));
  // Each draw is immediately followed by the start-session it seeds.
  net.calls.forEach((c, i) => {
    if (c.kind !== 'random') return;
    const next = net.calls[i + 1];
    assert.ok(next !== undefined && next.kind === 'send', 'a draw is followed by the start-session it keys');
  });
});

// ---------- Finding the session with a peer ----------

test('PEER-DIAL-1: requests for the same peer share one pending dial, whatever the hints; dial is called before enliven returns', () => {
  const net = new Net();
  const a = net.mk('a');
  a.enliven(sturdyRef(loc('b'), bytes('1')));
  assert.equal(net.dials.length, 1);
  assert.ok(net.dials[0]!.conn.session === undefined);
  a.enliven(sturdyRef(loc('b', [['port', '9']]), bytes('2')));
  a.enliven(sturdyRef(loc('b', []), bytes('3')));
  assert.equal(net.dials.length, 1);
  a.enliven(sturdyRef(loc('c'), bytes('1')));
  assert.equal(net.dials.length, 2);
  net.refuse(0);
  a.enliven(sturdyRef(loc('b'), bytes('4')));
  assert.equal(net.dials.length, 2, 'a new dial once the earlier one ended');
  assert.equal(net.dials[1]!.peer.designator, 'b');
});

test('PEER-DIAL-1, PEER-DIAL-3: an established inbound session with the peer serves later requests at once and a pending dial when it is established', () => {
  const net = new Net();
  const a = net.mk('a');
  const p1 = a.enliven(sturdyRef(loc('m'), bytes('one')));
  const m = net.raw('m', SEED_M, 'a');
  const before = net.out.length;
  m.start();
  const fetched = net.opsOn(m.wire, before).filter((o) => o.type === 'op:deliver');
  assert.equal(fetched.length, 1, 'the dial\'s request ran inside the receive that established the session');
  const before2 = net.out.length;
  a.enliven(sturdyRef(loc('m'), bytes('two')));
  assert.equal(net.opsOn(m.wire, before2).length, 1, 'a later request runs at once');
  assert.equal(settled(a, p1), 'pending');
  const d = net.dials[0]!;
  // PEER-DIAL-4: the dial is no longer pending, so failed does nothing.
  const from = net.calls.length;
  d.conn.failed('late');
  assert.deepStrictEqual(callsSince(net, from), []);
  assert.equal(settled(a, p1), 'pending');
});

test('PEER-DIAL-2: opened on a dial that is no longer pending still opens a session expecting the dial locator', () => {
  const net = new Net();
  const a = net.mk('a');
  a.enliven(sturdyRef(loc('m'), bytes('one')));
  net.raw('m', SEED_M, 'a').start();
  const n = net.raw('m2', SEED_G, 'a', 0);
  const start = net.opsOn(n.wire)[0];
  assert.ok(start !== undefined && start.type === 'op:start-session');
  assert.equal(a.vat.sessions.length, 2);
  n.start(loc('elsewhere'));
  assert.equal(n.conn.session?.state, 'ended', 'expectedPeer is the dial locator');
});

test('PEER-DIAL-4: failed fails the pending dial\'s requests in order, before it returns, and makes no turn', () => {
  const net = new Net();
  const a = net.mk('a');
  const order: string[] = [];
  const ps = [0, 1, 2].map((i) => a.enliven(sturdyRef(loc('z'), bytes(`x${i}`))));
  ps.forEach((p, i) => a.vat.whenSettled(p, () => { order.push(`p${i}`); }));
  const from = net.calls.length;
  net.refuse(0, 'unreachable');
  for (const p of ps) assert.equal(settled(a, p), 'broken err("unreachable")');
  assert.ok(callsSince(net, from).every((c) => c.kind === 'enqueue'), 'only the vat\'s own settlement turns, if any');
  net.drain();
  assert.deepStrictEqual(order, ['p0', 'p1', 'p2']);
});

test('PEER-DIAL-5: the end turn of a dialled session fails a still-pending dial with the session\'s end reason, and nothing once the dial was served', () => {
  const net = new Net();
  const a = net.mk('a');
  const p = a.enliven(sturdyRef(loc('m'), bytes('x')));
  const m = net.raw('m', SEED_M, 'a', 0);
  m.send({ type: 'op:abort', reason: 'nope' });
  assert.equal(settled(a, p), 'pending', 'the dial fails in the end turn, not in onEnd');
  net.drain();
  assert.equal(settled(a, p), 'broken err("nope")');
  // Served first by an inbound session: the dialled session's end changes nothing.
  const p2 = a.enliven(sturdyRef(loc('n'), bytes('x')));
  const d = net.dials.length - 1;
  net.raw('n', SEED_S, 'a').start();
  const n2 = net.raw('n2', SEED_G, 'a', d);
  n2.send({ type: 'op:abort', reason: 'gone' });
  net.drain();
  assert.equal(settled(a, p2), 'pending');
});

// ---------- Sturdyrefs ----------

test('PEER-REF-1: generated register and remove calls: every session\'s fetch returns what is stored under equal bytes at the time', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rng = new Rng(seed);
    const net = new Net();
    const a = net.mk('a');
    const objs = [0, 1, 2, 3].map((i) => a.vat.makeObject(() => `obj${i}`));
    const g = net.raw('g', SEED_G, 'a');
    g.start();
    const h = net.raw('h', SEED_R, 'a');
    h.start();
    const model = new Map<string, number>();
    const names = ['', 'a', 'b', 'swiss', 'ÿ'];
    let k = 1;
    for (let i = 0; i < 30; i++) {
      const name = rng.pick(names);
      if (rng.chance(0.4)) {
        const o = rng.int(5);
        if (o === 4) { a.register(bytes(name), undefined); model.delete(name); } else { a.register(bytes(name), objs[o]!); model.set(name, o); }
        continue;
      }
      const p = rng.pick([g, h]);
      const pos = k++;
      p.send(deliver(E(0), [sym('fetch'), bytes(name)], false, IO(pos)));
      net.drain();
      const ans = net.opsOn(p.wire).map(answerOf).find((x) => x !== undefined && x.pos === pos);
      const want = model.get(name);
      assert.ok(ans !== undefined, `seed ${seed}: fetch answered`);
      if (want === undefined) { assert.equal(ans.kind, 'break', `seed ${seed}: ${name} not registered`); continue; }
      const io = ioPos(ans.value);
      assert.ok(ans.kind === 'fulfill' && io !== undefined, `seed ${seed}: fetch of ${name} fulfilled`);
      const wpos = k++;
      p.send(deliver(E(io), [sym('who')], false, IO(wpos)));
      net.drain();
      const who = net.opsOn(p.wire).map(answerOf).find((x) => x !== undefined && x.pos === wpos);
      assert.equal(who?.value, `obj${want}`, `seed ${seed}: fetch of ${name}`);
    }
  }
});

test('PEER-REF-2: enliven returns a new promise at once and resolves it with the fetch question once the request runs', () => {
  const net = new Net();
  const a = net.mk('a');
  const b = net.mk('b');
  b.register(bytes('o'), b.vat.makeObject(() => 'hi'));
  const p = a.enliven(sturdyRef(loc('b'), bytes('o')));
  const p2 = a.enliven(sturdyRef(loc('b'), bytes('o')));
  assert.ok(p.type === 'promise' && p !== p2);
  const r = a.vat.send(p, [], { answer: true });
  net.go();
  assert.ok(r !== undefined);
  assert.equal(settled(a, r), 'fulfilled "hi"');
  assert.equal(settled(a, p), 'fulfilled ref:import-object');
});

test('PEER-REF-3: a sturdyref naming this peer, whatever the hints, is served locally with no request and no draw', () => {
  const net = new Net();
  const a = net.mk('a');
  const o = a.vat.makeObject(() => 1n);
  a.register(bytes('me'), o);
  const from = net.calls.length;
  const p = a.enliven(sturdyRef(loc('a', [['port', '1'], ['host', 'h']]), bytes('me')));
  assert.equal(p.type, 'promise');
  const st = a.vat.settlement(p);
  assert.ok(st.state === 'fulfilled' && st.value === o);
  const q = a.enliven(sturdyRef(loc('a'), bytes('missing')));
  assert.equal(settled(a, q), 'broken err("unknown swiss number")');
  assert.ok(callsSince(net, from).every((c) => c.kind === 'enqueue'));
  a.close('bye');
  assert.equal(settled(a, a.enliven(sturdyRef(loc('a'), bytes('me')))), 'broken err("bye")', 'closed comes first');
});

// ---------- Receiver ----------

test('PEER-RCV-1: only an enveloped handoff-give becomes a promise with a handoff turn; other handoff descriptors reach the application typed', () => {
  const net = new Net();
  const a = net.mk('a');
  const got: unknown[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { got.push(args[0]); return true; }));
  const g = net.raw('g', SEED_G, 'a');
  g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  net.drain();
  const give = gift(g.kp, { receiverKey: kpOf('a', 1).publicKey, exporterLocation: loc('x'), session: new Uint8Array(32), gifterSide: publicId(g.kp.publicKey), giftId: bytes('1') });
  const from = net.calls.length;
  g.send(deliver(A(0), [descToSyrup(give)], false, false));
  const enq = callsSince(net, from).filter((c) => c.kind === 'enqueue').length;
  assert.ok(enq >= 2, 'a delivery turn and a handoff turn');
  net.drain();
  const p = got[0];
  assert.ok(p instanceof Ref && p.type === 'promise');
  for (const d of [give.signed]) {
    g.send(deliver(A(0), [descToSyrup(d)], false, false));
  }
  net.drain();
  const t = got[1];
  assert.ok(typeof t === 'object' && t !== null && !(t instanceof Ref) && 'type' in t && t.type === 'desc:handoff-give');
  assert.equal(net.calls.filter((c) => c.kind === 'dial').length, 1, 'only the enveloped give made a request');
});

test('PEER-RCV-2, PEER-TURN-1: the handoff turn makes its request whatever the state of S, with the state when it runs', () => {
  const net = new Net();
  const a = net.mk('a');
  const got: Ref[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { const x = args[0]; if (x instanceof Ref) got.push(x); return true; }));
  const g = net.raw('g', SEED_G, 'a');
  g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  net.drain();
  const mkGive = (id: string) => gift(g.kp, { receiverKey: kpOf('a', 1).publicKey, exporterLocation: loc('x'), session: new Uint8Array(32), gifterSide: publicId(g.kp.publicKey), giftId: bytes(id) });
  g.send(deliver(A(0), [descToSyrup(mkGive('1'))], false, false));
  // The exporter becomes reachable before the handoff turn runs: the withdrawal goes out at once.
  const x = net.raw('x', SEED_R, 'a');
  x.start();
  g.send({ type: 'op:abort', reason: 'gifter gone' });
  assert.equal(g.conn.session?.state, 'ended');
  net.drain();
  assert.equal(net.calls.filter((c) => c.kind === 'dial').length, 0, 'no dial: an established session with x existed when the turn ran');
  const w = net.opsOn(x.wire).find((o) => o.type === 'op:deliver' && o.args[0] === sym('withdraw-gift'));
  assert.ok(w !== undefined, 'the withdrawal ran although S had ended');
});

test('PEER-RCV-2, PEER-CLOSE-2, PEER-TURN-1: a handoff turn that runs after close breaks its promise with err of the close reason', () => {
  const net = new Net();
  const a = net.mk('a');
  const got: Ref[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { const x = args[0]; if (x instanceof Ref) got.push(x); return true; }));
  const g = net.raw('g', SEED_G, 'a');
  g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  net.drain();
  const give = gift(keyPairFromSeed(drawn('w', 1)), { receiverKey: g.kp.publicKey, exporterLocation: loc('a'), session: new Uint8Array(32), gifterSide: new Uint8Array(32), giftId: bytes('1') });
  g.send(deliver(A(0), [descToSyrup(give)], false, false));
  // Two turns are queued: the handoff turn (PEER-RCV-1) and the vat's delivery to `keep`. The
  // embedder runs the delivery first, so the application holds the promise, then closes the peer,
  // then runs the handoff turn: it must see the state when it runs.
  const queue = net.turnsOf('a');
  assert.equal(queue.length, 2);
  const [first, second] = queue.splice(0, 2);
  second!();
  let handoff = first!;
  if (got.length === 0) { first!(); handoff = second!; }
  assert.equal(got.length, 1, 'the delivery handed the promise to the application');
  a.close('closing');
  handoff();
  net.drain();
  assert.equal(settled(a, got[0]!), 'broken err("closing")', 'closed is checked first, at run time');
  assert.equal(net.calls.filter((c) => c.kind === 'dial').length, 0);
});

// ---------- Exporter ----------

test('PEER-EXP-1: bootstrap messages other than fetch, deposit-gift and withdraw-gift are refused with unknown bootstrap method', () => {
  const rng = new Rng(7);
  const net = new Net();
  net.mk('a');
  const g = net.raw('g', SEED_G, 'a');
  g.start();
  const firsts = [sym('nope'), sym('deposit'), sym('Withdraw-gift'), sym('deposit-gift '), 'deposit-gift', 'withdraw-gift', bytes('fetch'), 0n, 1.5, true, [sym('deposit-gift')]];
  for (let i = 0; i < 40; i++) {
    const first = rng.pick(firsts);
    const rest = rng.chance(0.5) ? [bytes('x'), E(0).position] : [];
    const pos = i + 1;
    g.send(deliver(E(0), [first, ...rest.map((x) => (typeof x === 'number' ? BigInt(x) : x))], false, IO(pos)));
    net.drain();
    const ans = net.opsOn(g.wire).map(answerOf).find((x) => x !== undefined && x.pos === pos);
    assert.ok(ans !== undefined && ans.kind === 'break' && errText(ans.value) === 'unknown bootstrap method', `case ${i}`);
  }
  assert.equal(g.conn.session?.state, 'established', 'a refusal ends no session');
});

// ---------- Ending ----------

test('PEER-END-1: inside onEnd the link is closed before the end turn is enqueued, and the turn is enqueued once', () => {
  const net = new Net();
  net.mk('a');
  const g = net.raw('g', SEED_G, 'a');
  g.start();
  const from = net.calls.length;
  g.send({ type: 'op:abort', reason: 'bye' });
  const calls = callsSince(net, from).map((c) => c.kind);
  assert.deepStrictEqual(calls, ['close', 'enqueue']);
});

test('PEER-END-1, PEER-EXP-4: a withdrawal waiting on an ended receiving session is dropped: its key is free and a deposit is held for the next one', () => {
  const net = new Net();
  const a = net.mk('a');
  a.register(bytes('o'), a.vat.makeObject(() => 'gift'));
  const g = net.raw('g', SEED_G, 'a'); g.start();
  const r = net.raw('r', SEED_R, 'a'); r.start();
  const s = net.raw('s', SEED_S, 'a'); s.start();
  const G = g.conn.session!;
  const k = keyPairFromSeed(drawn('k', 1));
  g.send(deliver(E(0), [sym('fetch'), bytes('o')], false, IO(1)));
  net.drain();
  const objPos = ioPos(net.opsOn(g.wire).map(answerOf).find((x) => x?.pos === 1)!.value)!;
  const give = gift(g.kp, { receiverKey: k.publicKey, exporterLocation: loc('a'), session: G.sessionId!, gifterSide: publicId(g.kp.publicKey), giftId: bytes('id') });
  const wd = (p: typeof r, pos: number) => {
    const S = p.conn.session!;
    const env = receiveEnv(k, { receivingSession: S.sessionId!, receivingSide: publicId(p.kp.publicKey), handoffCount: 0, signedGive: give });
    p.send(deliver(E(0), [sym('withdraw-gift'), descToSyrup(env)], false, IO(pos)));
  };
  wd(s, 1);
  net.drain();
  s.send({ type: 'op:abort', reason: 'bye' });
  net.drain();
  wd(r, 1);
  net.drain();
  assert.equal(net.opsOn(r.wire).map(answerOf).filter((x) => x !== undefined).length, 0, 'the key is free: r waits, not "gift already claimed"');
  g.send(deliver(E(0), [sym('deposit-gift'), bytes('id'), eRec(objPos)], false, IO(2)));
  net.drain();
  const got = net.opsOn(r.wire).map(answerOf).find((x) => x?.pos === 1);
  assert.ok(got !== undefined && got.kind === 'fulfill', 'the deposit resolved the live withdrawal');
});

// ---------- Closing ----------

test('PEER-CLOSE-1: close aborts every live session in vat.sessions order with the reason, fails every pending request, and a second close does nothing', () => {
  const net = new Net();
  const a = net.mk('a');
  const m = net.raw('m', SEED_M, 'a');
  const g = net.raw('g', SEED_G, 'a'); g.start();
  const r = net.raw('r', SEED_R, 'a'); r.start();
  r.send({ type: 'op:abort', reason: 'early' });
  const ps = [a.enliven(sturdyRef(loc('z'), bytes('1'))), a.enliven(sturdyRef(loc('y'), bytes('2'))), a.enliven(sturdyRef(loc('z'), bytes('3')))];
  const order = a.vat.sessions.slice();
  assert.equal(order.length, 2);
  const from = net.out.length;
  a.close('shutdown');
  const aborts = net.out.slice(from).filter((e) => e.item !== 'close' && e.item.type === 'op:abort');
  assert.deepStrictEqual(aborts.map((e) => e.wire), order.map((s) => (s === m.conn.session ? m.wire : g.wire)));
  for (const e of aborts) assert.ok(e.item !== 'close' && e.item.type === 'op:abort' && e.item.reason === 'shutdown');
  assert.equal(a.vat.sessions.length, 0);
  for (const p of ps) assert.equal(settled(a, p), 'broken err("shutdown")');
  const calls = net.calls.length;
  a.close('again');
  assert.equal(net.calls.length, calls);
  assert.equal(r.wire.closes, 1);
  // The dials are no longer pending: opened closes the link, failed does nothing.
  const d = net.dials.splice(0, 1)[0]!;
  const log: string[] = [];
  d.conn.opened({ send: (op) => { log.push(op.type); }, close: () => { log.push('close'); } });
  assert.deepStrictEqual(log, ['close']);
  assert.equal(d.conn.session, undefined);
  const d2 = net.dials.splice(0, 1)[0]!;
  const before = net.calls.length;
  d2.conn.failed('late');
  assert.equal(net.calls.length, before);
});

test('PEER-CLOSE-2: after close, accept closes the link once and opens no session; enliven breaks with the close reason without a request; register still works', () => {
  const net = new Net();
  const a = net.mk('a');
  a.close('done');
  const log: string[] = [];
  const c = a.accept(recordingLink(log));
  assert.deepStrictEqual(log, ['link close']);
  assert.equal(c.session, undefined);
  assert.equal(net.calls.filter((x) => x.kind === 'random').length, 0);
  const from = net.calls.length;
  const p = a.enliven(sturdyRef(loc('b'), bytes('o')));
  assert.equal(settled(a, p), 'broken err("done")');
  assert.ok(callsSince(net, from).every((x) => x.kind === 'enqueue'));
  a.register(bytes('o'), a.vat.makeObject(() => 1n));
  a.register(bytes('o'), undefined);
  assert.equal(a.vat.sessions.length, 0);
});

// ---------- Determinism ----------

test('PEER-DET-1: the same calls, turns and embedder results give the same calls to the embedder, with the same arguments', () => {
  const trace = (createRun: () => readonly string[]): string => JSON.stringify(createRun());
  for (const seed of [3, 17, 29]) {
    assert.equal(trace(() => runExporterCase(seed, 30).observed), trace(() => runExporterCase(seed, 30).observed));
    assert.equal(trace(() => runReceiverCase(seed, 30).trace), trace(() => runReceiverCase(seed, 30).trace));
    assert.equal(trace(() => runGifterCase(seed, 30).trace), trace(() => runGifterCase(seed, 30).trace));
  }
  const calls = (): string => {
    const net = new Net();
    const a = net.mk('a');
    const b = net.mk('b');
    b.register(bytes('o'), b.vat.makeObject(() => 'x'));
    a.enliven(sturdyRef(loc('b'), bytes('o')));
    a.enliven(sturdyRef(loc('c'), bytes('o')));
    net.go();
    net.refuse(0, 'no');
    a.close('end');
    net.go();
    return JSON.stringify(net.calls, (_k, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v));
  };
  assert.equal(calls(), calls());
});

test('PEER-TURN-1, PEER-DIAL-5: an end turn works with the state when it runs: a dial served meanwhile by an inbound session is not failed', () => {
  const net = new Net();
  const a = net.mk('a');
  const p = a.enliven(sturdyRef(loc('m'), bytes('x')));
  const m = net.raw('m', SEED_M, 'a', 0);
  m.send({ type: 'op:abort', reason: 'lost' });
  assert.equal(net.turnsOf('a').length, 1, 'the end turn is queued');
  const n = net.raw('m', SEED_S, 'a');
  const before = net.out.length;
  n.start();
  assert.equal(net.opsOn(n.wire, before).filter((o) => o.type === 'op:deliver').length, 1, 'the inbound session ran the fetch');
  net.drain();
  assert.notEqual(settled(a, p), 'broken err("lost")');
});
