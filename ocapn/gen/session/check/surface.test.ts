// Checks of the surface, the handshake, ending and faults that the vector rows
// do not pin (spec/nodes/session.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicId, sessionId } from '../../crypto/index.ts';
import { samePeer, peerLocator } from '../../locators/index.ts';
import { opToSyrup } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import { createSession, SessionError, MAX_VALUE_DEPTH } from '../index.ts';
import type { SessionErrorCode, Session } from '../index.ts';
import {
  setup, established, START_S, START_P, START_X, LOC_S, LOC_P, LOC_X, kp, SEED_S, SEED_P, SEED_X,
  deliver, listen, gcE, gcA, abortOp, dE, dA, dIO, dIP, sym, bytes, err, VOID, record, symbol,
  assertThrowsCode, aborts, fetchExport, refAt, IP, nestedLists as nested,
} from './helpers.ts';

const ALL_CODES: readonly SessionErrorCode[] = ['NOT_ESTABLISHED', 'ENDED', 'FOREIGN_REF', 'RELEASED', 'NOT_RESOLVER', 'TOO_DEEP'];

test('SES-API-1: createSession outputs its op:start-session once and calls no other option', () => {
  const calls: string[] = [];
  const out: Op[] = [];
  const S = createSession({
    keyPair: kp(SEED_S), location: LOC_S,
    output: (op) => { out.push(op); calls.push('output'); },
    enqueue: () => { calls.push('enqueue'); },
    fetch: () => { calls.push('fetch'); return undefined; },
    bootstrapMethods: () => { calls.push('bootstrapMethods'); return true; },
    onEnd: () => { calls.push('onEnd'); },
    expectedPeer: LOC_P,
  });
  assert.deepEqual(calls, ['output']);
  assert.deepStrictEqual(out, [START_S]);
  assert.equal(S.state, 'handshaking');
});

test('SES-API-1: two sessions each output their own start, and creation returns a new Session', () => {
  const outA: Op[] = [];
  const outB: Op[] = [];
  const a = createSession({ keyPair: kp(SEED_S), location: LOC_S, output: (op) => { outA.push(op); }, enqueue: () => {} });
  const b = createSession({ keyPair: kp(SEED_X), location: LOC_X, output: (op) => { outB.push(op); }, enqueue: () => {} });
  assert.notEqual(a, b);
  assert.deepStrictEqual(outA, [START_S]);
  assert.equal(outB.length, 1);
  assert.equal(outB[0]?.type, 'op:start-session');
});

test('SES-API-2, SES-HS-3: identity fields are undefined until established, then set, and kept after the end', () => {
  const h = setup();
  const S = h.S;
  assert.equal(S.sessionId, undefined);
  assert.equal(S.peerPublicKey, undefined);
  assert.equal(S.peerLocation, undefined);
  assert.equal(S.endReason, undefined);
  h.rx(START_P);
  assert.equal(S.state, 'established');
  const sid = sessionId(publicId(kp(SEED_S).publicKey), publicId(START_P.sessionPubkey));
  assert.deepEqual(S.sessionId !== undefined ? [...S.sessionId] : undefined, [...sid]);
  assert.deepEqual(S.peerPublicKey !== undefined ? [...S.peerPublicKey] : undefined, [...kp(SEED_P).publicKey]);
  assert.ok(S.peerLocation !== undefined && samePeer(S.peerLocation, LOC_P));
  assert.equal(S.endReason, undefined);
  S.abort('done');
  assert.equal(S.state, 'ended');
  assert.equal(S.endReason, 'done');
  assert.deepEqual(S.sessionId !== undefined ? [...S.sessionId] : undefined, [...sid]);
  assert.deepEqual(S.peerPublicKey !== undefined ? [...S.peerPublicKey] : undefined, [...kp(SEED_P).publicKey]);
  assert.ok(S.peerLocation !== undefined && samePeer(S.peerLocation, LOC_P));
});

test('SES-API-2, SES-HS-4: a session ended while handshaking keeps them undefined and stays ended', () => {
  const h = setup();
  h.rx(abortOp('bye'));
  assert.equal(h.S.state, 'ended');
  assert.equal(h.S.endReason, 'bye');
  h.rx(START_P);
  assert.equal(h.S.state, 'ended');
  assert.equal(h.S.sessionId, undefined);
  assert.equal(h.S.peerPublicKey, undefined);
  assert.equal(h.S.peerLocation, undefined);
});

