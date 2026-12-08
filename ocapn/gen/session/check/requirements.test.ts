// Hand-written checks of what the vector rows do not pin: check orders,
// boundaries, identities, walk order, freezing, ending order, hooks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import * as Unit from '../index.ts';
import { struct, record } from '../../syrup/index.ts';
import { samePeer } from '../../locators/index.ts';
import { publicId, sessionId } from '../../crypto/index.ts';
import { buildStartSession, descToSyrup } from '../../messages/index.ts';
import { canonOp } from './canon.ts';
import type { Op } from '../../messages/index.ts';
import { setup, want, fetchOp, nest, throwsCode } from './fixture.ts';
import { deliverOp, ex, an, io, IO, IP, E, sym, errRec, start, kp, LOCS, giveDesc, GIVE_SYRUP } from './scenario.ts';

const err = (s: string): Unit.Value => record(Symbol.for('desc:error'), [s]);
const VOID: Unit.Value = record(Symbol.for('void'), []);
const listen = (k: number, r: number): Op => Object.freeze({ type: 'op:listen', to: ex(k), resolver: io(r), wantsPartial: false });
const flushOp = (k: number, c: number): Op => Object.freeze({ type: 'op:flush', to: ex(k), confirm: io(c) });
const gcE = (p: number[], d: number[]): Op => Object.freeze({ type: 'op:gc-exports', exportPositions: p, wireDeltas: d });
const gcA = (p: number[]): Op => Object.freeze({ type: 'op:gc-answers', answerPositions: p });
const abortOp = (reason: string): Op => Object.freeze({ type: 'op:abort', reason });
const isRef = (x: unknown): x is Unit.Ref => x instanceof Unit.Ref;

function settled(V: Unit.Vat, r: Unit.Ref | undefined): Unit.Settlement {
  if (!r) throw new Error('no ref');
  return V.settlement(r);
}

/** A fixture `keep` that records the arguments of each delivery. */
function keeper(fx: ReturnType<typeof setup>): (readonly Unit.Value[])[] {
  const kept: (readonly Unit.Value[])[] = [];
  fx.fixtures.set('keep', fx.V.makeObject((args) => { kept.push(args); return true; }));
  return kept;
}

// ------------------------------------------------------------------ surface

test('SES-API-1: createVat calls no option; openSession emits exactly its op:start-session and calls nothing else', () => {
  const calls: string[] = [];
  const V = Unit.createVat({
    enqueue: () => { calls.push('enqueue'); },
    exportHook: () => { calls.push('export'); return undefined; },
    importHook: () => { calls.push('import'); return undefined; },
  });
  assert.equal(calls.length, 0);
  assert.equal(V.sessions.length, 0);
  const outs: Op[] = [];
  const S = V.openSession({
    keyPair: kp('S'), location: LOCS.S, output: (op) => { outs.push(op); },
    fetch: () => { calls.push('fetch'); return undefined; }, bootstrapMethods: () => { calls.push('bm'); return 1n; },
    onEstablished: () => { calls.push('est'); }, onEnd: () => { calls.push('end'); }, flush: true,
  });
  assert.equal(S.state, 'handshaking');
  assert.deepStrictEqual(outs, [buildStartSession(kp('S').privateKey, LOCS.S)]);
  assert.deepStrictEqual(calls, []);
});

test('SES-API-2: identity fields are undefined until established, set once, and kept after the end; state only moves forward', () => {
  const fx = setup({ establish: false });
  const S = fx.S;
  assert.equal(S.sessionId, undefined);
  assert.equal(S.peerPublicKey, undefined);
  assert.equal(S.peerLocation, undefined);
  assert.equal(S.endReason, undefined);
  fx.rx(start('P', 'P'));
  assert.equal(S.state, 'established');
  const id = S.sessionId;
  assert.ok(id && isDeepStrictEqual([...id], [...sessionId(publicId(kp('S').publicKey), publicId(kp('P').publicKey))]));
  assert.ok(S.peerPublicKey && isDeepStrictEqual([...S.peerPublicKey], [...kp('P').publicKey]));
  assert.ok(S.peerLocation && samePeer(S.peerLocation, LOCS.P));
  assert.equal(S.endReason, undefined);
  S.abort('bye');
  assert.equal(S.state, 'ended');
  assert.equal(S.endReason, 'bye');
  assert.ok(S.sessionId && isDeepStrictEqual([...S.sessionId], [...(id ?? [])]));
  assert.ok(S.peerLocation && samePeer(S.peerLocation, LOCS.P));
  fx.rx(start('X', 'X'));
  S.disconnected();
  assert.equal(S.state, 'ended');
  assert.equal(S.endReason, 'bye');
});

test('SES-API-3, SES-END-5: in every state the methods other than bootstrap() do not throw; bootstrap() throws NOT_ESTABLISHED, then ENDED', () => {
  const fx = setup({ establish: false });
  assert.ok(throwsCode(() => fx.S.bootstrap(), 'NOT_ESTABLISHED'));
  const o = fx.V.makeObject(() => 1n);
  fx.V.send(o, []);
  fx.S.receiveInvalid(new Error('x'));
  assert.equal(fx.S.state, 'ended');
  assert.ok(throwsCode(() => fx.S.bootstrap(), 'ENDED'));
  fx.S.receive(start('P', 'P'));
  fx.S.receiveInvalid(1);
  fx.S.abort('again');
  fx.S.disconnected();
  assert.deepStrictEqual(fx.take(), want(abortOp('INVALID_MESSAGE')));
  assert.deepStrictEqual(fx.events.filter((e) => e.startsWith('end')), ['end:INVALID_MESSAGE']);
});

