// Requirements the vector rows touch only in part: the surface (SES-API-*),
// turns (SES-TURN-1), routing to a released reference (SES-RTE-1), promise
// resolution order (SES-PRM-1, SES-PRM-4), send copies (SES-SND-1),
// settlement (SES-SET-1, SES-SET-2), the hooks (SES-HOOK-1, SES-HOOK-2),
// ending (SES-END-1, SES-END-3, SES-API-2) and output (SES-OUT-1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { descToSyrup, descFromSyrup } from '../../messages/index.ts';
import { createVat, Ref, SessionError, MAX_VALUE_DEPTH } from '../index.ts';
import type { Value, ValueList, Session, Settlement, HandoffDesc } from '../index.ts';
import { Rig, established, kp, loc, startOf, LOC_S, SEED_S, SEED_P, SEED_X, sym, err, E, IO, IP, deliver, gcE, abortOp } from './fixtures.ts';
import { buildStartSession } from '../../messages/index.ts';

const calls: string[] = [];
const spy = (name: string) => (): undefined => { calls.push(name); return undefined; };

test('SES-API-1: createVat calls no option; openSession emits this side\'s start once (none when accepted) and calls nothing else', () => {
  calls.length = 0;
  const V = createVat({ enqueue: spy('enqueue'), exportHook: spy('exportHook'), importHook: spy('importHook'), maxValueDepth: 5 });
  assert.equal(calls.join(), "");
  assert.deepStrictEqual(V.sessions, []);
  const out: unknown[] = [];
  const common = {
    keyPair: kp(SEED_S), location: LOC_S, fetch: spy('fetch'), bootstrapMethods: (): Value => { calls.push('bootstrapMethods'); return true; },
    onEstablished: spy('onEstablished'), onEnd: spy('onEnd'),
  };
  const S = V.openSession({ ...common, output: (op) => { out.push(op); } });
  assert.deepStrictEqual(out, [buildStartSession(kp(SEED_S).privateKey, LOC_S)]);
  assert.equal(S.state, 'handshaking');
  const out2: unknown[] = [];
  const T = V.openSession({ ...common, accepted: true, expectedPeer: loc('peer-p'), output: (op) => { out2.push(op); } });
  assert.deepStrictEqual(out2, []);
  assert.equal(T.state, 'handshaking');
  assert.equal(calls.join(), "");
  assert.notEqual(S, T);
});

test('SES-API-2, SES-END-1: sessionId, peerPublicKey and peerLocation are set at establishment and kept after the end; endReason only at the end', () => {
  const rig = new Rig();
  const S = rig.open({ keyPair: kp(SEED_S), location: LOC_S });
  assert.equal(S.endReason, undefined);
  S.receive(startOf(SEED_P, loc('peer-p'), 'Pplain'));
  const id = S.sessionId; const pk = S.peerPublicKey; const pl = S.peerLocation;
  assert.ok(id !== undefined && pk !== undefined && pl !== undefined);
  assert.equal(S.endReason, undefined);
  assert.deepStrictEqual(pk, kp(SEED_P).publicKey);
  S.abort('done');
  assert.equal(S.state, 'ended');
  assert.equal(S.endReason, 'done');
  assert.deepStrictEqual(S.sessionId, id);
  assert.deepStrictEqual(S.peerPublicKey, pk);
  assert.deepStrictEqual(S.peerLocation, pl);
  // a session that ends while handshaking keeps them undefined
  const H = rig.open({ keyPair: kp(SEED_S), location: LOC_S });
  H.disconnected();
  assert.equal(H.endReason, 'disconnected');
  assert.equal(H.sessionId, undefined); assert.equal(H.peerPublicKey, undefined); assert.equal(H.peerLocation, undefined);
});