test('SES-API-3, SES-API-7: in handshaking send and bootstrap throw NOT_ESTABLISHED before any other check', () => {
  const h = setup();
  const other = setup();
  const foreign = other.S.makeObject(() => 1n);
  assertThrowsCode(() => h.S.bootstrap(), 'NOT_ESTABLISHED');
  assertThrowsCode(() => h.S.send(foreign, []), 'NOT_ESTABLISHED', 'foreign target');
  assertThrowsCode(() => h.S.send(h.S.makeObject(() => 1n), [foreign], { answer: true }), 'NOT_ESTABLISHED', 'foreign arg');
  assert.deepStrictEqual(h.take(), [START_S]);
});

test('SES-API-3, SES-API-7: in ended send and bootstrap throw ENDED before any other check', () => {
  const h = established();
  const other = setup();
  const foreign = other.S.makeObject(() => 1n);
  const q = h.S.send(h.S.bootstrap(), [], { answer: true });
  assert.ok(q);
  h.S.release(q);
  h.S.abort('x');
  h.take();
  assertThrowsCode(() => h.S.bootstrap(), 'ENDED');
  assertThrowsCode(() => h.S.send(foreign, []), 'ENDED', 'foreign target');
  assertThrowsCode(() => h.S.send(q, []), 'ENDED', 'released target');
  assertThrowsCode(() => h.S.send(h.S.makeObject(() => 1n), [foreign]), 'ENDED', 'foreign arg');
  assert.deepStrictEqual(h.take(), []);
});

function exerciseOtherMethods(h: ReturnType<typeof setup>): void {
  const S = h.S;
  const o = S.makeObject(() => 1n);
  assert.equal(o.type, 'object');
  const p = S.makePromise();
  assert.deepEqual(S.settlement(p.promise), { state: 'pending' });
  S.resolve(p.resolver, 5n);
  assert.deepEqual(S.settlement(p.promise), { state: 'fulfilled', value: 5n });
  const p2 = S.makePromise();
  S.breakPromise(p2.resolver, 'no');
  assert.deepEqual(S.settlement(p2.promise), { state: 'broken', reason: 'no' });
  S.whenSettled(p.promise, h.rec('p'));
  assert.equal(h.TURNS.length, 1);
  h.run();
  assert.deepEqual(h.SETTLED.at(-1), ['p', { state: 'fulfilled', value: 5n }]);
  S.release(o);
  S.release(p.promise);
  S.release(p.resolver);
  assert.deepEqual(S.settlement(o), { state: 'fulfilled', value: o });
}

test('SES-API-3, SES-HS-1: every other method works while handshaking and emits nothing', () => {
  const h = setup();
  h.take();
  exerciseOtherMethods(h);
  assert.deepStrictEqual(h.take(), []);
  assert.equal(h.S.state, 'handshaking');
});

test('SES-API-3, SES-END-5: every other method works after the end and emits nothing', () => {
  const h = established();
  h.S.abort('gone');
  h.take();
  exerciseOtherMethods(h);
  assert.deepStrictEqual(h.take(), []);
});

test('SES-API-4, SES-API-7: a Ref of another session throws FOREIGN_REF as target, resolver, ref or inside a value', () => {
  const h = established();
  const other = established();
  const S = h.S;
  const fo = other.S.makeObject(() => 1n);
  const fp = other.S.makePromise();
  const mine = S.makeObject(() => 1n);
  const myP = S.makePromise();
  assertThrowsCode(() => S.send(fo, []), 'FOREIGN_REF', 'send target');
  assertThrowsCode(() => S.send(other.S.bootstrap(), []), 'FOREIGN_REF', 'send to the other bootstrap import');
  assertThrowsCode(() => S.send(mine, [fo]), 'FOREIGN_REF', 'send arg');
  assertThrowsCode(() => S.send(mine, [[1n, [fp.promise]]]), 'FOREIGN_REF', 'nested list');
  assertThrowsCode(() => S.send(mine, [{ kind: 'struct', entries: [['k', fo]] }]), 'FOREIGN_REF', 'struct value');
  assertThrowsCode(() => S.send(mine, [{ kind: 'struct', entries: [[fo, 'v']] }]), 'FOREIGN_REF', 'struct key');
  assertThrowsCode(() => S.send(mine, [{ kind: 'record', label: sym('r'), fields: [fo] }]), 'FOREIGN_REF', 'record field');
  assertThrowsCode(() => S.resolve(fp.resolver, 1n), 'FOREIGN_REF', 'resolve resolver');
  assertThrowsCode(() => S.resolve(myP.resolver, [fo]), 'FOREIGN_REF', 'resolve value');
  assertThrowsCode(() => S.breakPromise(fp.resolver, 1n), 'FOREIGN_REF', 'break resolver');
  assertThrowsCode(() => S.breakPromise(myP.resolver, fo), 'FOREIGN_REF', 'break reason');
  assertThrowsCode(() => S.whenSettled(fp.promise, () => {}), 'FOREIGN_REF', 'whenSettled');
  assertThrowsCode(() => S.settlement(fo), 'FOREIGN_REF', 'settlement');
  assertThrowsCode(() => S.release(fo), 'FOREIGN_REF', 'release');
  assert.deepStrictEqual(S.settlement(myP.promise), { state: 'pending' });
  assert.deepStrictEqual(h.take(), []);
  assert.equal(h.TURNS.length, 0);
});