test('SES-API-4: a Ref of another vat is FOREIGN_REF as target, resolver, ref, and anywhere inside a Value, with no effect', () => {
  const fx = setup();
  const W = Unit.createVat({ enqueue: () => { /* unused */ } });
  const f = W.makeObject(() => 1n);
  const wp = W.makePromise();
  const o = fx.V.makeObject(() => 1n);
  const p = fx.V.makePromise();
  const cases: (() => unknown)[] = [
    () => fx.V.send(f, []),
    () => fx.V.send(o, [{ kind: 'struct', entries: [[f, 1n]] }]),
    () => fx.V.send(o, [{ kind: 'record', label: f, fields: [] }]),
    () => fx.V.send(fx.S.bootstrap(), [[1n, [f]]], { answer: true }),
    () => { fx.V.resolve(wp.resolver, 1n); },
    () => { fx.V.resolve(p.resolver, [f]); },
    () => { fx.V.breakPromise(p.resolver, f); },
    () => { fx.V.whenSettled(f, () => { /* never */ }); },
    () => fx.V.settlement(f),
    () => { fx.V.release(wp.promise); },
  ];
  for (const c of cases) assert.ok(throwsCode(c, 'FOREIGN_REF'));
  assert.deepStrictEqual(fx.take(), []);
  assert.equal(fx.turns.length, 0);
  assert.deepStrictEqual(fx.V.settlement(p.promise), { state: 'pending' });
});

test('SES-API-5: new SessionError(code, message) is an Error with name, code and message', () => {
  const e = new Unit.SessionError('TOO_DEEP', 'msg');
  assert.ok(e instanceof Error);
  assert.ok(e instanceof Unit.SessionError);
  assert.equal(e.name, 'SessionError');
  assert.equal(e.code, 'TOO_DEEP');
  assert.equal(e.message, 'msg');
});

test('SES-API-6: makeObject and makePromise return new Refs of the stated types; makePromise returns a frozen object', () => {
  const fx = setup();
  const o1 = fx.V.makeObject(() => 1n);
  const o2 = fx.V.makeObject(() => 1n);
  assert.equal(o1.type, 'object');
  assert.notEqual(o1, o2);
  const p = fx.V.makePromise();
  assert.ok(Object.isFrozen(p));
  assert.equal(p.promise.type, 'promise');
  assert.equal(p.resolver.type, 'resolver');
  assert.ok(isRef(p.promise) && isRef(p.resolver) && p.promise !== fx.V.makePromise().promise);
  assert.deepStrictEqual(fx.V.settlement(p.promise), { state: 'pending' });
  fx.V.resolve(p.resolver, 'v');
  assert.deepStrictEqual(fx.V.settlement(p.promise), { state: 'fulfilled', value: 'v' });
});

test('SES-API-7: checks run target first (FOREIGN_REF, RELEASED, NOT_RESOLVER), then the Value in walk order, then TOO_DEEP, with no effect', () => {
  const fx = setup();
  const kept = keeper(fx);
  fx.rx(deliverOp(ex(0), [...fetchOp('keep')], 0, false));
  fx.rx(deliverOp(an(0), [IO(5)], false, false));
  fx.run();
  const r = kept[0]?.[0];
  assert.ok(isRef(r));
  fx.V.release(r);
  const q = fx.V.send(fx.S.bootstrap(), [], { answer: true });
  assert.ok(q);
  fx.V.release(q);
  fx.take();
  const W = Unit.createVat({ enqueue: () => { /* unused */ } });
  const f = W.makeObject(() => 1n);
  const o = fx.V.makeObject(() => 1n);
  const p = fx.V.makePromise();
  assert.ok(throwsCode(() => fx.V.send(r, [f]), 'RELEASED'));
  assert.ok(throwsCode(() => fx.V.send(f, [r]), 'FOREIGN_REF'));
  assert.ok(throwsCode(() => { fx.V.resolve(r, 1n); }, 'RELEASED'));
  assert.ok(throwsCode(() => { fx.V.resolve(o, f); }, 'NOT_RESOLVER'));
  assert.ok(throwsCode(() => { fx.V.breakPromise(q, 1n); }, 'RELEASED'));
  assert.ok(throwsCode(() => { fx.V.resolve(p.resolver, [r, f]); }, 'RELEASED'));
  assert.ok(throwsCode(() => { fx.V.resolve(p.resolver, [f, r]); }, 'FOREIGN_REF'));
  assert.ok(throwsCode(() => { fx.V.resolve(p.resolver, { kind: 'struct', entries: [[f, r]] }); }, 'FOREIGN_REF'));
  assert.ok(throwsCode(() => { fx.V.resolve(p.resolver, { kind: 'record', label: r, fields: [f] }); }, 'RELEASED'));
  assert.ok(throwsCode(() => fx.V.send(o, [nest(1000, f)]), 'FOREIGN_REF'));
  assert.ok(throwsCode(() => fx.V.send(o, [nest(1000, r)]), 'RELEASED'));
  assert.ok(throwsCode(() => fx.V.send(o, [nest(1000, 1n)]), 'TOO_DEEP'));
  assert.ok(throwsCode(() => { fx.V.whenSettled(r, () => { /* never */ }); }, 'RELEASED'));
  assert.ok(throwsCode(() => fx.V.settlement(q), 'RELEASED'));
  assert.deepStrictEqual(fx.take(), []);
  assert.equal(fx.turns.length, 0);
  assert.deepStrictEqual(fx.V.settlement(p.promise), { state: 'pending' });
});