test('SES-API-3: bootstrap() is NOT_ESTABLISHED while handshaking and ENDED once ended; the other methods are callable in every state', () => {
  const rig = new Rig();
  const S = rig.open({ keyPair: kp(SEED_S), location: LOC_S });
  assert.throws(() => S.bootstrap(), (e: unknown) => e instanceof SessionError && e.code === 'NOT_ESTABLISHED');
  S.receive(startOf(SEED_P, loc('peer-p'), 'Pplain'));
  const b = S.bootstrap();
  assert.equal(b.type, 'import-object');
  assert.equal(S.bootstrap(), b);
  S.disconnected();
  assert.throws(() => S.bootstrap(), (e: unknown) => e instanceof SessionError && e.code === 'ENDED');
  assert.doesNotThrow(() => { S.receive(abortOp('x')); S.receiveInvalid(1); S.abort('y'); S.disconnected(); rig.vat.release(b); rig.vat.settlement(rig.vat.makeObject(() => 1n)); });
});

test('SES-API-5: new SessionError(code, message) is an Error named SessionError with that code and message', () => {
  for (const code of ['NOT_ESTABLISHED', 'ENDED', 'FOREIGN_REF', 'RELEASED', 'NOT_RESOLVER', 'TOO_DEEP'] as const) {
    const e = new SessionError(code, 'msg ' + code);
    assert.ok(e instanceof Error && e instanceof SessionError);
    assert.equal(e.name, 'SessionError');
    assert.equal(e.code, code);
    assert.equal(e.message, 'msg ' + code);
  }
  assert.equal(MAX_VALUE_DEPTH, 1000);
});

test('SES-API-6, SES-API-4: makeObject and makePromise return new Refs of their types; makePromise a new frozen pair; Refs are compared by identity', () => {
  const V = createVat({ enqueue: () => {} });
  const o1 = V.makeObject(() => 1n); const o2 = V.makeObject(() => 1n);
  assert.ok(o1 instanceof Ref && o1.type === 'object' && o1 !== o2);
  const p = V.makePromise(); const p2 = V.makePromise();
  assert.ok(Object.isFrozen(p) && p !== p2);
  assert.equal(p.promise.type, 'promise'); assert.equal(p.resolver.type, 'resolver');
  assert.notEqual(p.promise, p2.promise);
  assert.deepStrictEqual(V.settlement(p.promise), { state: 'pending' });
  V.resolve(p.resolver, 'v');
  assert.deepStrictEqual(V.settlement(p.promise), { state: 'fulfilled', value: 'v' });
  assert.deepStrictEqual(V.settlement(p2.promise), { state: 'pending' });
  assert.throws(() => { V.resolve(o1, 1n); }, (e: unknown) => e instanceof SessionError && e.code === 'NOT_RESOLVER');
  assert.throws(() => { V.breakPromise(p.promise, 1n); }, (e: unknown) => e instanceof SessionError && e.code === 'NOT_RESOLVER');
});

test('SES-API-8: vat.sessions is a new frozen array of the sessions not ended, in the order opened', () => {
  const rig = new Rig();
  const a = rig.open({ keyPair: kp(SEED_S), location: LOC_S });
  const b = rig.open({ keyPair: kp(SEED_S), location: LOC_S });
  const c = rig.open({ keyPair: kp(SEED_S), location: LOC_S });
  const s1 = rig.vat.sessions; const s2 = rig.vat.sessions;
  assert.notEqual(s1, s2);
  assert.ok(Object.isFrozen(s1));
  assert.deepStrictEqual([...s1], [a, b, c]);
  b.abort('x');
  assert.deepStrictEqual([...rig.vat.sessions], [a, c]);
  assert.deepStrictEqual([...s1], [a, b, c], 'an earlier array is not changed');
});

test('SES-TURN-1, SES-OBJ-1: the vat never runs a turn itself: enqueue receives one turn per delivery, in creation order; handlers run only when the embedder runs them', () => {
  const rig = new Rig();
  const V = rig.vat;
  const log: string[] = [];
  const o = V.makeObject((args) => { log.push(String(args[0])); return true; });
  V.send(o, ['a']); V.send(o, ['b']); V.send(o, ['c'], { answer: true });
  assert.equal(rig.turns.length, 3);
  assert.deepStrictEqual(log, []);
  const t = rig.turns;
  rig.turns = [];
  t[2]?.(); t[0]?.(); t[1]?.();
  assert.deepStrictEqual(log, ['c', 'a', 'b'], 'a turn run in another order still performs its delivery');
});

