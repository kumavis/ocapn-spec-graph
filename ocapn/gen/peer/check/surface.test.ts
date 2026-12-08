// Requirements, or parts of them, that the vector rows do not pin: what createPeer does, the options
// flush and maxValueDepth on every session, the accepting side speaking second, connections without a
// session, links, key pairs, the sturdyref table, the Receiver's checks, turns run in another order,
// close, determinism.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPeer } from '../index.ts';
import type { Connection, Peer } from '../index.ts';
import { Harness, bytes, loc, kpOf, toHex, CLOSE, deliver, E, A, IO, sym, gift, SEED_G, SEED_R, SEED_M, SEED_S } from './harness.ts';
import { prng, below, choose, linkDiscipline } from './network.ts';
import { crossedRun } from './crossed.ts';
import { orderRun } from './order.ts';
import { dialRun } from './dials.ts';
import { giftRun } from './gifts.ts';
import { giverRun, receiverRun } from './handoff.ts';
import { sturdyRef, peerLocator } from '../../locators/index.ts';
import { publicId, keyPairFromSeed } from '../../crypto/index.ts';
import type { RandomSource } from '../../crypto/index.ts';
import { descToSyrup, encodeOp, decodeOp, buildStartSession } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import { SessionError, Ref } from '../../session/index.ts';
import type { Value, Turn } from '../../session/index.ts';

const nest = (d: number): Value => { let v: Value = 'x'; for (let i = 0; i < d; i++) v = [v]; return v; };
const tooDeep = (f: () => unknown): boolean => {
  try { f(); return false; } catch (e) { return e instanceof SessionError && e.code === 'TOO_DEEP'; }
};

test('PEER-API-1: createPeer calls no function of its options, opens no session, and returns a new Peer with its own vat and options.location', () => {
  const calls: string[] = [];
  const location = loc('a');
  const options = {
    location,
    random: ((n: number) => { calls.push(`random ${n}`); return new Uint8Array(n); }) satisfies RandomSource,
    enqueue: (_t: Turn) => { calls.push('enqueue'); },
    dial: (_p: unknown, _c: Connection) => { calls.push('dial'); },
  };
  const p1 = createPeer(options);
  const p2 = createPeer(options);
  assert.deepStrictEqual(calls, []);
  assert.equal(p1.vat.sessions.length, 0);
  assert.notEqual(p1.vat, p2.vat);
  assert.notEqual(p1, p2);
  assert.deepStrictEqual(p1.location, location);
  // The vat works: an object and a promise of it.
  const o = p1.vat.makeObject(() => 1n);
  assert.ok(o instanceof Ref);
  assert.equal(p1.vat.settlement(p1.vat.makePromise().promise).state, 'pending');
});

test('PEER-API-1: maxValueDepth is the vat\'s, on local sends and on accepted and dialled sessions; without it the default holds', () => {
  for (const limited of [true, false]) {
    const h = new Harness(createPeer);
    const extra = limited ? { maxValueDepth: 10 } : {};
    const a = h.mk('a', undefined, extra);
    const b = h.mk('b', undefined, extra);
    const c = h.mk('c', undefined, extra);
    for (const p of [a, b, c]) p.register(bytes('o'), p.vat.makeObject(() => true));
    // b dials a (b's session is dialled, a's accepted); a dials c.
    const pa = b.enliven(sturdyRef(loc('a'), bytes('o')));
    const pc = a.enliven(sturdyRef(loc('c'), bytes('o')));
    h.go();
    const onDialled = b.vat.settlement(pa);
    const onAccepted = a.vat.settlement(pc);
    assert.equal(onDialled.state, 'fulfilled');
    assert.equal(onAccepted.state, 'fulfilled');
    const local = a.vat.makeObject(() => true);
    // Sends: a local one, one on b's dialled session, one on a's dialled session to c, and a's
    // accepted session with b (to b's bootstrap object).
    const accepted = a.vat.sessions.find((s) => s.peerLocation?.designator === 'b');
    assert.ok(accepted !== undefined);
    const targets: [Peer, Ref][] = [[a, local], [b, pa], [a, pc], [a, accepted.bootstrap()]];
    for (const [p, t] of targets) {
      assert.equal(tooDeep(() => p.vat.send(t, [nest(3)])), false, 'a shallow value is accepted');
      assert.equal(tooDeep(() => p.vat.send(t, [nest(30)])), limited, `a value 30 deep ${limited ? 'is refused with TOO_DEEP' : 'is accepted by default'}`);
    }
    if (!limited) assert.equal(tooDeep(() => a.vat.send(local, [nest(500)])), false);
  }
});

