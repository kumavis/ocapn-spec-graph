// Surface, connections, sessions and key pairs: PEER-API-1, PEER-CONN-1 to PEER-CONN-6,
// PEER-KEY-1, PEER-KEY-2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sturdyRef, samePeer, peerLocator } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import { verifyStartSession, buildStartSession } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import type { Turn } from '../../session/index.ts';
import { createPeer } from '../index.ts';
import type { Link, Connection } from '../index.ts';
import { Net, prng, pick, seedOf, isRef } from './net.ts';
import { loc, bytes, drawn, kpOf, hex, deliver, E, A, IO, sym, CLOSE } from './vector-harness.ts';

interface Rec { calls: string[]; turns: Turn[] }
function recordingOptions(name: string, rec: Rec, flush?: boolean): { location: PeerLocator; random: (n: number) => Uint8Array; enqueue: (t: Turn) => void; dial: (p: PeerLocator, c: Connection) => void; flush?: boolean } {
  let n = 0;
  return {
    location: loc(name),
    random: (len) => { rec.calls.push(`random ${len}`); n += 1; return drawn(name, n); },
    enqueue: (t) => { rec.calls.push('enqueue'); rec.turns.push(t); },
    dial: (p) => { rec.calls.push(`dial ${p.designator}`); },
    ...(flush === undefined ? {} : { flush }),
  };
}
function recordingLink(log: string[]): Link & { ops: Op[]; closes: number } {
  const ops: Op[] = [];
  const l = {
    ops, closes: 0,
    send(op: Op) { log.push(`send ${op.type}`); l.ops.push(op); },
    close() { log.push('close'); l.closes += 1; },
  };
  return l;
}

test('PEER-API-1: createPeer calls no function of its options, opens no session, and returns a peer with that location and a vat whose turns go to options.enqueue', () => {
  const rec: Rec = { calls: [], turns: [] };
  const opts = recordingOptions('a', rec);
  const p = createPeer(opts);
  assert.deepEqual(rec.calls, []);
  assert.equal(p.location, opts.location);
  assert.equal(p.vat.sessions.length, 0);
  // createVat was given options.enqueue: a turn of the vat goes there.
  const got: unknown[] = [];
  const o = p.vat.makeObject((args) => { got.push(args[0]); return true; });
  p.vat.send(o, ['hello']);
  assert.ok(rec.turns.length >= 1, 'the vat passed no turn to options.enqueue');
  while (rec.turns.length > 0) rec.turns.shift()!();
  assert.deepEqual(got, ['hello']);
  // A second peer is a different peer with its own vat.
  const p2 = createPeer(recordingOptions('a', { calls: [], turns: [] }));
  assert.notEqual(p2.vat, p.vat);
});

test('PEER-CONN-1, PEER-CONN-2, PEER-CONN-3, PEER-KEY-1: accept draws a key pair, opens one session with no expectedPeer, and sends its op:start-session before returning', () => {
  const rec: Rec = { calls: [], turns: [] };
  const p = createPeer(recordingOptions('a', rec));
  const log: string[] = [];
  const link = recordingLink(log);
  const c = p.accept(link);
  assert.deepEqual(rec.calls, ['random 32']);
  assert.deepEqual(log, ['send op:start-session']);
  const start = link.ops[0]!;
  assert.equal(start.type, 'op:start-session');
  if (start.type !== 'op:start-session') return;
  assert.deepEqual(start.sessionPubkey, kpOf('a', 1).publicKey);
  assert.ok(samePeer(start.acceptableLocation, loc('a')));
  assert.equal(verifyStartSession(start), true);
  assert.notEqual(c.session, undefined);
  assert.equal(c.session, p.vat.sessions[0]);
  assert.equal(p.vat.sessions.length, 1);
  assert.equal(c.session!.state, 'handshaking');
  // No expectedPeer: a peer at any location completes the handshake.
  const kp = keyPairFromSeed(hex(seedOf('w')));
  c.receive(buildStartSession(kp.privateKey, peerLocator('tcp-testing-only', 'whoever')));
  assert.equal(c.session!.state, 'established');
  assert.equal(link.closes, 0);
  // A second accepted connection: a new session with the next draw's key pair.
  const link2 = recordingLink([]);
  const c2 = p.accept(link2);
  assert.notEqual(c2.session, c.session);
  const s2 = link2.ops[0]!;
  assert.ok(s2.type === 'op:start-session' && Buffer.from(s2.sessionPubkey).equals(Buffer.from(kpOf('a', 2).publicKey)));
});

