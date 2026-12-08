// The peer's surface: createPeer, connections and sessions, key pairs and randomness, sturdyrefs,
// closing, turns, determinism, and the options that reach the vat and every session.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import type { Connection, Link } from '../index.ts';
import { createVat, Ref, SessionError } from '../../session/index.ts';
import type { Turn, Value, Session } from '../../session/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import type { Op } from '../../messages/index.ts';
import { encodeOp, buildStartSession } from '../../messages/index.ts';
import { peerLocator, sturdyRef, samePeer } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { symbol, record } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import {
  Net, RecordingRandom, drawn, loc, bytes, toHex, rawKey, deliverOp, toE, toA, errText, answersIn,
} from './net.ts';
import type { RawPeer } from './net.ts';
import { DialWorld } from './dial.ts';
import { randomExporterRun } from './exporter.ts';
import { Rng } from './prng.ts';

interface Rec { calls: string[]; link: Link; sent: Op[]; closes: number }
const recLink = (log: string[], name: string): Rec => {
  const r: Rec = {
    calls: log, sent: [], closes: 0,
    link: { send: (op) => { r.sent.push(op); log.push(`send ${name} ${op.type}`); }, close: () => { r.closes += 1; log.push(`close ${name}`); } },
  };
  return r;
};

function recordingPeer(o: { flush?: boolean; maxValueDepth?: number } = {}): {
  peer: Unit.Peer; log: string[]; turns: Turn[]; dials: { peer: PeerLocator; conn: Connection }[]; rr: RecordingRandom; location: PeerLocator;
} {
  const log: string[] = [];
  const turns: Turn[] = [];
  const dials: { peer: PeerLocator; conn: Connection }[] = [];
  const rr = new RecordingRandom((n) => drawn('a', n));
  const location = peerLocator('tcp-testing-only', 'a', [['port', '7']]);
  const peer = Unit.createPeer({
    location,
    random: (n) => { log.push('random'); return rr.fn(n); },
    enqueue: (t) => { log.push('enqueue'); turns.push(t); },
    dial: (p, c) => { log.push(`dial ${p.designator}`); dials.push({ peer: p, conn: c }); },
    ...(o.flush === undefined ? {} : { flush: o.flush }),
    ...(o.maxValueDepth === undefined ? {} : { maxValueDepth: o.maxValueDepth }),
  });
  return { peer, log, turns, dials, rr, location };
}
const runAll = (turns: Turn[]): void => { while (turns.length > 0) turns.shift()!(); };
const deep = (n: number): SyrupValue => { let v: SyrupValue = 'x'; for (let i = 0; i < n; i++) v = [v]; return v; };

// ---------- Surface ----------

test('PEER-API-1: createPeer creates the vat, calls no function of its options and opens no session', () => {
  const { peer, log, turns, location } = recordingPeer();
  assert.deepEqual(log, []);
  assert.equal(peer.vat.sessions.length, 0);
  assert.deepEqual(peer.location, location);
  // The vat's turns go to options.enqueue.
  const seen: Value[] = [];
  const o = peer.vat.makeObject((args) => { seen.push(args[0]!); return true; });
  peer.vat.send(o, ['hello']);
  assert.ok(turns.length > 0);
  runAll(turns);
  assert.deepEqual(seen, ['hello']);
});

test('PEER-API-1: maxValueDepth reaches the vat; without it the default applies', () => {
  const limited = recordingPeer({ maxValueDepth: 3 }).peer;
  const o = limited.vat.makeObject(() => true);
  assert.throws(() => limited.vat.send(o, [deep(8)]), (e: unknown) => e instanceof SessionError && e.code === 'TOO_DEEP');
  limited.vat.send(o, [deep(1)]);
  const free = recordingPeer().peer;
  free.vat.send(free.vat.makeObject(() => true), [deep(8)]);
});

/** Peer a with one accepted session (from raw r) and one dialled session (to raw m), both established. */
function twoSessions(o: { flush?: boolean; maxValueDepth?: number }): { net: Net; r: RawPeer; m: RawPeer } {
  const net = new Net(Unit);
  const a = net.mk('a', o);
  a.register(bytes('echo'), a.vat.makeObject((args) => args[0]!));
  const r = net.raw('r', rawKey(1, 1), 'a');
  r.start();
  a.enliven(sturdyRef(loc('m'), bytes('x')));
  const m = net.raw('m', rawKey(1, 2), 'a', 0);
  m.start();
  net.tn('a');
  assert.equal(r.conn.session?.state, 'established');
  assert.equal(m.conn.session?.state, 'established');
  return { net, r, m };
}

