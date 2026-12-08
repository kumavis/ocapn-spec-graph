// Directed checks of the surface: SES-API-1 to SES-API-8.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../index.ts';
import { buildStartSession } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import { samePeer } from '../../locators/index.ts';
import { publicId, sessionId } from '../../crypto/index.ts';
import { world, throwsCode, importOf } from './world.ts';
import { ownKey, peers, kp, SEED_P, LOC_S, LOC_P, sym, toHex, giveDesc } from './scenario.ts';

const startP = (): Op => peers()[0]?.start ?? assert.fail('peer');
const nest = (n: number, x: U.Value): U.Value => { let v = x; for (let i = 0; i < n; i++) v = [v]; return v; };

test('SES-API-1: createVat calls no option; openSession emits exactly its own start-session and calls nothing else', () => {
  const calls: string[] = [];
  const V = U.createVat({
    enqueue: () => { calls.push('enqueue'); },
    exportHook: () => { calls.push('exportHook'); return undefined; },
    importHook: () => { calls.push('importHook'); return undefined; },
  });
  assert.equal(V.sessions.length, 0);
  const outs: Op[] = [];
  const S = V.openSession({
    keyPair: ownKey(), location: LOC_S, output: (op) => { outs.push(op); },
    fetch: () => { calls.push('fetch'); return undefined; },
    bootstrapMethods: () => { calls.push('bootstrapMethods'); return 1n; },
    onEstablished: () => { calls.push('onEstablished'); },
    onEnd: () => { calls.push('onEnd'); },
  });
  assert.deepStrictEqual(outs, [buildStartSession(ownKey().privateKey, LOC_S)]);
  assert.deepEqual([...calls], []);
  assert.equal(S.state, 'handshaking');
  const outs2: Op[] = [];
  const S2 = V.openSession({ keyPair: kp(SEED_P), location: LOC_P, output: (op) => { outs2.push(op); } });
  assert.notEqual(S2, S);
  assert.deepStrictEqual(outs2, [buildStartSession(kp(SEED_P).privateKey, LOC_P)]);
  assert.equal(outs.length, 1);
  const V2 = U.createVat({ enqueue: () => { calls.push('enqueue2'); } });
  assert.notEqual(V2, V);
  assert.equal(V2.sessions.length, 0);
  assert.deepEqual([...calls], []);
});

test('SES-API-2: identity fields are set once when established and kept after the end; endReason only at the end', () => {
  const w = world({ established: false });
  assert.equal(w.S.state, 'handshaking');
  assert.equal(w.S.sessionId, undefined);
  assert.equal(w.S.peerPublicKey, undefined);
  assert.equal(w.S.peerLocation, undefined);
  assert.equal(w.S.endReason, undefined);
  w.S.receive(startP());
  const peerKey = kp(SEED_P).publicKey;
  assert.equal(w.S.state, 'established');
  assert.equal(w.S.endReason, undefined);
  assert.deepEqual(Array.from(w.S.peerPublicKey ?? []), Array.from(peerKey));
  assert.ok(samePeer(w.S.peerLocation ?? assert.fail('location'), LOC_P));
  const id = w.S.sessionId ?? assert.fail('id');
  assert.equal(toHex(id), toHex(sessionId(publicId(ownKey().publicKey), publicId(peerKey))));
  w.S.abort('x');
  assert.equal(w.S.state, 'ended');
  assert.equal(w.S.endReason, 'x');
  assert.equal(toHex(w.S.sessionId ?? assert.fail('id kept')), toHex(id));
  assert.ok(samePeer(w.S.peerLocation ?? assert.fail('location kept'), LOC_P));
  w.S.receive(startP());
  assert.equal(w.S.state, 'ended');
  assert.equal(w.S.endReason, 'x');
  // from handshaking straight to ended: identity stays undefined
  const w2 = world({ established: false });
  w2.S.disconnected();
  assert.equal(w2.S.state, 'ended');
  assert.equal(w2.S.endReason, 'disconnected');
  assert.equal(w2.S.sessionId, undefined);
  assert.equal(w2.S.peerPublicKey, undefined);
  assert.equal(w2.S.peerLocation, undefined);
  w2.S.receive(startP());
  assert.equal(w2.S.state, 'ended');
});