test('SES-API-8: vat.sessions is a new frozen array of the sessions not ended, in opening order', () => {
  const fx = setup();
  const T = fx.openT();
  const a = fx.V.sessions;
  const b = fx.V.sessions;
  assert.notEqual(a, b);
  assert.ok(Object.isFrozen(a));
  assert.deepStrictEqual([...a], [fx.S, T]);
  fx.S.abort('x');
  assert.deepStrictEqual([...fx.V.sessions], [T]);
});

// ------------------------------------------------------------------ values

test('SES-VAL-1: depth counts every container on a path (lists, structs, records, empty containers); 1000 passes, 1001 is TOO_DEEP', () => {
  const fx = setup();
  const o = fx.V.makeObject(() => 1n);
  const nestR = (n: number, x: Unit.Value): Unit.Value => { let v = x; for (let i = 0; i < n; i++) v = { kind: 'record', label: 'r', fields: [v] }; return v; };
  const nestS = (n: number, x: Unit.Value): Unit.Value => { let v = x; for (let i = 0; i < n; i++) v = { kind: 'struct', entries: [[v, 1n]] }; return v; };
  fx.V.send(o, [nestR(999, 1n)]);
  fx.V.send(o, [nestS(999, 1n)]);
  fx.V.send(o, [nest(998, [])]);
  assert.ok(throwsCode(() => fx.V.send(o, [nestR(1000, 1n)]), 'TOO_DEEP'));
  assert.ok(throwsCode(() => fx.V.send(o, [nestS(1000, 1n)]), 'TOO_DEEP'));
  assert.ok(throwsCode(() => fx.V.send(o, [nest(999, [])]), 'TOO_DEEP'));
  assert.equal(Unit.MAX_VALUE_DEPTH, 1000);
});

test('SES-VAL-3, SES-VAL-1, SES-EXP-1: export positions are allocated in walk order (struct key then value, record label then fields)', () => {
  const fx = setup();
  const o = [1, 2, 3, 4].map(() => fx.V.makeObject(() => 1n));
  const [o1, o2, o3, o4] = o;
  assert.ok(o1 && o2 && o3 && o4);
  fx.V.send(fx.S.bootstrap(), [{ kind: 'struct', entries: [[o1, o2]] }, { kind: 'record', label: o3, fields: [o4, o1] }]);
  assert.deepStrictEqual(fx.take(), want(deliverOp(ex(0), [struct([[IO(1), IO(2)]]), record(IO(3), [IO(4), IO(1)])], false, false)));
});

test('SES-VAL-3, SES-SND-2, SES-EXP-3: nothing is allocated and no question is created for a Value that is not passable', () => {
  const fx = setup();
  const T = fx.openT();
  fx.rxT(start('X', 'X'));
  fx.take();
  const o5 = fx.V.makeObject(() => 1n);
  const a = fx.V.send(fx.S.bootstrap(), [o5, T.bootstrap()], { answer: true });
  assert.ok(a && a.type === 'promise');
  assert.deepStrictEqual(fx.V.settlement(a), { state: 'broken', reason: err('unpassable value') });
  fx.V.send(fx.S.bootstrap(), [o5, T.bootstrap()]);
  assert.deepStrictEqual(fx.take(), []);
  const q = fx.V.send(fx.S.bootstrap(), [o5], { answer: true });
  assert.equal(q?.type, 'question');
  assert.deepStrictEqual(fx.take(), want(deliverOp(ex(0), [IO(1)], 0, io(2))));
});

test('SES-VAL-2, SES-DLV-2: received structs and records keep their children in order; desc:export 0 is always the same bootstrap Ref of that session', () => {
  const fx = setup();
  const kept = keeper(fx);
  const T = fx.openT();
  fx.rxT(start('X', 'X'));
  fx.rx(deliverOp(ex(0), [...fetchOp('keep')], 0, false));
  fx.rx(deliverOp(an(0), [struct([['k', IO(3)]]), record(sym('lbl'), [E(0), 2n]), E(0)], false, false));
  fx.rxT(deliverOp(ex(0), [...fetchOp('keep')], 0, false));
  fx.rxT(deliverOp(an(0), [E(0)], false, false));
  fx.run();
  const args = kept[0];
  assert.ok(args && Object.isFrozen(args) && args.length === 3);
  const st = args[0];
  const rc = args[1];
  assert.ok(typeof st === 'object' && st !== null && 'kind' in st && st.kind === 'struct');
  assert.equal(st.entries[0]?.[0], 'k');
  assert.equal(isRef(st.entries[0]?.[1]) ? st.entries[0]?.[1].type : '', 'import-object');
  assert.ok(typeof rc === 'object' && rc !== null && 'kind' in rc && rc.kind === 'record');
  assert.equal(rc.label, Symbol.for('lbl'));
  const b = rc.fields[0];
  assert.ok(isRef(b) && b.type === 'object');
  assert.equal(rc.fields[1], 2n);
  assert.equal(args[2], b);
  const bT = kept[1]?.[0];
  assert.ok(isRef(bT) && bT.type === 'object' && bT !== b);
  assert.ok(T.state === 'established');
});

test('SES-VAL-4: a handler result of depth 1000 is used, one of depth 1001 breaks the answer with unpassable value', () => {
  const fx = setup();
  const ok = fx.V.makeObject(() => nest(1000, 1n));
  const deep = fx.V.makeObject(() => nest(1001, 1n));
  const a = fx.V.send(ok, [], { answer: true });
  const b = fx.V.send(deep, [], { answer: true });
  fx.run();
  assert.equal(settled(fx.V, a).state, 'fulfilled');
  assert.deepStrictEqual(settled(fx.V, b), { state: 'broken', reason: err('unpassable value') });
});

// ----------------------------------------------------------- imports, exports