test('PEER-API-1, PEER-CONN-2: maxValueDepth reaches every session, accepted and dialled', () => {
  for (const limit of [3, undefined]) {
    const { net, r, m } = twoSessions(limit === undefined ? {} : { maxValueDepth: limit });
    const a = net.peer('a');
    for (const x of [r, m]) {
      const s = x.conn.session!;
      if (limit === undefined) a.vat.send(s.bootstrap(), [deep(8)]);
      else assert.throws(() => a.vat.send(s.bootstrap(), [deep(8)]), (e: unknown) => e instanceof SessionError && e.code === 'TOO_DEEP');
      // Received arguments deeper than the vat's limit end the session (decision session-value-depth).
      x.send(deliverOp(toE(0), [symbol('nope'), deep(8)], false, false));
      net.tn('a');
      assert.equal(s.state, limit === undefined ? 'established' : 'ended', `${x.name} limit ${limit}`);
    }
  }
});

test('PEER-CONN-6: flush: true reaches every session, accepted and dialled; otherwise no session sends op:flush', () => {
  for (const flush of [true, false, undefined]) {
    const { net, r, m } = twoSessions(flush === undefined ? {} : { flush });
    for (const x of [r, m]) {
      // F2's pattern: the peer's echo returns a presence of x's own object, so x's resolver would be told of
      // its own object: with flushing on, by op:flush.
      const at = x.wire.sent.length;
      x.send(deliverOp(toE(0), [symbol('fetch'), bytes('echo')], 10, false));
      x.send(deliverOp(toA(10), [record(symbol('desc:import-object'), [5n])], 11, 6));
      net.tn('a');
      const sent = x.wire.sent.slice(at);
      assert.equal(sent.some((op) => op.type === 'op:flush'), flush === true, `${x.name} flush ${flush}`);
    }
  }
});

test('PEER-CONN-6: an op:flush received is answered by a peer created without flush', () => {
  const net = new Net(Unit);
  const a = net.mk('a'); const b = net.mk('b', { flush: true });
  const log: Value[] = [];
  const ao = a.vat.makeObject((args) => { log.push(args[0]!); return true; });
  b.register(bytes('bob'), b.vat.makeObject((args) => args[0]!));
  const pb = a.enliven(sturdyRef(loc('b'), bytes('bob')));
  net.go();
  const bob = a.vat.settlement(pb);
  assert.ok(bob.state === 'fulfilled' && bob.value instanceof Ref);
  const q = a.vat.send(bob.value, [ao], { answer: true })!;
  a.vat.send(q, ['z']);
  net.go();
  a.vat.send(q, ['w']);
  net.go();
  assert.ok(net.out.some((e) => e.item !== 'close' && e.item.type === 'op:flush' && e.label.includes('b>a')), 'b flushes');
  assert.deepEqual(log, ['z', 'w']);
  assert.ok(net.sessions().every((s) => s.state === 'established'));
});

// ---------- Connections ----------

test('PEER-CONN-1, PEER-CONN-2, PEER-CONN-3: an accepted link: a session at once, with no expectedPeer, that speaks only after the other peer', () => {
  const { peer, log, rr } = recordingPeer();
  const L = recLink(log, 'L');
  const c = peer.accept(L.link);
  const state = (): string | undefined => c.session?.state;
  assert.equal(state(), 'handshaking');
  assert.equal(peer.vat.sessions[0], c.session);
  assert.equal(L.sent.length, 0, 'nothing sent before the other peer\'s start');
  assert.deepEqual(rr.lengths, [32]);
  const kp = rawKey(2, 2);
  c.receive(buildStartSession(kp.privateKey, loc('anyone')));
  assert.equal(state(), 'established', 'no expectedPeer: any location is accepted');
  assert.equal(L.sent[0]?.type, 'op:start-session');
  const start = L.sent[0];
  assert.ok(start?.type === 'op:start-session');
  assert.equal(toHex(start.sessionPubkey), toHex(keyPairFromSeed(rr.draws[0]!).publicKey), 'keyPair: the key drawn');
  assert.deepEqual(start.acceptableLocation, peer.location, 'location: options.location');
});