test('SES-PRM-1, SES-PRM-4, SES-SET-1: resolving routes the queue in order before notifying callbacks; a later resolution does nothing; End follows a chain', () => {
  const rig = new Rig();
  const V = rig.vat;
  const log: string[] = [];
  const o = V.makeObject((args) => { log.push('deliver ' + String(args[0])); return String(args[0]); });
  const p1 = V.makePromise(); const p2 = V.makePromise(); const p3 = V.makePromise();
  V.send(p1.promise, ['m1']);
  const a2 = V.send(p1.promise, ['m2'], { answer: true });
  V.whenSettled(p1.promise, (s) => { log.push('settled ' + s.state); });
  V.send(p1.promise, ['m3']);
  assert.equal(rig.turns.length, 0, 'messages wait at a pending promise; a callback on a pending promise is registered');
  V.resolve(p1.resolver, p2.promise);
  assert.equal(rig.turns.length, 0, 'End is still pending');
  V.resolve(p2.resolver, p3.promise);
  V.resolve(p3.resolver, o);
  V.resolve(p3.resolver, 9n);
  V.breakPromise(p1.resolver, 1n);
  rig.run();
  assert.deepStrictEqual(log, ['deliver m1', 'deliver m2', 'deliver m3', 'settled fulfilled']);
  assert.ok(a2 !== undefined);
  assert.deepStrictEqual(V.settlement(a2), { state: 'fulfilled', value: 'm2' });
  const s = V.settlement(p1.promise);
  assert.ok(s.state === 'fulfilled' && s.value === o);
  // a chain of a thousand promises
  let head = V.makePromise();
  const first = head.promise;
  for (let i = 0; i < 1000; i++) { const n = V.makePromise(); V.resolve(head.resolver, n.promise); head = n; }
  V.resolve(head.resolver, o);
  const s2 = V.settlement(first);
  assert.ok(s2.state === 'fulfilled' && s2.value === o);
});

test('SES-SND-1: send copies the argument list: a later change to the caller\'s array is not seen; the copy is frozen', () => {
  const rig = new Rig();
  let seen: ValueList | undefined;
  const o = rig.vat.makeObject((args) => { seen = args; return true; });
  const args: Value[] = ['a', 'b'];
  assert.equal(rig.vat.send(o, args), undefined);
  args[0] = 'changed'; args.push('more');
  rig.run();
  assert.deepStrictEqual(seen, ['a', 'b']);
  assert.ok(Object.isFrozen(seen));
});

test('SES-SET-1, SES-SET-2: settlement is a new frozen object with no effect; a callback gets the settlement taken when its turn is enqueued', () => {
  const rig = new Rig();
  const V = rig.vat;
  const p = V.makePromise();
  const s1 = V.settlement(p.promise); const s2 = V.settlement(p.promise);
  assert.ok(Object.isFrozen(s1) && s1 !== s2);
  assert.equal(rig.turns.length, 0);
  const got: Settlement[] = [];
  V.resolve(p.resolver, 1n);
  V.whenSettled(p.promise, (s) => { got.push(s); });
  assert.equal(rig.turns.length, 1, 'a settled Ref: one settlement-callback turn');
  rig.run();
  assert.deepStrictEqual(got, [{ state: 'fulfilled', value: 1n }]);
  const b = V.makePromise();
  V.whenSettled(b.promise, (s) => { got.push(s); });
  V.breakPromise(b.resolver, sym('no'));
  rig.run();
  assert.deepStrictEqual(got[1], { state: 'broken', reason: sym('no') });
  const o = V.makeObject(() => 1n);
  assert.deepStrictEqual(V.settlement(o), { state: 'fulfilled', value: o });
  assert.deepStrictEqual(V.settlement(p.resolver), { state: 'fulfilled', value: p.resolver });
});