test('SES-IMP-1, SES-IMP-2, SES-GC-1: one Ref per live import entry; position 0 is bootstrap(); after removal a new entry has a new Ref', () => {
  const fx = setup();
  const kept = keeper(fx);
  fx.rx(deliverOp(ex(0), [...fetchOp('keep')], 0, false));
  fx.rx(deliverOp(an(0), [IO(4)], false, false));
  fx.rx(deliverOp(an(0), [IO(4)], false, false));
  fx.rx(deliverOp(an(0), [IO(0)], false, false));
  fx.run();
  const r = kept[0]?.[0];
  assert.ok(isRef(r) && r.type === 'import-object');
  assert.equal(kept[1]?.[0], r);
  assert.equal(kept[2]?.[0], fx.S.bootstrap());
  fx.V.release(r);
  assert.deepStrictEqual(fx.take(), want(gcE([4], [2])));
  fx.rx(deliverOp(an(0), [IP(4)], false, false));
  fx.run();
  const r2 = kept[3]?.[0];
  assert.ok(isRef(r2) && r2.type === 'import-promise' && r2 !== r);
});

test('SES-EXP-1, SES-GC-5: an export removed by op:gc-exports gets a new position when written again; each session counts its own positions', () => {
  const fx = setup();
  const T = fx.openT();
  fx.rxT(start('X', 'X'));
  fx.take();
  const o1 = fx.V.makeObject(() => 1n);
  const o2 = fx.V.makeObject(() => 1n);
  fx.V.send(fx.S.bootstrap(), [o1]);
  fx.V.send(fx.S.bootstrap(), [o1]);
  fx.rx(gcE([1], [1]));
  fx.V.send(fx.S.bootstrap(), [o1]);
  fx.rx(gcE([1], [2]));
  fx.V.send(fx.S.bootstrap(), [o2, o1]);
  fx.V.send(T.bootstrap(), [o1]);
  assert.deepStrictEqual(fx.take(), want(
    deliverOp(ex(0), [IO(1)], false, false), deliverOp(ex(0), [IO(1)], false, false), deliverOp(ex(0), [IO(1)], false, false),
    deliverOp(ex(0), [IO(2), IO(3)], false, false), { T: deliverOp(ex(0), [IO(1)], false, false) },
  ));
});

// ------------------------------------------------------------------ routing

test('SES-RTE-1, SES-EXP-3: a message to a question no longer live, or to an import whose entry was removed, breaks its answer with released reference', () => {
  const fx = setup();
  const kept = keeper(fx);
  const q = fx.V.send(fx.S.bootstrap(), [], { answer: true });
  assert.ok(q);
  const p = fx.V.makePromise();
  fx.V.resolve(p.resolver, q);
  fx.V.release(q);
  fx.rx(deliverOp(ex(0), [...fetchOp('keep')], 0, false));
  fx.rx(deliverOp(an(0), [IO(5)], false, false));
  fx.run();
  const r = kept[0]?.[0];
  assert.ok(isRef(r));
  const p2 = fx.V.makePromise();
  fx.V.resolve(p2.resolver, r);
  fx.V.release(r);
  fx.take();
  const a = fx.V.send(p.promise, ['m'], { answer: true });
  const b = fx.V.send(p2.promise, ['m'], { answer: true });
  fx.V.send(p.promise, ['m']);
  assert.deepStrictEqual(settled(fx.V, a), { state: 'broken', reason: err('released reference') });
  assert.deepStrictEqual(settled(fx.V, b), { state: 'broken', reason: err('released reference') });
  assert.deepStrictEqual(fx.take(), []);
});

test('SES-TURN-1: each turn is handed to enqueue within the call that creates it; the vat never runs a turn itself', () => {
  const fx = setup();
  let calls = 0;
  fx.fixtures.set('cnt', fx.V.makeObject(() => { calls++; return 1n; }));
  fx.rx(deliverOp(ex(0), [...fetchOp('cnt')], 0, false));
  assert.equal(fx.turns.length, 1);
  fx.rx(deliverOp(an(0), [], false, false));
  assert.equal(fx.turns.length, 1);
  const o = fx.V.makeObject(() => { calls++; return 1n; });
  fx.V.send(o, []);
  fx.V.send(o, []);
  assert.equal(fx.turns.length, 3);
  assert.equal(calls, 0);
  fx.run();
  assert.equal(calls, 3);
  assert.equal(fx.events.filter((e) => e === 'enqueue').length, 4);
});

test('SES-TURN-2: a delivery turn for a message received on a session that ended before the turn runs does nothing, even after waiting at a promise', () => {
  const fx = setup();
  let res: Unit.Ref | undefined;
  fx.fixtures.set('prom', fx.V.makeObject(() => { const p = fx.V.makePromise(); res = p.resolver; return p.promise; }));
  const hits: string[] = [];
  const target = fx.V.makeObject((args) => { hits.push(String(args[0])); return 1n; });
  fx.rx(deliverOp(ex(0), [...fetchOp('prom')], 0, false));
  fx.rx(deliverOp(an(0), [], 1, false));
  fx.run();
  fx.rx(deliverOp(an(1), ['from-peer'], false, false));
  fx.S.abort('bye');
  assert.ok(res);
  fx.V.resolve(res, target);
  fx.V.send(target, ['from-app']);
  fx.run();
  assert.deepStrictEqual(hits, ['from-app']);
});