function flushScenario(fa: boolean | undefined, fb: boolean | undefined): { out: string[]; log: string[] } {
  // a dials b. Each application sends its own object to the other's object, which returns it:
  // b answers a over its accepted session, a answers b over its dialled one. Each answer is a
  // shortening to the sender's own object, so a flushing session sends op:flush there.
  const h = new Harness(createPeer);
  const a = h.mk('a', fa);
  const b = h.mk('b', fb);
  const log: string[] = [];
  a.register(bytes('echo'), a.vat.makeObject((args) => args[0] ?? false));
  b.register(bytes('echo'), b.vat.makeObject((args) => args[0] ?? false));
  const ao = a.vat.makeObject((args) => { log.push(`a:${String(args[0])}`); return true; });
  const bo = b.vat.makeObject((args) => { log.push(`b:${String(args[0])}`); return true; });
  const pb = a.enliven(sturdyRef(loc('b'), bytes('echo')));
  h.go();
  const pa = b.enliven(sturdyRef(loc('a'), bytes('echo')));
  h.go();
  const qa = a.vat.send(pb, [ao], { answer: true })!;
  const qb = b.vat.send(pa, [bo], { answer: true })!;
  h.go();
  a.vat.send(qa, ['z']);
  b.vat.send(qb, ['z']);
  h.go();
  return { out: h.OUT.map((x) => h.show(x)), log };
}

test('PEER-CONN-6: flush: true reaches the accepted and the dialled session; false or absent reaches none; a received op:flush is answered either way', () => {
  const flushOn = (out: string[], dir: string): boolean => out.some((x) => x.includes(dir) && / flush /.test(x));
  const on = flushScenario(true, true);
  assert.ok(flushOn(on.out, ':b>a '), 'b\'s accepted session sends op:flush');
  assert.ok(flushOn(on.out, ':a>b '), 'a\'s dialled session sends op:flush');
  assert.deepStrictEqual(on.log.sort(), ['a:z', 'b:z']);
  for (const [fa, fb] of [[false, false], [undefined, undefined], [false, undefined]] as const) {
    const off = flushScenario(fa, fb);
    assert.ok(!off.out.some((x) => / flush /.test(x)), `no op:flush with flush ${String(fa)}/${String(fb)}`);
    assert.deepStrictEqual(off.log.sort(), ['a:z', 'b:z']);
  }
  // Mixed: only the flushing peer's session sends op:flush, and the other answers it.
  const ab = flushScenario(true, undefined);
  assert.ok(flushOn(ab.out, ':a>b ') && !flushOn(ab.out, ':b>a '));
  assert.deepStrictEqual(ab.log.sort(), ['a:z', 'b:z']);
  const ba = flushScenario(undefined, true);
  assert.ok(flushOn(ba.out, ':b>a ') && !flushOn(ba.out, ':a>b '));
  assert.deepStrictEqual(ba.log.sort(), ['a:z', 'b:z']);
});