test('SES-API-5: new SessionError(code, message) is an Error with name, code and message', () => {
  for (const code of ALL_CODES) {
    const e = new SessionError(code, `m-${code}`);
    assert.ok(e instanceof Error);
    assert.ok(e instanceof SessionError);
    assert.equal(e.name, 'SessionError');
    assert.equal(e.code, code);
    assert.equal(e.message, `m-${code}`);
  }
});

test('SES-API-5, SES-API-3: errors thrown by the session are SessionErrors', () => {
  const h = setup();
  try {
    h.S.bootstrap();
    assert.fail('no throw');
  } catch (e) {
    assert.ok(e instanceof SessionError);
    assert.ok(e instanceof Error);
    assert.equal(e.name, 'SessionError');
    assert.equal(e.code, 'NOT_ESTABLISHED');
  }
});

test('SES-API-6: makeObject and makePromise return new Refs of the right types; the resolver resolves its promise', () => {
  const h = established();
  const S = h.S;
  const a = S.makeObject(() => 1n);
  const b = S.makeObject(() => 1n);
  assert.equal(a.type, 'object');
  assert.notEqual(a, b);
  const p = S.makePromise();
  const q = S.makePromise();
  assert.ok(Object.isFrozen(p));
  assert.equal(p.promise.type, 'promise');
  assert.equal(p.resolver.type, 'resolver');
  assert.notEqual(p.promise, q.promise);
  assert.notEqual(p.resolver, q.resolver);
  assert.notEqual(p.promise, p.resolver);
  assert.deepStrictEqual(S.settlement(p.promise), { state: 'pending' });
  S.resolve(p.resolver, 'v');
  assert.deepStrictEqual(S.settlement(p.promise), { state: 'fulfilled', value: 'v' });
  assert.deepStrictEqual(S.settlement(q.promise), { state: 'pending' });
});

test('SES-API-7: resolve and breakPromise check FOREIGN_REF, then RELEASED, then NOT_RESOLVER, then the value', () => {
  const h = established();
  const other = established();
  const S = h.S;
  const q = S.send(S.bootstrap(), [], { answer: true });
  assert.ok(q);
  S.release(q);
  h.take();
  const fo = other.S.makeObject(() => 1n);
  const obj = S.makeObject(() => 1n);
  const p = S.makePromise();
  assertThrowsCode(() => S.resolve(fo, [fo]), 'FOREIGN_REF', 'foreign object');
  assertThrowsCode(() => S.resolve(q, [fo]), 'RELEASED', 'released question');
  assertThrowsCode(() => S.breakPromise(q, [fo]), 'RELEASED', 'released question (break)');
  assertThrowsCode(() => S.resolve(obj, [fo]), 'NOT_RESOLVER', 'object');
  assertThrowsCode(() => S.resolve(p.promise, 1n), 'NOT_RESOLVER', 'promise');
  assertThrowsCode(() => S.breakPromise(S.bootstrap(), 1n), 'NOT_RESOLVER', 'import');
  assertThrowsCode(() => S.resolve(S.makePromise().promise, 1n), 'NOT_RESOLVER', 'fresh promise');
  assertThrowsCode(() => S.resolve(p.resolver, [q]), 'RELEASED', 'released in value');
  assertThrowsCode(() => S.resolve(p.resolver, [nested(MAX_VALUE_DEPTH + 1)]), 'TOO_DEEP', 'deep value');
  assertThrowsCode(() => S.breakPromise(p.resolver, nested(MAX_VALUE_DEPTH + 1)), 'TOO_DEEP', 'deep reason');
  assert.deepStrictEqual(S.settlement(p.promise), { state: 'pending' });
  assert.deepStrictEqual(h.take(), []);
});