test('PEER-CONN-2, PEER-CONN-3, PEER-DIAL-2: a dialled connection: no session before opened; its start is sent before opened returns', () => {
  const { peer, log, dials, rr } = recordingPeer();
  peer.enliven(sturdyRef(loc('m'), bytes('x')));
  const c = dials[0]!.conn;
  const session = (): Session | undefined => c.session;
  assert.equal(session(), undefined);
  assert.deepEqual(rr.lengths, []);
  const L = recLink(log, 'L');
  c.opened(L.link);
  assert.equal(L.sent.length, 1);
  const start = L.sent[0];
  assert.ok(start?.type === 'op:start-session');
  assert.equal(toHex(start.sessionPubkey), toHex(keyPairFromSeed(rr.draws[0]!).publicKey));
  assert.equal(session()?.state, 'handshaking');
  // expectedPeer is the dial's locator: another location is WRONG_PEER.
  c.receive(buildStartSession(rawKey(3, 3).privateKey, loc('w')));
  assert.equal(session()?.endReason, 'WRONG_PEER');
});

/** The operations a session sends for a script of events, through the peer or opened directly on a vat. */
function script(events: readonly string[], seed: number, dialled: boolean, viaPeer: boolean): { sent: string[]; state: string; reason: string | undefined } {
  const sent: string[] = [];
  const link: Link = { send: (op) => { sent.push(toHex(encodeOp(op))); }, close: () => { sent.push('close'); } };
  const turns: Turn[] = [];
  const remote = rawKey(seed, 1);
  let conn: { receive(op: Op): void; receiveInvalid(e: unknown): void; closed(): void };
  let session: Session;
  if (viaPeer) {
    let dialConn: Connection | undefined;
    const p = Unit.createPeer({ location: loc('a'), random: () => drawn('a', 1), enqueue: (t) => { turns.push(t); }, dial: (_l, c) => { dialConn = c; } });
    let c: Connection;
    if (dialled) { p.enliven(sturdyRef(loc('m'), bytes('s'))); c = dialConn!; c.opened(link); } else c = p.accept(link);
    conn = c;
    session = c.session!;
  } else {
    const vat = createVat({ enqueue: (t) => { turns.push(t); } });
    // The dialled connection's request (the enliven that made the dial) runs when it is established.
    session = vat.openSession({
      keyPair: keyPairFromSeed(drawn('a', 1)), location: loc('a'), output: (op) => { sent.push(toHex(encodeOp(op))); },
      ...(dialled ? { expectedPeer: loc('m') } : { accepted: true }),
      fetch: () => undefined, bootstrapMethods: () => true,
      onEstablished: () => { if (dialled) vat.send(session.bootstrap(), [symbol('fetch'), bytes('s')], { answer: true }); },
    });
    const s = session;
    conn = { receive: (op) => { s.receive(op); }, receiveInvalid: (e) => { s.receiveInvalid(e); }, closed: () => { s.disconnected(); } };
  }
  for (const e of events) {
    if (e === 'start') conn.receive(buildStartSession(remote.privateKey, loc('m')));
    else if (e === 'abort') conn.receive({ type: 'op:abort', reason: 'bye' });
    else if (e === 'invalid') conn.receiveInvalid(new Error('garbage'));
    else if (e === 'closed') conn.closed();
    else if (e === 'fetch') conn.receive(deliverOp(toE(0), [symbol('fetch'), bytes('nothing')], 1, false));
    while (turns.length > 0) turns.shift()!();
  }
  return { sent: sent.filter((x) => x !== 'close'), state: session.state, reason: session.endReason };
}

test('PEER-CONN-4: receive, receiveInvalid and closed reach the session as on a session opened directly', () => {
  const rng = new Rng(4);
  const kinds = ['start', 'abort', 'invalid', 'closed', 'fetch'];
  for (let i = 0; i < 120; i++) {
    const events = Array.from({ length: 1 + rng.int(5) }, () => rng.pick(kinds));
    if (rng.bool(0.7)) events.unshift('start');
    const dialled = rng.bool();
    assert.deepEqual(script(events, i, dialled, true), script(events, i, dialled, false), `${dialled ? 'dialled' : 'accepted'} ${events.join(',')}`);
  }
});