test('SES-OBJ-1, SES-SND-1: a handler is called once with a deeply frozen copy of the list sent; send without answer returns undefined', () => {
  const fx = setup();
  const seen: (readonly Unit.Value[])[] = [];
  const o = fx.V.makeObject((args) => { seen.push(args); return 1n; });
  const inner: Unit.Value[] = ['b'];
  const list: Unit.Value[] = ['a', inner];
  assert.equal(fx.V.send(o, list), undefined);
  list[0] = 'changed';
  fx.run();
  assert.equal(seen.length, 1);
  const args = seen[0];
  assert.ok(args && Object.isFrozen(args));
  assert.equal(args[0], 'a');
  assert.ok(Object.isFrozen(args[1]));
});

test('SES-OBJ-2: whatever a handler throws breaks the answer with handler failed and does not leave the turn', () => {
  const fx = setup();
  const o = fx.V.makeObject(() => { throw 5; });
  const a = fx.V.send(o, [], { answer: true });
  fx.V.send(o, []);
  fx.run();
  assert.deepStrictEqual(settled(fx.V, a), { state: 'broken', reason: err('handler failed') });
});

test('SES-BOOT-1, SES-VAL-4: fetch absent, fetch returning a Ref of another vat, and malformed fetch arguments', () => {
  const outs: string[] = [];
  const turns: Unit.Turn[] = [];
  const V = Unit.createVat({ enqueue: (t) => { turns.push(t); } });
  const S = V.openSession({ keyPair: kp('S'), location: LOCS.S, output: (op) => { outs.push(canonOp(op)); } });
  S.receive(start('P', 'P'));
  S.receive(deliverOp(ex(0), [...fetchOp('echo')], false, io(1)));
  for (const t of turns.splice(0)) t();
  assert.deepStrictEqual(outs.slice(1), want(deliverOp(ex(1), [sym('break'), errRec('unknown swiss number')], false, false), gcE([1], [1])));
  const W = Unit.createVat({ enqueue: () => { /* unused */ } });
  const calls: string[] = [];
  const fx = setup({ session: { fetch: (s) => { calls.push(new TextDecoder().decode(s)); return W.makeObject(() => 1n); } } });
  fx.rx(deliverOp(ex(0), [...fetchOp('w')], 0, false));
  fx.rx(deliverOp(ex(0), [...fetchOp('w'), 'extra'], 1, false));
  fx.rx(deliverOp(ex(0), [Symbol.for('fetch'), 'w'], 2, false));
  fx.run();
  fx.take();
  fx.rx(Object.freeze({ type: 'op:listen', to: an(0), resolver: io(1), wantsPartial: false }));
  fx.rx(Object.freeze({ type: 'op:listen', to: an(1), resolver: io(2), wantsPartial: false }));
  fx.rx(Object.freeze({ type: 'op:listen', to: an(2), resolver: io(3), wantsPartial: false }));
  assert.deepStrictEqual(calls, ['w']);
  assert.deepStrictEqual(fx.take(), want(
    deliverOp(ex(1), [sym('break'), errRec('unpassable value')], false, false), gcE([1], [1]),
    deliverOp(ex(2), [sym('break'), errRec('bad fetch arguments')], false, false), gcE([2], [1]),
    deliverOp(ex(3), [sym('break'), errRec('bad fetch arguments')], false, false), gcE([3], [1]),
  ));
});

// --------------------------------------------------------------- promises

test('SES-PRM-1, SES-PRM-2: a promise resolves once; queued messages and listeners see the same reason (===)', () => {
  const fx = setup();
  const p = fx.V.makePromise();
  const a1 = fx.V.send(p.promise, ['m'], { answer: true });
  const got: Unit.Settlement[] = [];
  fx.V.whenSettled(p.promise, (s) => { got.push(s); });
  const reason: Unit.Value = ['why'];
  fx.V.breakPromise(p.resolver, reason);
  fx.V.resolve(p.resolver, 'later');
  fx.V.breakPromise(p.resolver, 'again');
  fx.run();
  const sp = fx.V.settlement(p.promise);
  const sa = settled(fx.V, a1);
  assert.ok(sp.state === 'broken' && sa.state === 'broken');
  assert.equal(sa.reason, sp.reason);
  assert.deepStrictEqual(sp.reason, ['why']);
  assert.equal(got.length, 1);
  const g = got[0];
  assert.ok(g && g.state === 'broken' && g.reason === sp.reason && Object.isFrozen(g));
});

test('SES-PRM-3, SES-PRM-4: a resolution that closes a chain back onto the promise breaks it with promise cycle; End follows fulfilled links', () => {
  const fx = setup();
  const a = fx.V.makePromise();
  const b = fx.V.makePromise();
  const c = fx.V.makePromise();
  fx.V.resolve(a.resolver, b.promise);
  fx.V.resolve(b.resolver, c.promise);
  fx.V.resolve(c.resolver, a.promise);
  assert.deepStrictEqual(fx.V.settlement(c.promise), { state: 'broken', reason: err('promise cycle') });
  assert.deepStrictEqual(fx.V.settlement(a.promise), { state: 'broken', reason: err('promise cycle') });
  const o = fx.V.makeObject(() => 1n);
  const d = fx.V.makePromise();
  const e = fx.V.makePromise();
  fx.V.resolve(d.resolver, e.promise);
  fx.V.resolve(e.resolver, o);
  assert.deepStrictEqual(fx.V.settlement(d.promise), { state: 'fulfilled', value: o });
});