test('PEER-CONN-2, PEER-CONN-3, PEER-DIAL-2: a dialled connection has no session until opened, then a session expecting the dialled peer', () => {
  const rec: Rec = { calls: [], turns: [] };
  const conns: Connection[] = [];
  const opts = { ...recordingOptions('a', rec), dial: (_p: PeerLocator, c: Connection) => { rec.calls.push('dial'); conns.push(c); } };
  const p = createPeer(opts);
  p.enliven(sturdyRef(loc('m'), bytes('x')));
  assert.deepEqual(rec.calls, ['dial']);
  const c = conns[0]!;
  assert.equal(c.session, undefined);
  const log: string[] = [];
  const link = recordingLink(log);
  c.opened(link);
  assert.deepEqual(rec.calls, ['dial', 'random 32']);
  assert.deepEqual(log, ['send op:start-session']);
  assert.equal(c.session, p.vat.sessions[0]);
  // expectedPeer is the dial's locator: a different peer is refused.
  const kp = keyPairFromSeed(hex(seedOf('w')));
  c.receive(buildStartSession(kp.privateKey, loc('w')));
  assert.equal(c.session!.state, 'ended');
  assert.equal(link.closes, 1);
});

test('PEER-CONN-4: receive, receiveInvalid and closed reach the session; without a session they do nothing', () => {
  const net = new Net();
  net.mk('a');
  // receiveInvalid on an established session: the engine answers it (it ends the session).
  const x = net.raw('x', seedOf('x'), 'a');
  x.start();
  assert.equal(x.conn.session!.state, 'established');
  x.conn.receiveInvalid(new Error('undecodable'));
  assert.equal(x.conn.session!.state, 'ended');
  assert.equal(net.closes.get('1:a>x'), 1);
  // closed: the session is told it is disconnected.
  const y = net.raw('y', seedOf('y'), 'a');
  y.start();
  y.conn.closed();
  assert.equal(y.conn.session!.state, 'ended');
  assert.equal(net.closes.get('2:a>y'), 1);
  // A dialled connection not yet opened has no session: the three calls do nothing.
  net.P['a']!.enliven(sturdyRef(loc('z'), bytes('s')));
  const c = net.DIALS[0]!.conn;
  const before = { out: net.OUT.length, turns: net.TURNS['a']!.length, trace: net.trace.length };
  c.receive(deliver(E(0), ['x'], false, false));
  c.receiveInvalid(new Error('bad'));
  c.closed();
  assert.equal(c.session, undefined);
  assert.deepEqual({ out: net.OUT.length, turns: net.TURNS['a']!.length, trace: net.trace.length }, before);
  // Each call happens once: one op received is one delivery (a fetch answered once).
  const z = net.raw('z2', seedOf('z2'), 'a');
  net.P['a']!.register(bytes('o'), net.P['a']!.vat.makeObject(() => 'o'));
  z.start();
  net.OUT.length = 0;
  z.send(deliver(E(0), [sym('fetch'), bytes('o')], false, IO(1)));
  net.go();
  assert.equal(net.wire('3:a>z2').filter((s) => s.includes("'fulfill")).length, 1);
});