test('PEER-CONN-4, PEER-CONN-3, PEER-CLOSE-2: a Connection without a session does nothing on receive, receiveInvalid and closed', () => {
  const net = new Net(Unit);
  const a = net.mk('a');
  a.enliven(sturdyRef(loc('m'), bytes('x')));
  const inb = net.raw('m', rawKey(5, 1), 'a');
  inb.start();
  const late = net.raw('m', rawKey(5, 2), 'a', 0); // opened after its dial was served: no session
  assert.equal(late.conn.session, undefined);
  a.close('done');
  const after = net.raw('q', rawKey(5, 3), 'a');
  assert.equal(after.conn.session, undefined);
  assert.equal(after.wire.closes, 1);
  const at = net.out.length; const enq = net.enqueued.get('a');
  for (const c of [late.conn, after.conn]) {
    c.receive(buildStartSession(rawKey(5, 4).privateKey, loc('m')));
    c.receiveInvalid(new Error('x'));
    c.closed();
  }
  assert.equal(net.out.length, at);
  assert.equal(net.enqueued.get('a'), enq);
});

test('PEER-CONN-5: a session\'s link is closed once, inside the call that ends it, whatever the reason, also after the transport closed', () => {
  for (const how of ['abort', 'closed', 'invalid', 'local'] as const) {
    const net = new Net(Unit);
    const a = net.mk('a');
    const r = net.raw('r', rawKey(6, 1), 'a');
    r.start();
    if (how === 'abort') r.abort('x');
    else if (how === 'closed') r.conn.closed();
    else if (how === 'invalid') r.conn.receiveInvalid(new Error('bad'));
    else r.conn.session!.abort('mine');
    assert.equal(r.conn.session!.state, 'ended');
    assert.equal(r.wire.closes, 1, how);
    net.tn('a');
    r.conn.closed();
    assert.equal(r.wire.closes, 1);
    assert.deepEqual(net.violations(), []);
    assert.equal(a.vat.sessions.length, 0);
  }
});

// ---------- Keys and randomness ----------

test('PEER-KEY-1, PEER-KEY-2: each session gets the key pair drawn immediately before it is opened; random is called only for keys and gift ids, with 32', () => {
  const net = new Net(Unit);
  const rr = new RecordingRandom((n) => drawn('a', n));
  const a = net.mk('a', { random: rr.fn });
  const held: Ref[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { const x = args[0]; if (x instanceof Ref) held.push(x); return true; }));
  const sessions: { raw: RawPeer; draw: number }[] = [];
  const open = (name: string, n: number): RawPeer => {
    const at = rr.draws.length;
    const x = net.raw(name, rawKey(7, n), 'a');
    assert.equal(rr.draws.length, at + 1, 'one draw per session opened');
    sessions.push({ raw: x, draw: at });
    x.start();
    return x;
  };
  const x = open('x', 1);
  x.send(deliverOp(toE(0), [symbol('fetch'), bytes('keep')], 0, false));
  x.send(deliverOp(toA(0), [record(symbol('desc:import-object'), [5n])], false, false));
  net.tn('a');
  const r = open('r', 2);
  const before = rr.draws.length;
  a.vat.send(r.conn.session!.bootstrap(), [held[0]!, held[0]!]);
  assert.equal(rr.draws.length, before + 2, 'one draw per gift');
  a.enliven(sturdyRef(loc('d'), bytes('s')));
  const atDial = rr.draws.length;
  const d = net.raw('d', rawKey(7, 3), 'a', 0);
  sessions.push({ raw: d, draw: atDial });
  d.start();
  open('y', 4);
  const keys = new Set<string>();
  for (const s of sessions) {
    const start = s.raw.wire.sent.find((op) => op.type === 'op:start-session');
    assert.ok(start?.type === 'op:start-session');
    assert.equal(toHex(start.sessionPubkey), toHex(keyPairFromSeed(rr.draws[s.draw]!).publicKey));
    keys.add(toHex(start.sessionPubkey));
  }
  assert.equal(keys.size, sessions.length, 'no two sessions share a key pair');
  assert.ok(rr.lengths.every((l) => l === 32));
  assert.equal(rr.draws.length, sessions.length + 2);
});