test('SES-RSV-1: a resolver accepts exactly [fulfill, x] or [break, x], resolves once, answers VOID; resolve() acts at once', () => {
  const fx = setup();
  const p = fx.V.makePromise();
  const bad = fx.V.send(p.resolver, [Symbol.for('fulfill'), 1n, 2n], { answer: true });
  fx.run();
  assert.deepStrictEqual(settled(fx.V, bad), { state: 'broken', reason: err('bad resolver message') });
  assert.deepStrictEqual(fx.V.settlement(p.promise), { state: 'pending' });
  const good = fx.V.send(p.resolver, [Symbol.for('fulfill'), 1n], { answer: true });
  fx.run();
  assert.deepStrictEqual(settled(fx.V, good), { state: 'fulfilled', value: VOID });
  const again = fx.V.send(p.resolver, [Symbol.for('break'), 1n], { answer: true });
  fx.run();
  assert.deepStrictEqual(settled(fx.V, again), { state: 'fulfilled', value: VOID });
  assert.deepStrictEqual(fx.V.settlement(p.promise), { state: 'fulfilled', value: 1n });
  const q = fx.V.makePromise();
  fx.V.breakPromise(q.resolver, 'now');
  assert.deepStrictEqual(fx.V.settlement(q.promise), { state: 'broken', reason: 'now' });
});

// ----------------------------------------------------------- notification

test('SES-NOT-1, SES-FL-1: listener position 0 is notified, never flushed; a notification after the session ended does nothing', () => {
  const fx = setup({ session: { flush: true } });
  fx.rx(deliverOp(ex(0), [...fetchOp('first')], 0, false));
  fx.rx(deliverOp(an(0), [IO(5)], 1, io(0)));
  fx.run();
  assert.deepStrictEqual(fx.take(), want(deliverOp(ex(0), [sym('fulfill'), E(5)], false, false)));
  const p = fx.V.makePromise();
  fx.V.send(fx.S.bootstrap(), [p.promise]);
  fx.rx(listen(1, 9));
  fx.S.abort('bye');
  fx.take();
  fx.V.resolve(p.resolver, 'x');
  fx.run();
  assert.deepStrictEqual(fx.take(), []);
});

test('SES-DLV-3, SES-GC-7: an answer position removed by op:gc-answers leaves the answer promise and its listener in place', () => {
  const fx = setup();
  fx.rx(deliverOp(ex(0), [...fetchOp('echo')], 3, io(4)));
  fx.rx(gcA([3]));
  fx.run();
  assert.deepStrictEqual(fx.take(), want(deliverOp(ex(4), [sym('fulfill'), IO(1)], false, false), gcE([4], [1])));
  fx.rx(deliverOp(ex(0), [...fetchOp('echo')], 3, false));
  assert.deepStrictEqual(fx.take(), []);
});

// ----------------------------------------------------------- shortening

test('SES-FL-3: a flush of a resolver whose promise is already resolved is still answered; a flush turn after the session ended does nothing', () => {
  const fx = setup();
  const p = fx.V.makePromise();
  fx.V.send(fx.S.bootstrap(), [p.resolver]);
  fx.V.resolve(p.resolver, 5n);
  fx.take();
  fx.rx(flushOp(1, 3));
  assert.deepStrictEqual(fx.take(), []);
  fx.run();
  assert.deepStrictEqual(fx.take(), want(deliverOp(ex(3), [sym('fulfill'), IO(2)], false, false), gcE([3], [1])));
  assert.deepStrictEqual(fx.V.settlement(p.promise), { state: 'fulfilled', value: 5n });
  const p2 = fx.V.makePromise();
  fx.V.send(fx.S.bootstrap(), [p2.resolver]);
  fx.rx(flushOp(3, 4));
  fx.S.abort('x');
  fx.run();
  assert.deepStrictEqual(fx.take(), want(deliverOp(ex(0), [IO(3)], false, false), abortOp('x')));
  assert.deepStrictEqual(fx.V.settlement(p2.promise), { state: 'pending' });
});

test('SES-FL-5, SES-FL-2: the response passes End of the target taken in its turn, a broken question as break; its answer gets VOID', () => {
  const fx = setup({ session: { flush: true } });
  const T = fx.openT();
  fx.rxT(start('X', 'X'));
  fx.fixtures.set('fwd', fx.V.makeObject(() => fx.V.send(T.bootstrap(), [sym('y')], { answer: true }) ?? false));
  fx.take();
  fx.rx(deliverOp(ex(0), [...fetchOp('fwd')], 0, false));
  fx.rx(deliverOp(an(0), [], 1, io(1)));
  fx.run();
  assert.deepStrictEqual(fx.take(), want({ T: deliverOp(ex(0), [sym('y')], 0, io(1)) }, Object.freeze({ type: 'op:flush', to: ex(1), confirm: io(1) }), gcE([1], [1])));
  fx.rx(deliverOp(an(1), [sym('m1')], false, false));
  fx.rxT(deliverOp(ex(1), [sym('break'), 'nope'], false, false));
  fx.run();
  assert.deepStrictEqual(fx.take(), want({ T: deliverOp(an(0), [sym('m1')], false, false) }));
  fx.rx(deliverOp(ex(1), [sym('fulfill'), IO(7)], 2, false));
  fx.run();
  fx.rx(listen(0, 8));
  fx.rx(Object.freeze({ type: 'op:listen', to: an(2), resolver: io(9), wantsPartial: false }));
  assert.deepStrictEqual(fx.take(), want(
    deliverOp(ex(7), [sym('break'), 'nope'], false, false), gcE([7], [1]),
    deliverOp(ex(8), [sym('fulfill'), IO(0)], false, false), gcE([8], [1]),
    deliverOp(ex(9), [sym('fulfill'), record(Symbol.for('void'), [])], false, false), gcE([9], [1]),
  ));
});


// --------------------------------------------------------- settlement, release