test('SES-API-7, SES-VAL-1: the value walk is depth-first pre-order and TOO_DEEP comes after the walk', () => {
  const h = established();
  const other = established();
  const S = h.S;
  const q = S.send(S.bootstrap(), [], { answer: true });
  assert.ok(q);
  S.release(q);
  const fo = other.S.makeObject(() => 1n);
  const t = S.makeObject(() => 1n);
  h.take();
  assertThrowsCode(() => S.send(t, [q, fo]), 'RELEASED', '[released, foreign]');
  assertThrowsCode(() => S.send(t, [fo, q]), 'FOREIGN_REF', '[foreign, released]');
  assertThrowsCode(() => S.send(t, [[q], fo]), 'RELEASED', '[[released], foreign]');
  assertThrowsCode(() => S.send(t, [[[fo]], q]), 'FOREIGN_REF', '[[[foreign]], released]');
  assertThrowsCode(() => S.send(t, [nested(MAX_VALUE_DEPTH + 5), fo]), 'FOREIGN_REF', '[deep, foreign]');
  assertThrowsCode(() => S.send(t, [fo, nested(MAX_VALUE_DEPTH + 5)]), 'FOREIGN_REF', '[foreign, deep]');
  assertThrowsCode(() => S.send(t, [nested(MAX_VALUE_DEPTH + 5), q]), 'RELEASED', '[deep, released]');
  assertThrowsCode(() => S.send(t, [nested(MAX_VALUE_DEPTH + 5)]), 'TOO_DEEP', 'deep');
  assert.equal(h.TURNS.length, 0);
  assert.deepStrictEqual(h.take(), []);
});

test('SES-API-7, SES-VAL-1: a Value exactly MAX_VALUE_DEPTH deep is accepted, one deeper is TOO_DEEP', () => {
  assert.equal(MAX_VALUE_DEPTH, 1000);
  const h = established();
  const S = h.S;
  const t = S.makeObject(() => 1n);
  // args is the Value: [nested(999)] has depth 1000, [nested(1000)] depth 1001.
  S.send(t, [nested(MAX_VALUE_DEPTH - 1)]);
  assert.equal(h.TURNS.length, 1);
  assertThrowsCode(() => S.send(t, [nested(MAX_VALUE_DEPTH)]), 'TOO_DEEP', 'send 1001');
  const p = S.makePromise();
  assertThrowsCode(() => S.resolve(p.resolver, nested(MAX_VALUE_DEPTH + 1)), 'TOO_DEEP', 'resolve 1001');
  S.resolve(p.resolver, nested(MAX_VALUE_DEPTH));
  assert.equal(S.settlement(p.promise).state, 'fulfilled');
  const p2 = S.makePromise();
  assertThrowsCode(() => S.breakPromise(p2.resolver, nested(MAX_VALUE_DEPTH + 1)), 'TOO_DEEP', 'break 1001');
  S.breakPromise(p2.resolver, nested(MAX_VALUE_DEPTH));
  assert.equal(S.settlement(p2.promise).state, 'broken');
});

test('SES-API-7, SES-VAL-3, SES-EXP-1: a send that fails a check allocates no export position and emits nothing', () => {
  const h = established();
  const S = h.S;
  const fresh = S.makeObject(() => 1n);
  assertThrowsCode(() => S.send(S.bootstrap(), [fresh, nested(MAX_VALUE_DEPTH + 1)]), 'TOO_DEEP');
  assertThrowsCode(() => S.send(S.bootstrap(), [fresh, nested(MAX_VALUE_DEPTH + 1)], { answer: true }), 'TOO_DEEP');
  assert.deepStrictEqual(h.take(), []);
  S.send(S.bootstrap(), [fresh]);
  assert.deepStrictEqual(h.take(), [deliver(dE(0), [dIO1()], false, false)]);
});

function dIO1() {
  return record(symbol('desc:import-object'), [1n]);
}

test('SES-API-7: whenSettled and settlement throw RELEASED for a released question', () => {
  const h = established();
  const S = h.S;
  const q = S.send(S.bootstrap(), [], { answer: true });
  assert.ok(q);
  S.release(q);
  assertThrowsCode(() => S.settlement(q), 'RELEASED');
  assertThrowsCode(() => S.whenSettled(q, () => {}), 'RELEASED');
  assert.equal(h.TURNS.length, 0);
});

test('SES-HS-2: a bad signature is reported before SAME_KEY', () => {
  const h = setup();
  h.rx({ ...START_S, acceptableLocationSig: START_X.acceptableLocationSig });
  assert.deepStrictEqual(h.take(), [START_S, abortOp('BAD_SIGNATURE')]);
});