test('PEER-CONN-1, PEER-CONN-2: an accepted link\'s session sends its op:start-session only after the other peer\'s has passed its checks; a dialled one before opened returns', () => {
  const h = new Harness(createPeer);
  h.mk('a');
  const m = h.raw('m', SEED_M, 'a');
  assert.deepStrictEqual(h.OUT, [], 'nothing is sent on accept');
  assert.equal(m.conn.session?.state, 'handshaking');
  m.start();
  assert.deepStrictEqual(h.OUT.map((x) => h.show(x)), ['1:a>m start a1 @a']);
  assert.equal(m.conn.session?.state, 'established');
  // A start that fails a check (a location signature that does not verify) gets only an abort.
  h.OUT = [];
  const n = h.raw('n', SEED_G, 'a');
  const bad = buildStartSession(keyPairFromSeed(Uint8Array.from(Array(32).fill(7))).privateKey, loc('n'));
  n.conn.receive(decodeOp(encodeOp({ ...bad, sessionPubkey: n.kp.publicKey })));
  const shown = h.OUT.map((x) => h.show(x));
  assert.ok(!shown.some((x) => x.includes(' start ')), `no start after a failed check: ${shown.join(', ')}`);
  assert.ok(shown.some((x) => x.includes(' abort ')));
  // Dialled: the start is passed to link.send before opened returns.
  h.OUT = [];
  h.P['a']!.enliven(sturdyRef(loc('z'), bytes('x')));
  const d = h.DIALS[0]!;
  const sent: Op[] = [];
  let during = -1;
  d.conn.opened({ send: (op) => { sent.push(op); }, close: () => {} });
  during = sent.length;
  assert.equal(during, 1);
  assert.equal(sent[0]!.type, 'op:start-session');
  assert.equal(d.conn.session?.state, 'handshaking');
});

test('PEER-CONN-3, PEER-CONN-4: a dialled Connection has no session before opened; a Connection without a session ignores receive, receiveInvalid and closed', () => {
  const h = new Harness(createPeer);
  const a = h.mk('a');
  a.enliven(sturdyRef(loc('z'), bytes('x')));
  const d = h.DIALS[0]!;
  assert.equal(d.conn.session, undefined);
  a.close('bye');
  let closes = 0; let sends = 0;
  const conn = a.accept({ send: () => { sends += 1; }, close: () => { closes += 1; } });
  assert.equal(conn.session, undefined);
  conn.receive(buildStartSession(keyPairFromSeed(Uint8Array.from(Array(32).fill(3))).privateKey, loc('q')));
  conn.receiveInvalid(new Error('bad bytes'));
  conn.closed();
  assert.equal(sends, 0);
  assert.equal(closes, 1);
  assert.equal(conn.session, undefined);
});

test('PEER-CONN-4, PEER-CONN-5: receiveInvalid and closed reach the session; every ended session closes its link once, also after the transport closed', () => {
  const h = new Harness(createPeer);
  h.mk('a');
  const m = h.raw('m', SEED_M, 'a');
  m.start();
  m.conn.receiveInvalid(new Error('undecodable'));
  assert.equal(m.conn.session?.state, 'ended');
  const n = h.raw('n', SEED_G, 'a');
  n.start();
  n.conn.closed();
  assert.equal(n.conn.session?.state, 'ended');
  assert.equal(n.conn.session?.endReason, 'disconnected');
  const o = h.raw('o', SEED_R, 'a');
  o.start();
  o.conn.session!.abort('by the application');
  const s = h.raw('s', SEED_S, 'a');
  s.start();
  h.tn('a');
  const closes = (label: string): number => h.OUT.filter(([l, x]) => l === label && x === CLOSE).length;
  assert.equal(closes('1:a>m'), 1);
  assert.equal(closes('2:a>n'), 1);
  assert.equal(closes('3:a>o'), 1);
  assert.equal(closes('4:a>s'), 0, 'a session that has not ended keeps its link');
  assert.equal(linkDiscipline(h), undefined);
});