test('SES-SET-1, SES-SET-2: whenSettled on a pending question registers without op:listen; settlement() is a new frozen object with no effect', () => {
  const fx = setup();
  const q = fx.V.send(fx.S.bootstrap(), [], { answer: true });
  assert.ok(q);
  fx.take();
  const got: Unit.Settlement[] = [];
  fx.V.whenSettled(q, (s) => { got.push(s); });
  assert.deepStrictEqual(fx.take(), []);
  assert.equal(fx.turns.length, 0);
  const s1 = fx.V.settlement(q);
  const s2 = fx.V.settlement(q);
  assert.notEqual(s1, s2);
  assert.ok(Object.isFrozen(s1));
  assert.deepStrictEqual(fx.take(), []);
  assert.equal(fx.turns.length, 0);
  fx.rx(deliverOp(ex(1), [sym('fulfill'), 'v'], false, false));
  fx.run();
  assert.deepStrictEqual(got, [{ state: 'fulfilled', value: 'v' }]);
  assert.ok(Object.isFrozen(got[0]));
  const o = fx.V.makeObject(() => 1n);
  fx.V.whenSettled(o, (s) => { got.push(s); });
  assert.equal(fx.turns.length, 1);
  fx.run();
  assert.deepStrictEqual(got[1], { state: 'fulfilled', value: o });
});

test('SES-REL-1, SES-REL-2, SES-GC-4: releasing a local Ref, position 0, or a Ref already released does nothing', () => {
  const fx = setup();
  const o = fx.V.makeObject(() => 1n);
  fx.V.release(o);
  fx.V.release(o);
  fx.V.send(o, []);
  fx.V.release(fx.S.bootstrap());
  fx.V.send(fx.S.bootstrap(), []);
  const q = fx.V.send(fx.S.bootstrap(), [], { answer: true });
  assert.ok(q);
  fx.V.release(q);
  fx.V.release(q);
  assert.deepStrictEqual(fx.take(), want(deliverOp(ex(0), [], false, false), deliverOp(ex(0), [], 0, io(1)), gcA([0])));
  assert.equal(fx.turns.length, 1);
});

test('SES-GC-6: deltas of one op:gc-exports are checked against the count left by its earlier entries', () => {
  const fx = setup();
  const o = fx.V.makeObject(() => 1n);
  fx.V.send(fx.S.bootstrap(), [o]);
  fx.take();
  fx.rx(gcE([1, 1], [1, 1]));
  assert.deepStrictEqual(fx.take(), want(abortOp('GC_DELTA')));
});

// ------------------------------------------------------------------ faults

test('SES-ERR-3, SES-ERR-2: a faulty operation creates no entry, answer, turn or emission besides op:abort, and leaves other sessions alone', () => {
  const fx = setup();
  const T = fx.openT();
  fx.rxT(start('X', 'X'));
  fx.take();
  const before = fx.events.length;
  fx.rx(deliverOp(ex(0), [IO(3), IO(4)], 0, io(5)));
  fx.rx(deliverOp(ex(0), [IO(6), E(9)], 1, io(7)));
  assert.deepStrictEqual(fx.take(), want(abortOp('UNKNOWN_EXPORT')));
  assert.equal(fx.turns.length, 1);
  assert.deepStrictEqual(fx.events.slice(before), ['enqueue', 'end:UNKNOWN_EXPORT']);
  assert.equal(T.state, 'established');
  fx.rxT(deliverOp(ex(0), [...fetchOp('echo')], false, io(0)));
  fx.run();
  assert.deepStrictEqual(fx.take(), want({ T: deliverOp(ex(0), [sym('fulfill'), IO(1)], false, false) }));
});

test('SES-ERR-4: op:index and op:untag, like op:get, create their answer broken with unsupported operation', () => {
  const fx = setup();
  fx.rx(Object.freeze({ type: 'op:index', receiver: ex(0), index: 0, newAnswerPos: 1 }));
  fx.rx(Object.freeze({ type: 'op:untag', receiver: ex(0), tag: 't', newAnswerPos: 2 }));
  fx.rx(Object.freeze({ type: 'op:listen', to: an(1), resolver: io(3), wantsPartial: false }));
  fx.rx(Object.freeze({ type: 'op:listen', to: an(2), resolver: io(4), wantsPartial: false }));
  fx.rx(Object.freeze({ type: 'op:get', receiver: an(9), fieldName: 'f', newAnswerPos: 5 }));
  assert.deepStrictEqual(fx.take(), want(
    deliverOp(ex(3), [sym('break'), errRec('unsupported operation')], false, false), gcE([3], [1]),
    deliverOp(ex(4), [sym('break'), errRec('unsupported operation')], false, false), gcE([4], [1]),
    abortOp('UNKNOWN_ANSWER'),
  ));
});

// --------------------------------------------------------------- handshake

test('SES-HS-2: the handshake checks run in order: signature, then own key, then expected peer', () => {
  const sameKeyBadSig = ((): Op => {
    const a = start('S', 'P');
    const b = start('P', 'P');
    if (a.type !== 'op:start-session' || b.type !== 'op:start-session') throw new Error('start');
    return Object.freeze({ ...a, acceptableLocationSig: b.acceptableLocationSig });
  })();
  const f1 = setup({ establish: false, session: { expectedPeer: LOCS.X } });
  f1.rx(sameKeyBadSig);
  assert.deepStrictEqual(f1.take(), want(abortOp('BAD_SIGNATURE')));
  const f2 = setup({ establish: false, session: { expectedPeer: LOCS.X } });
  f2.rx(start('S', 'P'));
  assert.deepStrictEqual(f2.take(), want(abortOp('SAME_KEY')));
});