// ---------- Sturdyrefs ----------

test('PEER-REF-1, PEER-REF-3: register replaces and removes by bytes; fetch on every session and local enliven see the table as it is', () => {
  const net = new Net(Unit);
  const a = net.mk('a');
  const r = net.raw('r', rawKey(8, 1), 'a'); r.start();
  a.enliven(sturdyRef(loc('m'), bytes('first')));
  const m = net.raw('m', rawKey(8, 2), 'a', 0); m.start();
  net.tn('a');
  const objs = ['o0', 'o1', 'o2'].map((n) => ({ n, ref: a.vat.makeObject(() => n) }));
  const swisses = ['s0', 's1', 's2', ''];
  const model = new Map<string, string>();
  const rng = new Rng(8);
  let k = 100;
  for (let i = 0; i < 150; i++) {
    const sw = rng.pick(swisses);
    if (rng.bool(0.4)) {
      const o = rng.bool(0.25) ? undefined : rng.pick(objs);
      a.register(bytes(sw), o?.ref); // a fresh array every time: compared by bytes
      if (o === undefined) model.delete(sw); else model.set(sw, o.n);
      continue;
    }
    if (rng.bool(0.3)) {
      const p = a.enliven(sturdyRef(peerLocator('tcp-testing-only', 'a', [['h', 'x']]), bytes(sw)));
      const s = a.vat.settlement(p);
      const want = model.get(sw);
      if (want === undefined) assert.ok(s.state === 'broken' && errText(s.reason) === 'unknown swiss number');
      else assert.ok(s.state === 'fulfilled' && s.value === objs.find((o) => o.n === want)!.ref);
      continue;
    }
    const x = rng.bool() ? r : m;
    const ans = k++;
    const who = k++;
    x.send(deliverOp(toE(0), [symbol('fetch'), bytes(sw)], ans, false));
    x.send(deliverOp(toA(ans), [], false, who));
    net.tn('a');
    const got = answersIn(x.wire.sent).find((v) => v.resolveMe === who);
    const want = model.get(sw);
    assert.ok(got !== undefined);
    if (want === undefined) assert.equal(got.kind, 'break');
    else assert.ok(got.kind === 'fulfill' && got.value === want, `fetch ${sw}: ${String(got.value)}, model ${want}`);
  }
  assert.equal(net.allDials.length, 1, 'enliven of this peer\'s own sturdyrefs makes no request');
});

test('PEER-REF-2, PEER-DIAL-6: a request that ran on a session is not run again when that session ends', () => {
  const net = new Net(Unit);
  const a = net.mk('a');
  const p = a.enliven(sturdyRef(loc('m'), bytes('x')));
  const m = net.raw('m', rawKey(9, 1), 'a', 0);
  m.start();
  assert.equal(m.wire.sent.filter((op) => op.type === 'op:deliver').length, 1);
  m.abort('gone');
  net.tn('a');
  assert.equal(a.vat.settlement(p).state, 'broken');
  const p2 = a.enliven(sturdyRef(loc('m'), bytes('y')));
  const m2 = net.raw('m', rawKey(9, 2), 'a', 0);
  m2.start();
  net.tn('a');
  const fetched = m2.wire.sent.filter((op) => op.type === 'op:deliver' && op.args[0] === symbol('fetch')).map((op) => (op.type === 'op:deliver' ? op.args[1] : undefined));
  assert.deepEqual(fetched.map((b) => (b instanceof Uint8Array ? new TextDecoder().decode(b) : b)), ['y']);
  assert.equal(a.vat.settlement(p2).state, 'pending');
});

// ---------- Closing ----------