test('PEER-KEY-1, PEER-KEY-2: each session gets the key pair of the draw made just before it is opened, distinct per session; random is called only with 32', () => {
  const h = new Harness(createPeer);
  const a = h.mk('a');
  h.mk('b');
  h.P['b']!.register(bytes('o'), h.P['b']!.vat.makeObject(() => true));
  const raws = [h.raw('m', SEED_M, 'a'), h.raw('n', SEED_G, 'a')];
  a.enliven(sturdyRef(loc('b'), bytes('o')));
  const r3 = h.raw('r', SEED_R, 'a');
  h.go();
  raws.forEach((x) => x.start());
  r3.start();
  // a opened: m (draw 1), n (draw 2), r (draw 3), then its dialled session to b when go() served
  // the dial (draw 4).
  const startKey = (label: string): string | undefined => {
    for (const [l, x] of h.OUT) if (l === label && x !== CLOSE && x.type === 'op:start-session') return toHex(x.sessionPubkey);
    return undefined;
  };
  assert.equal(startKey('1:a>m'), toHex(kpOf('a', 1).publicKey));
  assert.equal(startKey('2:a>n'), toHex(kpOf('a', 2).publicKey));
  assert.equal(startKey('3:a>r'), toHex(kpOf('a', 3).publicKey));
  assert.equal(startKey('4:a>b'), toHex(kpOf('a', 4).publicKey));
  assert.deepStrictEqual(h.RANDOM.filter(([n]) => n === 'a'), [['a', 32], ['a', 32], ['a', 32], ['a', 32]]);
});

test('PEER-REF-1, PEER-REF-3: register and fetch against a model of the table, byte-equal swiss numbers, replacement and removal, remote fetches and local enliven, 100 random runs', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const r = prng(seed);
    const h = new Harness(createPeer, false);
    const a = h.mk('a');
    const b = h.mk('b');
    const objs = ['p', 'q', 'r'].map((n) => ({ n, ref: a.vat.makeObject(() => n) }));
    const table = new Map<string, string>();
    const swiss = ['s0', 's1', 's2', ''];
    const checks: { p: Ref; at: Peer; who: string; want: string | undefined; probe: Ref | undefined }[] = [];
    for (let i = 0; i < 25; i++) {
      const k = below(r, 4);
      const sw = choose(r, swiss);
      if (k === 0) {
        const o = choose(r, objs);
        a.register(bytes(sw), o.ref); // a fresh Uint8Array each time: compared by bytes
        table.set(sw, o.n);
      } else if (k === 1) {
        a.register(bytes(sw), undefined);
        table.delete(sw);
      } else if (k === 2) {
        const p = b.enliven(sturdyRef(loc('a'), bytes(sw)));
        const probe = b.vat.send(p, [], { answer: true });
        checks.push({ p, at: b, who: 'b', want: table.get(sw), probe });
      } else {
        const p = a.enliven(sturdyRef(peerLocator('tcp-testing-only', 'a', [['h', String(i)]]), bytes(sw)));
        const probe = a.vat.send(p, [], { answer: true });
        checks.push({ p, at: a, who: 'a', want: table.get(sw), probe });
      }
      h.go();
    }
    for (const c of checks) {
      const s = h.st(c.who, c.p);
      if (c.want === undefined) assert.equal(s, 'broken err("unknown swiss number")', `seed ${seed}`);
      else assert.equal(h.st(c.who, c.probe!), `fulfilled ${JSON.stringify(c.want)}`, `seed ${seed}`);
    }
    assert.ok(h.DIALLED.every((d) => d.from === 'b'), 'enlivening its own sturdyref makes no request');
  }
});

test('PEER-REF-2, PEER-REF-3, PEER-CLOSE-1, PEER-CLOSE-2: after close, enliven gives a promise broken with the close reason, also for this peer\'s own sturdyrefs', () => {
  const h = new Harness(createPeer);
  const a = h.mk('a');
  a.register(bytes('o'), a.vat.makeObject(() => 1n));
  a.close('shutting down');
  const p1 = a.enliven(sturdyRef(loc('a'), bytes('o')));
  const p2 = a.enliven(sturdyRef(loc('q'), bytes('o')));
  assert.equal(h.st('a', p1), 'broken err("shutting down")');
  assert.equal(h.st('a', p2), 'broken err("shutting down")');
  assert.equal(h.DIALLED.length, 0);
});