test('PEER-CONN-5: over random runs, a link is closed once when its session ends, whatever the reason, never otherwise, and nothing is sent on it after', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rnd = prng(seed);
    const net = new Net();
    net.mk('a');
    const raws: { label: string; r: ReturnType<Net['raw']>; started: boolean; gone: boolean }[] = [];
    for (let step = 0; step < 25; step++) {
      const live = raws.filter((x) => !x.gone);
      const k = pick(rnd, 7);
      if (k === 0 || live.length === 0) {
        const name = `r${raws.length}`;
        const r = net.raw(name, seedOf(name), 'a');
        raws.push({ label: net.WIRES[net.WIRES.length - 1]!.label, r, started: false, gone: false });
        continue;
      }
      const x = live[pick(rnd, live.length)]!;
      if (k === 1 && !x.started) { x.r.start(); x.started = true; }
      else if (k === 2) { x.r.conn.closed(); x.gone = true; }
      else if (k === 3) { x.r.conn.receiveInvalid(new Error('bad')); x.gone = true; }
      else if (k === 4) { x.r.send({ type: 'op:abort', reason: 'bye' }); x.gone = true; }
      else if (k === 5 && x.r.conn.session!.state === 'established') { x.r.conn.session!.abort('local'); x.gone = true; }
      else if (x.started) x.r.send(deliver(E(0), [sym('fetch'), bytes('nothing')], false, IO(step + 1)));
      if (pick(rnd, 3) === 0) net.go();
      // the transport may also report closed() after the session ended
      if (x.gone && pick(rnd, 2) === 0) x.r.conn.closed();
    }
    net.go();
    if (pick(rnd, 2) === 0) net.P['a']!.close('end of run');
    for (const x of raws) {
      const ended = x.r.conn.session!.state === 'ended';
      assert.equal(net.closes.get(x.label) ?? 0, ended ? 1 : 0, `seed ${seed} ${x.label} ended=${ended}`);
    }
    assert.deepEqual(net.sendAfterClose, [], `seed ${seed}`);
  }
});

function flushScenario(flush: boolean | undefined, others: boolean | undefined): { dialled: string[]; accepted: string[] } {
  // x dials y and accepts z; y and z each send x's echo object their own object with answer: true,
  // so x's answers resolve to the asker's own object (session Contract, Promise shortening).
  const net = new Net();
  net.mk('x', flush); net.mk('y', others); net.mk('z', others);
  const X = net.P['x']!; const Y = net.P['y']!; const Z = net.P['z']!;
  X.register(bytes('echo'), X.vat.makeObject((args) => args[0]!));
  Y.register(bytes('y'), Y.vat.makeObject(() => true));
  X.enliven(sturdyRef(loc('y'), bytes('y')));
  net.go();
  const ey = net.presence('y', 'x', 'echo');
  const ez = net.presence('z', 'x', 'echo');
  Y.vat.send(ey, [Y.vat.makeObject(() => 'yo')], { answer: true });
  Z.vat.send(ez, [Z.vat.makeObject(() => 'zo')], { answer: true });
  net.go();
  const show = (pre: string): string[] => net.OUT.filter(([l]) => l.includes(pre)).map(([, op]) => (op === CLOSE ? 'close' : op.type));
  return { dialled: show(':x>y'), accepted: show(':x>z') };
}

test('PEER-CONN-6: flush: true reaches every session, accepted and dialled; without it no session of the peer sends op:flush', () => {
  const on = flushScenario(true, undefined);
  assert.ok(on.dialled.includes('op:flush'), `dialled session of a flushing peer sent no op:flush: ${on.dialled.join()}`);
  assert.ok(on.accepted.includes('op:flush'), `accepted session of a flushing peer sent no op:flush: ${on.accepted.join()}`);
  for (const [f, o] of [[undefined, true], [false, true], [undefined, undefined]] as const) {
    const off = flushScenario(f, o);
    assert.ok(!off.dialled.includes('op:flush') && !off.accepted.includes('op:flush'), `flush ${String(f)}: a session sent op:flush`);
  }
});