test('SES-API-3, SES-IMP-1: bootstrap() throws by state and is always the same import-object Ref; other methods work in every state', () => {
  const w = world({ established: false });
  throwsCode(() => w.S.bootstrap(), 'NOT_ESTABLISHED');
  const o = w.V.makeObject(() => 1n);
  assert.doesNotThrow(() => {
    w.V.send(o, []);
    w.V.settlement(o);
    w.V.whenSettled(o, () => undefined);
    w.V.release(o);
    void w.V.sessions;
  });
  w.S.receive(startP());
  const b = w.S.bootstrap();
  assert.equal(b.type, 'import-object');
  assert.equal(w.S.bootstrap(), b);
  w.S.abort('x');
  throwsCode(() => w.S.bootstrap(), 'ENDED');
  assert.doesNotThrow(() => {
    w.S.receive(startP());
    w.S.receiveInvalid(new Error('x'));
    w.S.abort('y');
    w.S.disconnected();
    w.V.send(b, []);
    w.V.settlement(b);
    w.V.whenSettled(b, () => undefined);
    w.V.release(b);
  });
});

test('SES-API-4: a Ref of another vat as target, resolver, ref or anywhere inside a Value argument throws FOREIGN_REF', () => {
  const w = world();
  const W2 = U.createVat({ enqueue: () => undefined });
  const f = W2.makeObject(() => 1n);
  const fp = W2.makePromise();
  const o = w.V.makeObject(() => 1n);
  const p = w.V.makePromise();
  throwsCode(() => w.V.send(f, []), 'FOREIGN_REF');
  throwsCode(() => w.V.send(o, [[{ kind: 'struct', entries: [['k', f]] }]]), 'FOREIGN_REF');
  throwsCode(() => w.V.send(o, [{ kind: 'record', label: f, fields: [] }]), 'FOREIGN_REF');
  throwsCode(() => w.V.resolve(p.resolver, [1n, [f]]), 'FOREIGN_REF');
  throwsCode(() => w.V.breakPromise(p.resolver, { kind: 'record', label: sym('x'), fields: [f] }), 'FOREIGN_REF');
  throwsCode(() => w.V.resolve(fp.resolver, 1n), 'FOREIGN_REF');
  throwsCode(() => w.V.breakPromise(fp.resolver, 1n), 'FOREIGN_REF');
  throwsCode(() => w.V.whenSettled(f, () => undefined), 'FOREIGN_REF');
  throwsCode(() => w.V.settlement(fp.promise), 'FOREIGN_REF');
  throwsCode(() => w.V.release(f), 'FOREIGN_REF');
  // Refs a Session creates belong to its vat
  throwsCode(() => W2.send(w.S.bootstrap(), []), 'FOREIGN_REF');
  throwsCode(() => W2.release(w.S.bootstrap()), 'FOREIGN_REF');
  assert.equal(w.turns.length, 0);
  assert.deepEqual(w.take(), []);
  assert.equal(w.V.settlement(p.promise).state, 'pending');
});

test('SES-API-5: SessionError is an Error with name, code and message', () => {
  const e = new U.SessionError('TOO_DEEP', 'the message');
  assert.ok(e instanceof Error);
  assert.ok(e instanceof U.SessionError);
  assert.equal(e.name, 'SessionError');
  assert.equal(e.code, 'TOO_DEEP');
  assert.equal(e.message, 'the message');
});

test('SES-API-6: makeObject and makePromise return new Refs of their types; the pair is frozen', () => {
  const w = world();
  const seen: U.ValueList[] = [];
  const a = w.V.makeObject((args) => { seen.push(args); return 1n; });
  const b = w.V.makeObject(() => 2n);
  assert.notEqual(a, b);
  assert.equal(a.type, 'object');
  assert.ok(a instanceof U.Ref);
  const p = w.V.makePromise();
  const q = w.V.makePromise();
  assert.ok(Object.isFrozen(p));
  assert.equal(p.promise.type, 'promise');
  assert.equal(p.resolver.type, 'resolver');
  assert.notEqual(p.promise, q.promise);
  assert.notEqual(p.resolver, q.resolver);
  assert.equal(w.V.settlement(p.promise).state, 'pending');
  w.V.resolve(p.resolver, 5n);
  assert.deepStrictEqual(w.V.settlement(p.promise), { state: 'fulfilled', value: 5n });
  assert.equal(w.V.settlement(q.promise).state, 'pending');
  w.V.send(a, ['x']);
  assert.equal(seen.length, 0);
  w.run();
  assert.deepStrictEqual(seen, [['x']]);
});