test('SES-HS-6: in the second pass every crossed session that loses is aborted and the next one examined; sessions dialing another peer are not compared', () => {
  const fx = setup({ establish: false, session: { keyPair: kp('X'), expectedPeer: LOCS.P } });
  const O2 = fx.openT({ keyPair: kp('X'), expectedPeer: LOCS.P });
  const other = fx.V.openSession({ keyPair: kp('S'), location: LOCS.S, expectedPeer: LOCS.Y, output: () => { /* ignored */ } });
  const N = fx.V.openSession({ keyPair: kp('S'), location: LOCS.S, output: () => { /* ignored */ } });
  fx.take();
  N.receive(start('P', 'P'));
  assert.deepStrictEqual(fx.take(), want(abortOp('CROSSED_HELLOS'), { T: abortOp('CROSSED_HELLOS') }));
  assert.equal(N.state, 'established');
  assert.equal(O2.endReason, 'CROSSED_HELLOS');
  assert.equal(other.state, 'handshaking');
  assert.deepStrictEqual([...fx.V.sessions], [other, N]);
});

// ------------------------------------------------------------------- ending

test('SES-END-1, SES-END-3, SES-END-4: ending breaks pending questions, import-promises and flush promises in creation order before onEnd', () => {
  const order: string[] = [];
  let V: Unit.Vat | undefined;
  let q1: Unit.Ref | undefined;
  const fx = setup({ session: { onEnd: (r) => { order.push(`onEnd:${r}:${V && q1 ? V.settlement(q1).state : '?'}`); } } });
  V = fx.V;
  const kept = keeper(fx);
  q1 = fx.V.send(fx.S.bootstrap(), [], { answer: true });
  fx.rx(deliverOp(ex(0), [...fetchOp('keep')], 0, false));
  fx.rx(deliverOp(an(0), [IP(5)], false, false));
  fx.run();
  const ip5 = kept[0]?.[0];
  const q2 = fx.V.send(fx.S.bootstrap(), [], { answer: true });
  const released = fx.V.send(fx.S.bootstrap(), [], { answer: true });
  assert.ok(q1 && q2 && released && isRef(ip5));
  fx.V.release(released);
  for (const [name, r] of [['q2', q2], ['ip5', ip5], ['released', released], ['q1', q1]] as const) {
    if (name === 'released') continue;
    fx.V.whenSettled(r, (s) => { order.push(`${name}:${s.state}`); });
  }
  fx.take();
  fx.S.disconnected();
  assert.deepStrictEqual(fx.take(), []);
  fx.run();
  assert.deepStrictEqual(order, ['onEnd:disconnected:broken', 'q1:broken', 'ip5:broken', 'q2:broken']);
  assert.deepStrictEqual(fx.V.settlement(q1), { state: 'broken', reason: err('disconnected') });
});

// --------------------------------------------------------------------- hooks

test('SES-HOOK-1: the export hook is called once per occurrence in walk order, not at all when a later Ref is not passable, and not after it declines', () => {
  const calls: string[] = [];
  let answer: 'give' | 'decline' = 'give';
  const fx = setup({ vat: { exportHook: (ref, from, to) => { calls.push(`${ref.type}:${from === to ? 'same' : 'other'}`); return answer === 'give' ? giveDesc(calls.length) : undefined; } } });
  const T = fx.openT();
  fx.rxT(start('X', 'X'));
  const tb = T.bootstrap();
  const o = fx.V.makeObject(() => 1n);
  fx.take();
  fx.V.send(fx.S.bootstrap(), [tb, o, [tb]]);
  assert.deepStrictEqual(calls, ['import-object:other', 'import-object:other']);
  assert.deepStrictEqual(fx.take(), want(deliverOp(ex(0), [GIVE_N(1), IO(1), [GIVE_N(2)]], false, false)));
  answer = 'decline';
  fx.V.send(fx.S.bootstrap(), [tb, tb]);
  assert.equal(calls.length, 3);
  const U = fx.V.openSession({ keyPair: kp('S'), location: LOCS.S, output: () => { /* ignored */ } });
  U.receive(start('Y', 'Y'));
  const ub = U.bootstrap();
  U.abort('gone');
  answer = 'give';
  const a = fx.V.send(fx.S.bootstrap(), [tb, ub], { answer: true });
  assert.equal(calls.length, 3);
  assert.deepStrictEqual(settled(fx.V, a), { state: 'broken', reason: err('unpassable value') });
  assert.deepStrictEqual(fx.take(), []);
});

const GIVE_N = (n: number): ReturnType<typeof record> => descToSyrup(giveDesc(n));

test('SES-HOOK-2: the import hook gets the typed handoff descriptor and its session; its Value replaces the descriptor, undefined keeps it', () => {
  const seen: string[] = [];
  let reply: Unit.Value | undefined = 'replaced';
  const fx = setup({ vat: { importHook: (d, s) => { seen.push(`${d.type}:${s === fx.S ? 'S' : '?'}`); return reply; } } });
  const kept = keeper(fx);
  fx.rx(deliverOp(ex(0), [...fetchOp('keep')], 0, false));
  fx.rx(deliverOp(an(0), [GIVE_SYRUP, [GIVE_SYRUP]], false, false));
  fx.run();
  reply = undefined;
  fx.rx(deliverOp(an(0), [GIVE_SYRUP], false, false));
  fx.run();
  assert.deepStrictEqual(seen, ['desc:handoff-give:S', 'desc:handoff-give:S', 'desc:handoff-give:S']);
  assert.deepStrictEqual(kept[0], ['replaced', ['replaced']]);
  const d = kept[1]?.[0];
  assert.ok(typeof d === 'object' && d !== null && 'type' in d && d.type === 'desc:handoff-give');
});