test('SES-RTE-1, SES-EXP-3: a message routed to a released import (through a promise) has its answer broken with released reference', () => {
  let kept: Value | undefined;
  const { rig, S } = established({ bootstrapMethods: (args) => { kept = args[1]; return true; } });
  const V = rig.vat;
  S.receive(deliver(E(0), [sym('k'), IO(4)], false, false));
  rig.run();
  assert.ok(kept instanceof Ref);
  const p = V.makePromise();
  V.resolve(p.resolver, kept);
  V.release(kept);
  assert.deepStrictEqual(rig.take().map((e) => e.op), [gcE([4], [1])]);
  const a = V.send(p.promise, ['m'], { answer: true });
  assert.ok(a !== undefined);
  assert.deepStrictEqual(V.settlement(a), { state: 'broken', reason: err('released reference') });
  assert.deepStrictEqual(rig.take(), []);
});

test('SES-HOOK-1, SES-EXP-3: the export hook is called once per occurrence of a live Ref of another session, in walk order, and not after one returns undefined; a dead one calls none', () => {
  const hookCalls: [Ref, Session, Session][] = [];
  let answer: (n: number) => HandoffDesc | undefined = () => undefined;
  const rig = new Rig({ exportHook: (ref, from, to) => { hookCalls.push([ref, from, to]); return answer(hookCalls.length); } });
  const V = rig.vat;
  const kept: Value[] = [];
  const keep = (args: ValueList): Value => { kept.push(...args.slice(1)); return true; };
  const S = rig.open({ keyPair: kp(SEED_S), location: LOC_S, bootstrapMethods: keep });
  S.receive(startOf(SEED_P, loc('peer-p'), 'Pplain'));
  const T = rig.open({ keyPair: kp(SEED_S), location: LOC_S, bootstrapMethods: keep });
  T.receive(startOf(SEED_X, loc('peer-x'), 'X'));
  T.receive(deliver(E(0), [sym('k'), IO(1), IO(3)], false, false));
  rig.run(); rig.take();
  const [r1, r3] = kept;
  assert.ok(r1 instanceof Ref && r3 instanceof Ref);
  const give = descFromSyrup(descToSyrup({ type: 'desc:handoff-give', receiverKey: kp(SEED_P).publicKey, exporterLocation: loc('peer-x'), session: new Uint8Array(32), gifterSide: new Uint8Array(32), giftId: new Uint8Array([7]) }));
  const giveDesc: HandoffDesc | undefined = give.type === 'desc:handoff-give' ? give : undefined;
  // undefined at the first occurrence: no call for the second, nothing sent
  V.send(S.bootstrap(), [r1, 'x', [r3]]);
  assert.equal(hookCalls.length, 1);
  assert.ok(hookCalls[0]?.[0] === r1 && hookCalls[0][1] === T && hookCalls[0][2] === S);
  assert.deepStrictEqual(rig.take(), []);
  // a descriptor each time: two calls in walk order, the descriptors written in place, local Refs allocated
  hookCalls.length = 0;
  answer = () => giveDesc;
  const o = V.makeObject(() => 1n);
  V.send(S.bootstrap(), [o, r3, [r1], o]);
  assert.deepStrictEqual(hookCalls.map((c) => c[0]), [r3, r1]);
  const G = descToSyrup(give);
  assert.deepStrictEqual(rig.take().map((e) => e.op), [deliver(E(0), [IO(1), G, [G], IO(1)], false, false)]);
  // a Ref of an ended session (not marked released): unpassable, and no hook call at all, even for the live one before it
  const U = rig.open({ keyPair: kp(SEED_S), location: LOC_S, bootstrapMethods: keep });
  U.receive(startOf(9, loc('peer-u'), 'U'));
  U.receive(deliver(E(0), [sym('k'), IO(2)], false, false));
  rig.run();
  const rU = kept[2];
  assert.ok(rU instanceof Ref);
  U.abort('x');
  rig.take();
  hookCalls.length = 0;
  const a = V.send(S.bootstrap(), [r1, rU], { answer: true });
  assert.equal(hookCalls.length, 0);
  assert.ok(a !== undefined);
  assert.deepStrictEqual(V.settlement(a), { state: 'broken', reason: err('unpassable value') });
});