test('SES-HS-2: SAME_KEY is reported before WRONG_PEER', () => {
  const h = setup({ expectedPeer: LOC_X });
  h.rx(START_S);
  assert.deepStrictEqual(h.take(), [START_S, abortOp('SAME_KEY')]);
  assert.equal(h.S.endReason, 'SAME_KEY');
});

test('SES-HS-2: a bad signature is reported before WRONG_PEER, and expectedPeer ignores hints', () => {
  const h = setup({ expectedPeer: LOC_X });
  h.rx({ ...START_P, acceptableLocationSig: START_X.acceptableLocationSig });
  assert.deepStrictEqual(aborts(h.take()), ['BAD_SIGNATURE']);
  const ok = setup({ expectedPeer: peerLocator('tcp-testing-only', 'peer-p', [['host', 'elsewhere']]) });
  ok.rx(START_P);
  assert.equal(ok.S.state, 'established');
  assert.deepStrictEqual(ok.take(), [START_S]);
});

test('SES-HS-3: establishing emits nothing and records the peer', () => {
  const h = setup();
  h.take();
  h.rx(START_X);
  assert.deepStrictEqual(h.take(), []);
  assert.equal(h.S.state, 'established');
  assert.deepEqual(h.S.peerPublicKey !== undefined ? [...h.S.peerPublicKey] : undefined, [...kp(SEED_X).publicKey]);
  const sid = sessionId(publicId(kp(SEED_S).publicKey), publicId(kp(SEED_X).publicKey));
  assert.deepEqual(h.S.sessionId !== undefined ? [...h.S.sessionId] : undefined, [...sid]);
  assert.ok(h.S.peerLocation !== undefined && samePeer(h.S.peerLocation, LOC_P));
  assert.equal(h.TURNS.length, 0);
  assert.deepEqual(h.ENDS, []);
});

test('SES-HS-4: every operation other than op:start-session and op:abort is NOT_STARTED while handshaking', () => {
  const ops: Op[] = [
    deliver(dE(0), [], false, false),
    listen(dE(0), dIO(1)),
    gcE([1], [1]),
    gcA([0]),
    { type: 'op:flush', to: dE(0), confirm: dIO(1) },
    { type: 'op:get', receiver: dE(0), fieldName: 'x', newAnswerPos: 1 },
    { type: 'op:index', receiver: dE(0), index: 0, newAnswerPos: 1 },
    { type: 'op:untag', receiver: dE(0), tag: 't', newAnswerPos: 1 },
  ];
  for (const op of ops) {
    const h = setup();
    h.take();
    h.rx(op);
    assert.deepStrictEqual(h.take(), [abortOp('NOT_STARTED')], op.type);
    assert.equal(h.S.state, 'ended');
    assert.equal(h.S.endReason, 'NOT_STARTED');
    assert.deepEqual(h.ENDS, ['NOT_STARTED']);
  }
});

test('SES-HS-1, SES-HS-4: a received op:abort while handshaking ends the session and emits nothing', () => {
  const h = setup();
  h.take();
  h.rx(abortOp('nope'));
  assert.deepStrictEqual(h.take(), []);
  assert.deepEqual(h.ENDS, ['nope']);
});

test('SES-HS-1: before the start is accepted, the only operations sent are this side\'s start and op:abort', () => {
  const h = setup();
  h.S.makeObject(() => 1n);
  h.S.makePromise();
  h.S.abort('leaving');
  assert.deepStrictEqual(h.take(), [START_S, abortOp('leaving')]);
});

test('SES-HS-5, SES-ERR-2: a second op:start-session aborts with UNEXPECTED_START and breaks the questions', () => {
  const h = established();
  const q = h.S.send(h.S.bootstrap(), [], { answer: true });
  assert.ok(q);
  h.take();
  h.rx(START_X);
  assert.deepStrictEqual(h.take(), [abortOp('UNEXPECTED_START')]);
  assert.deepStrictEqual(h.S.settlement(q), { state: 'broken', reason: err('UNEXPECTED_START') });
});