test('PEER-CLOSE-1, PEER-CLOSE-2: close aborts every session in vat.sessions order, fails every pending request, and refuses what comes after', () => {
  const net = new Net(Unit);
  const a = net.mk('a');
  const r1 = net.raw('r1', rawKey(10, 1), 'a'); r1.start();
  const h = net.raw('h', rawKey(10, 2), 'a'); // handshaking
  const p1 = a.enliven(sturdyRef(loc('m'), bytes('x')));
  const m = net.raw('m', rawKey(10, 3), 'a', 0); // dialled, handshaking: its dial pending
  const p2 = a.enliven(sturdyRef(loc('n'), bytes('y'))); // dial not served
  const p3 = a.enliven(sturdyRef(loc('n'), bytes('z')));
  const nDial = net.dials[0]!;
  const order = a.vat.sessions.map((s) => net.conns.find((c) => c.conn.session === s)!);
  const at = net.out.length;
  a.close('bye');
  const aborts = net.out.slice(at).filter((e) => e.item !== 'close' && e.item.type === 'op:abort');
  assert.deepEqual(aborts.map((e) => e.label), order.map((c) => [r1, h, m].find((x) => x.conn === c.conn)!.wire.label));
  assert.ok(aborts.every((e) => e.item !== 'close' && e.item.type === 'op:abort' && e.item.reason === 'bye'));
  for (const x of [r1, h, m]) assert.equal(x.wire.closes, 1);
  assert.equal(a.vat.sessions.length, 0);
  for (const p of [p1, p2, p3]) { const s = a.vat.settlement(p); assert.ok(s.state === 'broken' && errText(s.reason) === 'bye'); }
  // A later close does nothing.
  const at2 = net.out.length; const enq = net.enqueued.get('a');
  a.close('again');
  assert.equal(net.out.length, at2);
  assert.equal(net.enqueued.get('a'), enq);
  // After close.
  const p4 = a.enliven(sturdyRef(loc('n'), bytes('w')));
  const s4 = a.vat.settlement(p4);
  assert.ok(s4.state === 'broken' && errText(s4.reason) === 'bye');
  const own = a.vat.settlement(a.enliven(sturdyRef(loc('a'), bytes('w'))));
  assert.ok(own.state === 'broken' && errText(own.reason) === 'bye');
  assert.equal(net.allDials.length, 2, 'no dial after close');
  const late = net.raw('n', rawKey(10, 4), 'a', net.dials.indexOf(nDial));
  assert.equal(late.conn.session, undefined);
  assert.equal(late.wire.closes, 1);
  assert.equal(late.wire.sent.length, 0);
  const inb = net.raw('z', rawKey(10, 5), 'a');
  assert.equal(inb.conn.session, undefined);
  assert.equal(inb.wire.closes, 1);
  nDial.conn.failed('late');
  net.tn('a');
  assert.deepEqual(net.violations(), []);
});

test('PEER-TURN-1: the end turn and the handoff turn are passed to enqueue, not run inside the call', () => {
  const net = new Net(Unit);
  const a = net.mk('a');
  const p = a.enliven(sturdyRef(loc('m'), bytes('x')));
  const m = net.raw('m', rawKey(11, 1), 'a', 0);
  const enq = net.enqueued.get('a')!;
  m.abort('nope');
  assert.ok(net.enqueued.get('a')! > enq, 'an end turn was queued');
  assert.equal(a.vat.settlement(p).state, 'pending', 'the dial fails only when the end turn runs');
  net.tn('a');
  const s = a.vat.settlement(p);
  assert.ok(s.state === 'broken' && errText(s.reason) === 'nope');
});

// ---------- Determinism ----------

test('PEER-DET-1: the same calls give the same sequence of dial, enqueue, random, send and close calls and the same results', () => {
  const trace = (seed: number): string => {
    const w = new DialWorld(Unit, seed);
    for (let i = 0; i < 60; i++) w.step();
    w.runAll();
    const ex = randomExporterRun(Unit, seed, 30).world;
    const show = (n: Net): string[] => [
      ...n.out.map((e) => `${e.label} ${e.item === 'close' ? 'close' : toHex(encodeOp(e.item))}`),
      ...n.allDials.map((d) => `dial ${d.from} ${d.peer.designator}`),
      `enqueued ${[...n.enqueued.values()].join()}`,
    ];
    const settle = w.reqs.map((r) => JSON.stringify(w.a.vat.settlement(r.ref).state));
    return [...show(w.net), ...settle, ...show(ex.net)].join('\n');
  };
  for (const seed of [1, 2, 3, 4, 5]) assert.equal(trace(seed), trace(seed));
});

export type { Session, Connection, PeerLocator, Value };
export const unused = samePeer;