test('PEER-RCV-1, PEER-RCV-2, PEER-TURN-1, PEER-CLOSE-2: the handoff turn checks in order (closed, receiver key, Exporter) with the state when it runs', () => {
  const h = new Harness(createPeer);
  const a = h.mk('a');
  const got: Value[] = [];
  let closeOnFourth = false;
  a.register(bytes('keep'), a.vat.makeObject((args) => {
    got.push(args[0] ?? false);
    if (closeOnFourth && got.length === 4) a.close('closing');
    return true;
  }));
  const g = h.raw('g', SEED_G, 'a');
  g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  h.go();
  const other = keyPairFromSeed(Uint8Array.from(Array(32).fill(9)));
  const give = (receiverKey: Uint8Array, exporter: string, id: string) => gift(g.kp, {
    receiverKey, exporterLocation: loc(exporter), session: Uint8Array.from(Array(32).fill(1)),
    gifterSide: publicId(g.kp.publicKey), giftId: bytes(id),
  });
  const send = (d: ReturnType<typeof give>): void => g.send(deliver(A(0), [descToSyrup(d)], false, false));
  // Not the receiver and this peer as Exporter at once: 'not the receiver' first.
  send(give(other.publicKey, 'a', 'g1'));
  // Two good gives for Exporter x, their turns run in the reverse order: the withdrawals are made
  // in the order the turns run.
  send(give(kpOf('a', 1).publicKey, 'x', 'g2'));
  send(give(kpOf('a', 1).publicKey, 'x', 'g3'));
  h.go();
  assert.equal(got.length, 3);
  assert.equal(h.st('a', got[0]), 'broken err("not the receiver")');
  assert.equal(h.DIALS.length, 1);
  // A give received, and the peer closed by the application when the promise reaches it: whether
  // the handoff turn runs before or after, its promise is broken with the close reason.
  closeOnFourth = true;
  send(give(kpOf('a', 1).publicKey, 'y', 'g4'));
  h.go();
  assert.equal(got.length, 4);
  assert.equal(h.st('a', got[3]), 'broken err("closing")');
});

test('PEER-TURN-1, PEER-RCV-3, PEER-RCV-2: handoff turns run in another order than queued make their withdrawals in the order they run; a give\'s signature is not checked', () => {
  const h = new Harness(createPeer);
  const a = h.mk('a');
  const got: Value[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => { got.push(args[0] ?? false); return true; }));
  const g = h.raw('g', SEED_G, 'a');
  g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  h.go();
  // Exporter x is reached first, so that withdrawals run at once.
  const x = h.raw('x', SEED_R, 'a');
  x.start();
  h.OUT = [];
  // 'second' is signed with a key that is not its gifterSide's: the Receiver withdraws it all the same.
  const give = (id: string) => gift(id === 'second' ? keyPairFromSeed(Uint8Array.from(Array(32).fill(8))) : g.kp, {
    receiverKey: kpOf('a', 1).publicKey, exporterLocation: loc('x'), session: Uint8Array.from(Array(32).fill(1)),
    gifterSide: publicId(g.kp.publicKey), giftId: bytes(id),
  });
  g.send(deliver(A(0), [descToSyrup(give('first'))], false, false));
  g.send(deliver(A(0), [descToSyrup(give('second'))], false, false));
  // Every turn queued now (the two handoff turns and the vat's deliveries), run in reverse order.
  const queued = h.TURNS['a']!.splice(0);
  assert.ok(queued.length >= 2);
  for (const t of queued.reverse()) t();
  assert.equal(got.length, 2);
  const ids = h.OUT.filter(([l]) => l === '2:a>x').map(([, op]) => h.show(op));
  assert.equal(ids.length, 2);
  assert.ok(ids[0]!.includes('b"second"') && ids[0]!.includes(' 0 give('), ids[0]);
  assert.ok(ids[1]!.includes('b"first"') && ids[1]!.includes(' 1 give('), ids[1]);
});