test('SES-END-1, SES-END-4: onEnd is called once, as the last action, after the questions are broken', () => {
  const h = established();
  const S = h.S;
  const q = S.send(S.bootstrap(), [], { answer: true });
  assert.ok(q);
  S.whenSettled(q, h.rec('q'));
  h.take();
  const mark = h.LOG.length;
  h.rx(abortOp('peer-left'));
  assert.deepEqual(h.LOG.slice(mark).map((e) => e.kind), ['enqueue', 'end']);
  assert.deepEqual(h.ENDS, ['peer-left']);
  assert.equal(S.state, 'ended');
  assert.equal(S.endReason, 'peer-left');
  h.run();
  assert.deepStrictEqual(h.SETTLED, [['q', { state: 'broken', reason: err('peer-left') }]]);
});

test('SES-END-1: when onEnd runs, state is ended and endReason is set', () => {
  const states: [string, string | undefined][] = [];
  let S: Session | undefined;
  S = createSession({
    keyPair: kp(SEED_S), location: LOC_S, output: () => {}, enqueue: () => {},
    onEnd: (reason) => { states.push([S?.state ?? 'none', S?.endReason]); states.push(['reason', reason]); },
  });
  S.receive(START_P);
  S.disconnected();
  assert.deepEqual(states, [['ended', 'disconnected'], ['reason', 'disconnected']]);
});

test('SES-END-1, SES-END-2: the end reasons: received abort, own abort, fault code, disconnected; onEnd may be absent', () => {
  const a = established();
  a.rx(abortOp('theirs'));
  assert.deepEqual([a.S.endReason, a.ENDS], ['theirs', ['theirs']]);
  assert.deepStrictEqual(a.take(), []);
  const b = established();
  b.S.abort('mine');
  assert.deepEqual([b.S.endReason, b.ENDS], ['mine', ['mine']]);
  assert.deepStrictEqual(b.take(), [abortOp('mine')]);
  const c = established();
  c.rx(gcA([7]));
  assert.deepEqual([c.S.endReason, c.ENDS], ['GC_UNKNOWN_ANSWER', ['GC_UNKNOWN_ANSWER']]);
  const d = established();
  d.S.disconnected();
  assert.deepEqual([d.S.endReason, d.ENDS], ['disconnected', ['disconnected']]);
  assert.deepStrictEqual(d.take(), []);
  const e = established({ noOnEnd: true });
  e.S.abort('quiet');
  assert.equal(e.S.state, 'ended');
  assert.deepStrictEqual(e.take(), [abortOp('quiet')]);
});

test('SES-END-2: abort while handshaking emits op:abort and ends', () => {
  const h = setup();
  h.take();
  h.S.abort('early');
  assert.deepStrictEqual(h.take(), [abortOp('early')]);
  assert.equal(h.S.state, 'ended');
  assert.deepEqual(h.ENDS, ['early']);
});

test('SES-END-3, SES-DLV-2: ending breaks pending questions and import-promises in creation order, not released questions', () => {
  const h = established();
  const S = h.S;
  const hold = fetchExport(h, 'hold');
  const q0 = S.send(S.bootstrap(), [], { answer: true });
  // IP(6) in args is counted (and created) before IP(5) of resolveMe (SES-DLV-2)
  h.rx(deliver(dE(hold), [IP(6)], false, dIP(5)));
  h.rx(deliver(dE(hold), [IP(5), IP(6)], false, false));
  h.run();
  const got = h.HELD[1] ?? [];
  const r5 = refAt(got, 0);
  const r6 = refAt(got, 1);
  assert.equal(r5.type, 'import-promise');
  assert.equal(r6.type, 'import-promise');
  const q1 = S.send(S.bootstrap(), [], { answer: true });
  const qr = S.send(S.bootstrap(), [], { answer: true });
  assert.ok(q0 && q1 && qr);
  const local = S.makePromise();
  S.whenSettled(qr, h.rec('qr'));
  S.release(qr);
  S.whenSettled(q1, h.rec('q1'));
  S.whenSettled(local.promise, h.rec('local'));
  S.whenSettled(r5, h.rec('r5'));
  S.whenSettled(r6, h.rec('r6'));
  S.whenSettled(q0, h.rec('q0'));
  h.take();
  S.abort('bye');
  h.run();
  assert.deepStrictEqual(h.SETTLED.map((x) => x[0]), ['q0', 'r6', 'r5', 'q1']);
  for (const [, s] of h.SETTLED) assert.deepStrictEqual(s, { state: 'broken', reason: err('bye') });
  assert.deepStrictEqual(S.settlement(local.promise), { state: 'pending' });
});