test('SES-API-7: target, then resolver type, then a walk of the Value; the first failure is thrown before any effect', () => {
  const w = world();
  const W2 = U.createVat({ enqueue: () => undefined });
  const f = W2.makeObject(() => 1n);
  const r = importOf(w, w.S, 5);
  w.V.release(r);
  assert.deepStrictEqual(w.takeOps(), [{ type: 'op:gc-exports', exportPositions: [5], wireDeltas: [1] }]);
  const o = w.V.makeObject(() => 1n);
  const p = w.V.makePromise();
  const deep = nest(1001, 1n);
  // the target first
  throwsCode(() => w.V.send(f, [r]), 'FOREIGN_REF');
  throwsCode(() => w.V.send(r, [f]), 'RELEASED');
  throwsCode(() => w.V.send(r, [deep]), 'RELEASED');
  throwsCode(() => w.V.resolve(r, 1n), 'RELEASED');
  throwsCode(() => w.V.resolve(o, [f]), 'NOT_RESOLVER');
  throwsCode(() => w.V.breakPromise(p.promise, deep), 'NOT_RESOLVER');
  // then the Value, in walk order, and depth only after the walk
  throwsCode(() => w.V.send(o, [r, f]), 'RELEASED');
  throwsCode(() => w.V.send(o, [f, r]), 'FOREIGN_REF');
  throwsCode(() => w.V.send(o, [{ kind: 'struct', entries: [[r, f]] }]), 'RELEASED');
  throwsCode(() => w.V.send(o, [{ kind: 'struct', entries: [[f, r]] }]), 'FOREIGN_REF');
  throwsCode(() => w.V.send(o, [{ kind: 'record', label: f, fields: [r] }]), 'FOREIGN_REF');
  throwsCode(() => w.V.send(o, [{ kind: 'record', label: r, fields: [f] }]), 'RELEASED');
  throwsCode(() => w.V.send(o, [deep, f]), 'FOREIGN_REF');
  throwsCode(() => w.V.send(o, [nest(2000, r)]), 'RELEASED');
  throwsCode(() => w.V.send(o, [deep]), 'TOO_DEEP');
  throwsCode(() => w.V.resolve(p.resolver, [deep, r]), 'RELEASED');
  throwsCode(() => w.V.resolve(p.resolver, nest(1001, 1n)), 'TOO_DEEP');
  throwsCode(() => w.V.breakPromise(p.resolver, nest(1001, 1n)), 'TOO_DEEP');
  throwsCode(() => w.V.whenSettled(r, () => undefined), 'RELEASED');
  throwsCode(() => w.V.settlement(r), 'RELEASED');
  // no effect
  assert.deepEqual(w.take(), []);
  assert.equal(w.turns.length, 0);
  assert.equal(w.V.settlement(p.promise).state, 'pending');
  // at the limit
  w.V.resolve(p.resolver, nest(1000, 1n));
  assert.equal(w.V.settlement(p.promise).state, 'fulfilled');
  const p2 = w.V.makePromise();
  w.V.breakPromise(p2.resolver, nest(1000, giveDesc()));
  assert.equal(w.V.settlement(p2.promise).state, 'broken');
});

test('SES-API-8: sessions is a new frozen array of the sessions not ended, in opening order', () => {
  const w = world({ two: true, established: false });
  const a = w.V.sessions;
  const b = w.V.sessions;
  assert.notEqual(a, b);
  assert.ok(Object.isFrozen(a));
  assert.deepEqual([...a], [w.S, w.T]);
  assert.equal(a[0], w.S);
  assert.equal(a[1], w.T);
  w.S.abort('x');
  const c = w.V.sessions;
  assert.equal(c.length, 1);
  assert.equal(c[0], w.T);
  assert.equal(a.length, 2);
  w.T.disconnected();
  assert.equal(w.V.sessions.length, 0);
});