test('PEER-CONN-6: an op:flush received is answered whether or not the peer was created with flush: true', () => {
  for (const f of [undefined, false, true]) {
    // b flushes; a, flushing or not, receives b's op:flush when b's answer shortens to a's object.
    const net = new Net();
    net.mk('a', f); net.mk('b', true);
    const A_ = net.P['a']!; const B = net.P['b']!;
    B.register(bytes('bob'), B.vat.makeObject((args) => args[0]!));
    const bob = net.presence('a', 'b', 'bob');
    const log: string[] = [];
    const ao = A_.vat.makeObject((args) => { log.push(String(args[0])); return true; });
    const q = A_.vat.send(bob, [ao], { answer: true })!;
    A_.vat.send(q, ['z']);
    net.go();
    assert.ok(net.OUT.some(([l, op]) => l.includes(':b>a') && op !== CLOSE && op.type === 'op:flush'), 'b sent no op:flush');
    assert.deepEqual(log, ['z'], `flush ${String(f)}: the message did not arrive`);
  }
});

test('PEER-KEY-1, PEER-KEY-2: over random sequences of sessions and gifts, every key pair and gift id is the next draw of 32 bytes, in the order of those events', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const rnd = prng(seed);
    const net = new Net();
    const a = net.mk('a');
    const expected: string[] = [];
    let draws = 0;
    const keep = a.vat.makeObject((args) => { imports.push(...args); return true; });
    const imports: unknown[] = [];
    a.register(bytes('keep'), keep);
    const x = net.raw('x', seedOf('x'), 'a'); expected.push(`key ${++draws}`);
    const r = net.raw('r', seedOf('r'), 'a'); expected.push(`key ${++draws}`);
    x.start(); r.start();
    x.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
    x.send(deliver(A(0), [IO(5), IO(6)], false, false));
    net.go();
    const R = r.conn.session!;
    let nraw = 0;
    for (let step = 0; step < 8; step++) {
      const k = pick(rnd, 3);
      if (k === 0) { const name = `n${nraw++}`; net.raw(name, seedOf(name), 'a'); expected.push(`key ${++draws}`); }
      else if (k === 1) {
        const name = `d${nraw++}`;
        a.enliven(sturdyRef(loc(name), bytes('s')));
        net.raw(name, seedOf(name), 'a', net.DIALS.length - 1); expected.push(`key ${++draws}`);
      } else {
        const n = 1 + pick(rnd, 3);
        const args = Array.from({ length: n }, (_, i) => imports[i % 2]);
        const vals = args.filter((v) => v !== undefined);
        if (vals.length === 0) continue;
        a.vat.send(R.bootstrap(), vals.map((v) => (isRef(v) ? v : 'plain')));
        for (let i = 0; i < vals.length; i++) expected.push(`gift ${++draws}`);
      }
    }
    // Every call of random was with 32.
    assert.ok(net.randomCalls['a']!.every((l) => l === 32), `seed ${seed}`);
    assert.equal(net.randomCalls['a']!.length, draws, `seed ${seed}: number of draws`);
    // Keys: each start op a sent carries the public key of the draw the model expects.
    const starts: number[] = [];
    const gifts: number[] = [];
    for (const [, op] of net.OUT) {
      if (op === CLOSE) continue;
      if (op.type === 'op:start-session') starts.push(drawIndex(op.sessionPubkey, true));
      if (op.type === 'op:deliver' && op.args[0] === sym('deposit-gift')) {
        const g = op.args[1];
        gifts.push(g instanceof Uint8Array ? drawIndex(g, false) : -1);
      }
    }
    assert.deepEqual(starts, expected.filter((e) => e.startsWith('key')).map((e) => Number(e.split(' ')[1])), `seed ${seed}: keys`);
    assert.deepEqual(gifts, expected.filter((e) => e.startsWith('gift')).map((e) => Number(e.split(' ')[1])), `seed ${seed}: gift ids`);
  }
});

function drawIndex(b: Uint8Array, isKey: boolean): number {
  for (let n = 1; n < 64; n++) {
    const want = isKey ? kpOf('a', n).publicKey : drawn('a', n);
    if (Buffer.from(want).equals(Buffer.from(b))) return n;
  }
  return -1;
}