test('SES-END-3: ending leaves local promises, their queues and received answers as they are', () => {
  const h = established();
  const S = h.S;
  h.rx(deliver(dE(0), [sym('fetch'), bytes('hold')], false, dIO(0)));
  h.run();
  // an answer at 4 that stays pending: a message to a pending local promise, exported to the peer
  const p = S.makePromise();
  S.send(S.bootstrap(), [p.promise]);
  h.take(); // IP(2)
  h.rx(deliver(dE(2), [sym('m')], 4, false));
  h.rx(deliver(dE(1), [record(symbol('desc:answer'), [4n])], false, false));
  h.run();
  const ans = refAt(h.HELD[0] ?? [], 0);
  const viaApp = S.send(p.promise, ['n'], { answer: true });
  assert.ok(viaApp);
  S.abort('x');
  h.take();
  assert.deepStrictEqual(S.settlement(ans), { state: 'pending' });
  assert.deepStrictEqual(S.settlement(viaApp), { state: 'pending' });
  assert.deepStrictEqual(S.settlement(p.promise), { state: 'pending' });
  // the queue is still there: resolving now routes both messages (turns that do nothing once ended)
  const target = S.makeObject(() => 'r');
  S.resolve(p.resolver, target);
  assert.equal(h.TURNS.length, 2);
  h.run();
  assert.deepStrictEqual(S.settlement(viaApp), { state: 'pending' });
  assert.deepStrictEqual(h.take(), []);
});

test('SES-END-5: after the end, receive, receiveInvalid, abort and disconnected do nothing', () => {
  const h = established();
  h.S.abort('first');
  h.take();
  h.rx(deliver(dE(9), [], false, false));
  h.rx(START_P);
  h.rx(abortOp('again'));
  h.rx(gcA([1]));
  h.S.receiveInvalid(new Error('x'));
  h.S.abort('again');
  h.S.disconnected();
  assert.deepStrictEqual(h.take(), []);
  assert.deepEqual(h.ENDS, ['first']);
  assert.equal(h.S.endReason, 'first');
  assert.equal(h.TURNS.length, 0);
});

test('SES-ERR-1: receiveInvalid aborts with INVALID_MESSAGE whatever the error, in handshaking and established', () => {
  for (const make of [setup, established]) {
    for (const error of [new Error('x'), undefined, 42, { code: 'BAD' }]) {
      const h = make();
      h.take();
      h.S.receiveInvalid(error);
      assert.deepStrictEqual(h.take(), [abortOp('INVALID_MESSAGE')]);
      assert.equal(h.S.endReason, 'INVALID_MESSAGE');
      assert.deepEqual(h.ENDS, ['INVALID_MESSAGE']);
    }
  }
});

test('SES-ERR-2: a peer fault emits op:abort with its code, ends with it, breaks the questions with err(code)', () => {
  const cases: [Op, string][] = [
    [deliver(dE(9), [], false, false), 'UNKNOWN_EXPORT'],
    [deliver(dA(9), [], false, false), 'UNKNOWN_ANSWER'],
    [listen(dE(9), dIO(1)), 'UNKNOWN_EXPORT'],
    [listen(dA(9), dIO(1)), 'UNKNOWN_ANSWER'],
    [gcE([9], [1]), 'GC_UNKNOWN_EXPORT'],
    [gcA([9]), 'GC_UNKNOWN_ANSWER'],
    [{ type: 'op:flush', to: dE(0), confirm: dIO(1) }, 'UNSUPPORTED_FLUSH'],
    [START_P, 'UNEXPECTED_START'],
    [deliver(dE(0), [record(symbol('desc:import-object'), [1n]), record(symbol('desc:import-promise'), [1n])], false, false), 'IMPORT_KIND'],
  ];
  for (const [op, code] of cases) {
    const h = established();
    const q = h.S.send(h.S.bootstrap(), [], { answer: true });
    assert.ok(q);
    h.S.whenSettled(q, h.rec('q'));
    h.take();
    h.rx(op);
    assert.deepStrictEqual(h.take(), [abortOp(code)], code);
    assert.equal(h.S.endReason, code);
    assert.deepEqual(h.ENDS, [code]);
    h.run();
    assert.deepStrictEqual(h.SETTLED, [['q', { state: 'broken', reason: err(code) }]]);
  }
});

test('SES-ERR-3, SES-DLV-1: a faulty op:deliver changes nothing before the abort (no turn, no count)', () => {
  const h = established();
  h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 3, dIP(0)));
  assert.deepStrictEqual(h.take(), [abortOp('IMPORT_KIND')]);
  assert.equal(h.TURNS.length, 0);
  assert.deepEqual(h.calls.fetch, []);
  const h2 = established();
  h2.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], false, dIO(0)));
  h2.run();
  h2.take();
  h2.rx(deliver(dE(1), [record(symbol('desc:import-object'), [5n]), record(symbol('desc:answer'), [3n])], false, false));
  assert.deepStrictEqual(h2.take(), [abortOp('UNKNOWN_ANSWER')]);
  assert.equal(h2.TURNS.length, 0);
});