test('PEER-CLOSE-1, PEER-CLOSE-2: close aborts the sessions in vat.sessions order, fails every pending dial\'s requests with the reason, refuses later links; a later close does nothing', () => {
  const h = new Harness(createPeer);
  const a = h.mk('a');
  const ms = [h.raw('m', SEED_M, 'a'), h.raw('n', SEED_G, 'a'), h.raw('o', SEED_R, 'a')];
  ms[1]!.start(); ms[0]!.start(); // m and n established, o handshaking
  const p1 = a.enliven(sturdyRef(loc('y'), bytes('1')));
  const p2 = a.enliven(sturdyRef(loc('z'), bytes('2')));
  const p3 = a.enliven(sturdyRef(loc('y'), bytes('3')));
  const zDial = h.DIALS.find((d) => d.peer.designator === 'z')!;
  const labels = ['1:a>m', '2:a>n', '3:a>o'];
  const order = a.vat.sessions.map((s) => labels[ms.findIndex((m) => m.conn.session === s)]);
  assert.equal(order.length, 3);
  h.OUT = [];
  a.close('bye');
  // Each session is aborted (its op:abort, then its link closed), in vat.sessions order.
  const aborts = h.OUT.filter(([, x]) => x !== CLOSE && x.type === 'op:abort').map(([l]) => l);
  assert.deepStrictEqual(aborts, order);
  assert.ok(h.OUT.filter(([, x]) => x !== CLOSE).every(([, x]) => x !== CLOSE && x.type === 'op:abort' && x.reason === 'bye'));
  for (const m of ms) assert.equal(m.conn.session?.state, 'ended');
  for (const p of [p1, p2, p3]) assert.equal(h.st('a', p), 'broken err("bye")');
  h.tn('a');
  for (const p of [p1, p2, p3]) assert.equal(h.st('a', p), 'broken err("bye")');
  // Later: an accepted link and a late opened dial are closed, with no session.
  h.OUT = [];
  const late = h.raw('q', SEED_S, 'a');
  assert.equal(late.conn.session, undefined);
  let closes = 0;
  zDial.conn.opened({ send: () => { assert.fail('send after close'); }, close: () => { closes += 1; } });
  assert.equal(closes, 1);
  assert.equal(zDial.conn.session, undefined);
  assert.deepStrictEqual(h.OUT.map((x) => h.show(x)), ['4:a>q close']);
  h.OUT = [];
  a.close('again');
  h.tn('a');
  assert.deepStrictEqual(h.OUT, []);
  assert.equal(linkDiscipline(h), undefined);
});

test('PEER-DET-1: the same calls give the same calls out, values and transcripts (repeated runs of the random scenarios)', () => {
  for (let seed = 1; seed <= 10; seed++) {
    assert.deepStrictEqual(crossedRun(createPeer, seed, seed % 2 === 0, true).summary, crossedRun(createPeer, seed, seed % 2 === 0, true).summary);
    assert.deepStrictEqual(orderRun(createPeer, 'c-C-D', seed, 3, true, true, true), orderRun(createPeer, 'c-C-D', seed, 3, true, true, true));
    assert.deepStrictEqual(dialRun(createPeer, seed, 30).trace, dialRun(createPeer, seed, 30).trace);
    assert.deepStrictEqual(giftRun(createPeer, seed, 20), giftRun(createPeer, seed, 20));
    assert.deepStrictEqual(giverRun(createPeer, seed, 8), giverRun(createPeer, seed, 8));
    assert.deepStrictEqual(receiverRun(createPeer, seed, 20), receiverRun(createPeer, seed, 20));
  }
  // And a whole transcript, digest included: the vectors' table H twice.
  const once = (): string[] => {
    const h = new Harness(createPeer);
    h.mk('a'); h.mk('b'); h.mk('c');
    h.P['c']!.register(bytes('obj'), h.P['c']!.vat.makeObject((args) => ['c got', ...args]));
    h.P['b']!.register(bytes('sink'), h.P['b']!.vat.makeObject((args) => { if (args[0] instanceof Ref) h.P['b']!.vat.send(args[0], ['hello']); return true; }));
    const pc = h.P['a']!.enliven(sturdyRef(loc('c'), bytes('obj')));
    const pb = h.P['a']!.enliven(sturdyRef(loc('b'), bytes('sink')));
    h.go();
    const imp = h.P['a']!.vat.settlement(pc);
    if (imp.state !== 'fulfilled' || !(imp.value instanceof Ref)) throw new Error('setup');
    h.P['a']!.vat.send(pb, [imp.value]);
    h.go();
    return [...h.OUT.map((x) => h.show(x)), h.digest(), JSON.stringify(h.RANDOM)];
  };
  assert.deepStrictEqual(once(), once());
});