test('SES-HOOK-2, SES-VAL-2: the import hook is called for each handoff descriptor in walk order with the receiving session; undefined keeps the typed descriptor', () => {
  const seen: [HandoffDesc, Session][] = [];
  let reply: Value | undefined;
  let got: ValueList | undefined;
  const { rig, S } = established({ bootstrapMethods: (args) => { got = args; return true; } }, { importHook: (d, s) => { seen.push([d, s]); return reply; } });
  const g = (n: number): HandoffDesc => {
    const d = descFromSyrup(descToSyrup({ type: 'desc:handoff-give', receiverKey: kp(SEED_P).publicKey, exporterLocation: loc('peer-x'), session: new Uint8Array(32), gifterSide: new Uint8Array(32), giftId: new Uint8Array([n]) }));
    if (d.type !== 'desc:handoff-give') throw new Error('give');
    return d;
  };
  S.receive(deliver(E(0), [sym('m'), descToSyrup(g(1)), [descToSyrup(g(2))]], false, false));
  rig.run();
  assert.deepStrictEqual(seen.map((x) => x[0]), [g(1), g(2)]);
  assert.ok(seen.every((x) => x[1] === S));
  assert.deepStrictEqual(got, [sym('m'), g(1), [g(2)]]);
  reply = 'replaced';
  S.receive(deliver(E(0), [sym('m'), descToSyrup(g(3))], false, false));
  rig.run();
  assert.deepStrictEqual(got, [sym('m'), 'replaced']);
});

test('SES-END-1, SES-END-3, SES-END-4, SES-OUT-1: ending breaks the session\'s pending questions and import-promises in creation order, before onEnd, leaving other promises and sessions alone', () => {
  const order: string[] = [];
  let kept: Value | undefined;
  const rig = new Rig();
  const V = rig.vat;
  const S = rig.open({ keyPair: kp(SEED_S), location: LOC_S, bootstrapMethods: (args) => { kept = args[1]; return true; }, onEnd: (r) => { order.push('onEnd ' + r + ' ' + String(V.sessions.length)); } });
  S.receive(startOf(SEED_P, loc('peer-p'), 'Pplain'));
  const T = rig.open({ keyPair: kp(SEED_S), location: LOC_S });
  T.receive(startOf(SEED_X, loc('peer-x'), 'X'));
  const q1 = V.send(S.bootstrap(), [], { answer: true });
  S.receive(deliver(E(0), [sym('k'), IP(5)], false, false));
  rig.run();
  const q2 = V.send(S.bootstrap(), [], { answer: true });
  const qT = V.send(T.bootstrap(), [], { answer: true });
  const local = V.makePromise();
  assert.ok(q1 !== undefined && q2 !== undefined && qT !== undefined && kept instanceof Ref);
  const ip = kept;
  for (const [name, r] of [['q1', q1], ['ip', ip], ['q2', q2], ['qT', qT], ['local', local.promise]] as const) V.whenSettled(r, () => { order.push(name); });
  rig.take();
  S.receive(abortOp('bye'));
  assert.deepStrictEqual(order, ['onEnd bye 1']);
  rig.run();
  assert.deepStrictEqual(order, ['onEnd bye 1', 'q1', 'ip', 'q2']);
  for (const r of [q1, ip, q2]) assert.deepStrictEqual(V.settlement(r), { state: 'broken', reason: err('bye') });
  assert.deepStrictEqual(V.settlement(qT), { state: 'pending' });
  assert.deepStrictEqual(V.settlement(local.promise), { state: 'pending' });
  assert.equal(T.state, 'established');
  assert.deepStrictEqual(rig.take(), []);
});