test('SES-ERR-4: op:get, op:index and op:untag create their answer broken with unsupported operation', () => {
  const ops: Op[] = [
    { type: 'op:get', receiver: dE(0), fieldName: 'x', newAnswerPos: 2 },
    { type: 'op:index', receiver: dE(0), index: 3, newAnswerPos: 2 },
    { type: 'op:untag', receiver: dE(0), tag: 't', newAnswerPos: 2 },
  ];
  for (const op of ops) {
    const h = established();
    h.rx(op);
    assert.deepStrictEqual(h.take(), [], op.type);
    assert.equal(h.TURNS.length, 0);
    h.rx(deliver(dA(2), [], false, dIO(4)));
    h.run();
    assert.deepStrictEqual(h.take(), [
      deliver(dE(4), [sym('break'), err('unsupported operation')], false, false), gcE([4], [1]),
    ], op.type);
    h.rx(gcA([2]));
    assert.deepStrictEqual(h.take(), [], 'the answer is live until op:gc-answers');
  }
});

test('SES-ERR-4: op:get checks its receiver as a target, then newAnswerPos as an answer position', () => {
  const a = established();
  a.rx({ type: 'op:untag', receiver: dE(5), tag: 't', newAnswerPos: 1 });
  assert.deepStrictEqual(a.take(), [abortOp('UNKNOWN_EXPORT')]);
  const b = established();
  b.rx({ type: 'op:index', receiver: dA(5), index: 0, newAnswerPos: 1 });
  assert.deepStrictEqual(b.take(), [abortOp('UNKNOWN_ANSWER')]);
  const c = established();
  c.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 1, false));
  c.rx({ type: 'op:get', receiver: dA(7), fieldName: 'x', newAnswerPos: 1 });
  assert.deepStrictEqual(c.take(), [abortOp('UNKNOWN_ANSWER')], 'receiver before newAnswerPos');
  const d = established();
  d.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 1, false));
  d.rx({ type: 'op:get', receiver: dA(1), fieldName: 'x', newAnswerPos: 1 });
  assert.deepStrictEqual(d.take(), [abortOp('ANSWER_IN_USE')]);
});

test('SES-OUT-1: operations are output synchronously inside the call that emits them, and opToSyrup accepts them', () => {
  const h = established();
  const S = h.S;
  const q = S.send(S.bootstrap(), [sym('x'), S.makeObject(() => 1n), S.makePromise().promise], { answer: true });
  assert.equal(h.OUT.length, 1);
  assert.ok(q);
  S.release(q);
  assert.equal(h.OUT.length, 2);
  S.abort('done');
  assert.equal(h.OUT.length, 3);
  for (const op of h.take()) assert.doesNotThrow(() => opToSyrup(op));
});

test('SES-OUT-2: err(s) is record(desc:error, [s]) and VOID is record(void, [])', () => {
  const h = established();
  const p = h.S.makePromise();
  h.S.send(h.S.bootstrap(), [p.promise]);
  h.take();
  h.rx(listen(dE(1), dIO(3)));
  h.S.breakPromise(p.resolver, 'plain reason');
  assert.deepStrictEqual(h.take(), [deliver(dE(3), [sym('break'), 'plain reason'], false, false), gcE([3], [1])]);
  // VOID from a resolver message, err from a bad one
  const p2 = h.S.makePromise();
  h.S.send(h.S.bootstrap(), [p2.resolver]);
  h.take();
  h.rx(deliver(dE(2), [sym('fulfill'), 1n], false, dIO(4)));
  h.rx(deliver(dE(2), [sym('nope'), 1n], false, dIO(5)));
  h.run();
  assert.deepStrictEqual(h.take(), [
    deliver(dE(4), [sym('fulfill'), VOID], false, false), gcE([4], [1]),
    deliver(dE(5), [sym('break'), err('bad resolver message')], false, false), gcE([5], [1]),
  ]);
  assert.deepStrictEqual(VOID, { kind: 'record', label: Symbol.for('void'), fields: [] });
  assert.deepStrictEqual(err('x'), { kind: 'record', label: Symbol.for('desc:error'), fields: ['x'] });
});

void LOC_S;
void START_X;
void SEED_X;
