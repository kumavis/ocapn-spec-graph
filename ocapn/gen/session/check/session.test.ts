// Directed checks of the handshake, ending, peer faults, output and hooks:
// SES-HS-1 to SES-HS-6, SES-END-1 to SES-END-5, SES-ERR-1 to SES-ERR-4,
// SES-OUT-1, SES-OUT-2, SES-HOOK-1 to SES-HOOK-3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../index.ts';
import { record, symbol } from '../../syrup/index.ts';
import { buildStartSession, descToSyrup } from '../../messages/index.ts';
import type { Op, OpStartSession, DescHandoffGive } from '../../messages/index.ts';
import { comparePublicIds, publicId } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { world, importOf, asList, asRef, brokenReason, fulfilledValue } from './world.ts';
import {
  sym, bytes, err, VOID, IO, IP, tE, tA, tIO, deliver, listen, gcE, gcA, abortOp, peers, ownKey, kp, giveDesc,
  SEED_P, SEED_X, LOC_S, LOC_P, LOC_X,
} from './scenario.ts';

const fetchOp = (name: string, answerPos: number | false, resolveMe: ReturnType<typeof tIO> | false = false): Op =>
  deliver(tE(0), [sym('fetch'), bytes(name)], answerPos, resolveMe);
const startP = (): OpStartSession => peers()[0]?.start ?? assert.fail();
const startX = (): OpStartSession => peers()[1]?.start ?? assert.fail();
/** A peer at LOC_P with key X (the vectors' START_X). */
const startPwithX = (): OpStartSession => buildStartSession(kp(SEED_X).privateKey, LOC_P);

interface Opened { readonly s: U.Session; readonly ops: Op[]; readonly name: string }
function opener(V: U.Vat, log: string[]) {
  return (name: string, keyPair: KeyPair, expectedPeer?: PeerLocator): Opened => {
    const ops: Op[] = [];
    const s = V.openSession({
      keyPair, location: LOC_S,
      output: (op) => { ops.push(op); log.push(`${name}:${op.type}${op.type === 'op:abort' ? ':' + op.reason : ''}`); },
      onEnd: (r) => { log.push(`${name}:end:${r}`); },
      onEstablished: () => { log.push(`${name}:established`); },
      ...(expectedPeer === undefined ? {} : { expectedPeer }),
    });
    ops.length = 0;
    return { s, ops, name };
  };
}

test('SES-HS-1, SES-HS-4: before the peer\'s start-session, a session sends only its own start-session and op:abort', () => {
  const w = world({ two: true, established: false });
  w.T.receive(startX());
  w.T.receive(fetchOp('echo', 0, tIO(1)));
  w.V.send(w.T.bootstrap(), ['t']);
  w.run();
  assert.ok(w.take().every((x) => x.s === 'T'));
  w.S.receive(listen(tE(0), tIO(1)));
  assert.deepStrictEqual(w.takeOps(), [abortOp('NOT_STARTED')]);
  for (const op of [gcE([1], [1]), gcA([0]), { type: 'op:flush', to: { type: 'desc:export', position: 0 }, confirm: tIO(1) } satisfies Op]) {
    const w2 = world({ established: false });
    w2.S.receive(op);
    assert.deepStrictEqual(w2.takeOps(), [abortOp('NOT_STARTED')]);
  }
  const w3 = world({ established: false });
  w3.S.receive(abortOp('bye'));
  assert.deepStrictEqual(w3.take(), []);
  assert.equal(w3.S.endReason, 'bye');
  assert.deepEqual(w3.ends, ['S:bye']);
});

test('SES-HS-2: BAD_SIGNATURE, then SAME_KEY, then WRONG_PEER', () => {
  const own = buildStartSession(ownKey().privateKey, LOC_S);
  const cases: [Partial<U.SessionOptions>, Op, string][] = [
    [{ expectedPeer: LOC_X }, { ...own, acceptableLocationSig: startX().acceptableLocationSig }, 'BAD_SIGNATURE'],
    [{ expectedPeer: LOC_X }, { ...startP(), acceptableLocation: LOC_X }, 'BAD_SIGNATURE'],
    [{ expectedPeer: LOC_X }, own, 'SAME_KEY'],
    [{ expectedPeer: LOC_X }, startP(), 'WRONG_PEER'],
  ];
  for (const [opts, op, code] of cases) {
    const w = world({ established: false, s: opts });
    w.S.receive(op);
    assert.deepStrictEqual(w.takeOps(), [abortOp(code)], code);
    assert.equal(w.S.endReason, code);
  }
});

test('SES-HS-3: established with nothing emitted; onEstablished is the last action of receive', () => {
  const log: string[] = [];
  const V = U.createVat({ enqueue: () => undefined });
  const open = opener(V, log);
  const o = open('O', kp(SEED_X), LOC_P);
  let seen = '';
  const n = V.openSession({
    keyPair: ownKey(), location: LOC_S,
    output: (op) => { log.push(`N:${op.type}`); },
    onEstablished: () => {
      seen = `${n.state} ${String(n.sessionId !== undefined)} ${o.s.state} ${String(V.sessions.length)}`;
      log.push('N:established');
      n.abort('from-callback');
    },
  });
  log.length = 0;
  n.receive(startP());
  assert.equal(seen, 'established true ended 1');
  assert.deepEqual(log, ['O:op:abort:CROSSED_HELLOS', 'O:end:CROSSED_HELLOS', 'N:established', 'N:op:abort']);
  assert.equal(n.endReason, 'from-callback');
});

test('SES-HS-5: an op:start-session in state established is UNEXPECTED_START, from any peer', () => {
  const w = world();
  w.S.receive(startX());
  assert.deepStrictEqual(w.takeOps(), [abortOp('UNEXPECTED_START')]);
  assert.equal(w.S.endReason, 'UNEXPECTED_START');
});

test('SES-HS-6: an established session with the peer wins; otherwise crossed hellos are settled in opening order by public identifiers', () => {
  // the vectors rest on X < P < S
  assert.equal(comparePublicIds(publicId(kp(SEED_X).publicKey), publicId(kp(SEED_P).publicKey)), -1);
  assert.equal(comparePublicIds(publicId(kp(SEED_P).publicKey), publicId(ownKey().publicKey)), -1);
  {
    const log: string[] = [];
    const V = U.createVat({ enqueue: () => undefined });
    const open = opener(V, log);
    const b = open('B', ownKey());
    b.s.receive(startP());
    const a = open('A', kp(SEED_X), LOC_P);
    const n = open('N', ownKey());
    log.length = 0;
    n.s.receive(startPwithX());
    assert.deepEqual(log, ['N:op:abort:DUPLICATE_SESSION', 'N:end:DUPLICATE_SESSION']);
    assert.equal(a.s.state, 'handshaking');
    assert.equal(b.s.state, 'established');
  }
  {
    // O1 loses (X < P), O2 wins (S > P): N is aborted and O3 is not examined
    const log: string[] = [];
    const V = U.createVat({ enqueue: () => undefined });
    const open = opener(V, log);
    const o1 = open('O1', kp(SEED_X), LOC_P);
    const other = open('Q', kp(SEED_X), LOC_X);
    const o2 = open('O2', ownKey(), LOC_P);
    const o3 = open('O3', kp(SEED_X), LOC_P);
    const n = open('N', ownKey());
    log.length = 0;
    n.s.receive(startP());
    assert.deepEqual(log, ['O1:op:abort:CROSSED_HELLOS', 'O1:end:CROSSED_HELLOS', 'N:op:abort:CROSSED_HELLOS', 'N:end:CROSSED_HELLOS']);
    assert.deepEqual([o1.s.state, other.s.state, o2.s.state, o3.s.state], ['ended', 'handshaking', 'handshaking', 'handshaking']);
    assert.deepEqual(V.sessions, [other.s, o2.s, o3.s]);
  }
  {
    // every crossed session loses: all aborted in opening order, N established
    const log: string[] = [];
    const V = U.createVat({ enqueue: () => undefined });
    const open = opener(V, log);
    open('O1', kp(SEED_X), LOC_P);
    open('O2', kp(SEED_X), peersLoc());
    const n = open('N', ownKey());
    log.length = 0;
    n.s.receive(startP());
    assert.deepEqual(log, ['O1:op:abort:CROSSED_HELLOS', 'O1:end:CROSSED_HELLOS', 'O2:op:abort:CROSSED_HELLOS', 'O2:end:CROSSED_HELLOS', 'N:established']);
  }
  {
    // ended sessions and established sessions with other peers are ignored
    const log: string[] = [];
    const V = U.createVat({ enqueue: () => undefined });
    const open = opener(V, log);
    const e = open('E', ownKey());
    e.s.receive(startP());
    e.s.abort('x');
    const t = open('T', ownKey());
    t.s.receive(startX());
    const n = open('N', ownKey());
    log.length = 0;
    n.s.receive(startPwithX());
    assert.deepEqual(log, ['N:established']);
    assert.equal(t.s.state, 'established');
  }
});
/** LOC_P with other hints: the same peer. */
function peersLoc(): PeerLocator { return { ...LOC_P, hints: false }; }

test('SES-END-1: ending sets state and reason, breaks what SES-END-3 says, and calls onEnd last', () => {
  let inside = '';
  const w = world({ s: { onEnd: (reason) => {
    inside = `${reason} ${w.S.state} ${String(w.S.endReason)} ${w.V.settlement(q).state} ${String(w.turns.length)}`;
  } } });
  const q = w.V.send(w.S.bootstrap(), [], { answer: true }) ?? assert.fail();
  w.V.whenSettled(q, () => undefined);
  w.S.receive(deliver(tE(9), [], false, false));
  assert.equal(inside, 'UNKNOWN_EXPORT ended UNKNOWN_EXPORT broken 1');
  assert.deepStrictEqual(brokenReason(w.V.settlement(q)), err('UNKNOWN_EXPORT'));
});

test('SES-END-2: abort sends op:abort and ends; a received op:abort and disconnected() send nothing', () => {
  const w = world({ two: true });
  w.S.abort('mine');
  w.S.abort('again');
  w.T.receive(abortOp('theirs'));
  assert.deepStrictEqual(w.take(), [{ s: 'S', op: abortOp('mine') }]);
  assert.deepEqual(w.ends, ['S:mine', 'T:theirs']);
  const w2 = world();
  w2.S.disconnected();
  assert.deepStrictEqual(w2.take(), []);
  assert.deepEqual(w2.ends, ['S:disconnected']);
});

test('SES-END-3, SES-END-4: ending breaks pending questions not released and import-promises, in creation order; the rest is left', () => {
  const w = world({ two: true });
  const log: string[] = [];
  const bS = w.S.bootstrap();
  const q1 = w.V.send(bS, ['1'], { answer: true }) ?? assert.fail();
  const ip = importOf(w, w.S, 6, true);
  const q2 = w.V.send(bS, ['2'], { answer: true }) ?? assert.fail();
  const q3 = w.V.send(bS, ['3'], { answer: true }) ?? assert.fail();
  const qT = w.V.send(w.T.bootstrap(), [], { answer: true }) ?? assert.fail();
  const chained = w.V.makePromise();
  w.V.resolve(chained.resolver, q2);
  for (const [name, r] of [['chained', chained.promise], ['q3', q3], ['q2', q2], ['ip', ip], ['q1', q1], ['qT', qT]] as const) {
    w.V.whenSettled(r, (s) => { log.push(`${name}:${s.state}`); });
  }
  w.V.release(q3);
  const local = w.V.makePromise();
  const o = w.V.makeObject(() => 'o');
  const a = w.V.send(local.promise, [], { answer: true }) ?? assert.fail();
  w.take();
  w.S.disconnected();
  assert.deepStrictEqual(w.take(), []);
  w.run();
  assert.deepEqual(log, ['q1:broken', 'ip:broken', 'chained:broken', 'q2:broken']);
  assert.deepStrictEqual(brokenReason(w.V.settlement(chained.promise)), err('disconnected'));
  assert.deepStrictEqual(brokenReason(w.V.settlement(ip)), err('disconnected'));
  assert.equal(w.V.settlement(qT).state, 'pending');
  assert.equal(w.V.settlement(a).state, 'pending');
  w.V.resolve(local.resolver, o);
  w.run();
  assert.equal(fulfilledValue(w.V.settlement(a)), 'o');
  assert.equal(w.T.state, 'established');
});

test('SES-END-5: after the end, receive, receiveInvalid, abort and disconnected do nothing', () => {
  const w = world();
  w.S.receive(fetchOp('echo', 0, tIO(1)));
  w.S.abort('x');
  w.take();
  w.S.receive(fetchOp('echo', 1, tIO(2)));
  w.S.receive(deliver(tE(99), [], false, false));
  w.S.receiveInvalid(new Error('x'));
  w.S.abort('y');
  w.S.disconnected();
  w.run();
  assert.deepStrictEqual(w.take(), []);
  assert.deepEqual(w.ends, ['S:x']);
  assert.equal(w.S.endReason, 'x');
  assert.equal(w.turns.length, 0);
});

test('SES-ERR-1: receiveInvalid aborts with INVALID_MESSAGE in every state but ended, whatever the error', () => {
  for (const established of [true, false]) {
    const w = world({ established });
    w.S.receiveInvalid(undefined);
    assert.deepStrictEqual(w.takeOps(), [abortOp('INVALID_MESSAGE')]);
    assert.equal(w.S.endReason, 'INVALID_MESSAGE');
  }
});

test('SES-ERR-2, SES-ERR-3: a peer fault emits op:abort with its code and ends the session, with no other effect of the operation', () => {
  const calls: string[] = [];
  const w = world({ s: { fetch: () => { calls.push('fetch'); return undefined; } }, vat: { importHook: () => { calls.push('import'); return undefined; } } });
  const before = w.turns.length;
  w.S.receive(deliver(tE(0), [sym('fetch'), bytes('echo'), descToSyrup(giveDesc()), IO(3), IP(3)], 0, tIO(4)));
  assert.deepStrictEqual(w.takeOps(), [abortOp('IMPORT_KIND')]);
  assert.equal(w.turns.length, before);
  w.run();
  assert.deepEqual(calls, []);
  assert.deepEqual(w.ends, ['S:IMPORT_KIND']);
  assert.equal(w.S.endReason, 'IMPORT_KIND');
});

test('SES-ERR-4: op:get, op:index and op:untag create their answer broken with unsupported operation; op:flush aborts', () => {
  const w = world();
  w.S.receive({ type: 'op:get', receiver: tE(0), fieldName: 'f', newAnswerPos: 1 });
  w.S.receive({ type: 'op:index', receiver: tA(1), index: 0, newAnswerPos: 2 });
  w.S.receive({ type: 'op:untag', receiver: tE(0), tag: 't', newAnswerPos: 3 });
  w.S.receive(listen(tA(2), tIO(1)));
  w.S.receive(listen(tA(3), tIO(2)));
  assert.equal(w.turns.length, 0);
  assert.deepStrictEqual(w.takeOps(), [
    deliver(tE(1), [sym('break'), err('unsupported operation')], false, false), gcE([1], [1]),
    deliver(tE(2), [sym('break'), err('unsupported operation')], false, false), gcE([2], [1]),
  ]);
  const cases: [Op, string][] = [
    [{ type: 'op:get', receiver: tE(9), fieldName: 'f', newAnswerPos: 1 }, 'UNKNOWN_EXPORT'],
    [{ type: 'op:index', receiver: tA(1), index: 0, newAnswerPos: 1 }, 'ANSWER_IN_USE'],
    [{ type: 'op:untag', receiver: tA(7), tag: 't', newAnswerPos: 1 }, 'UNKNOWN_ANSWER'],
    [{ type: 'op:flush', to: { type: 'desc:export', position: 0 }, confirm: tIO(1) }, 'UNSUPPORTED_FLUSH'],
  ];
  for (const [op, code] of cases) {
    const w2 = world();
    w2.S.receive({ type: 'op:get', receiver: tE(0), fieldName: 'f', newAnswerPos: 1 });
    w2.S.receive(op);
    assert.deepStrictEqual(w2.takeOps(), [abortOp(code)], code);
  }
});

test('SES-OUT-1: operations go to the output of their session, synchronously, in the order the requirements emit them', () => {
  const w = world({ two: true });
  const rT = importOf(w, w.T, 5);
  const rS = importOf(w, w.S, 6);
  const o = w.V.makeObject(() => {
    w.V.send(rT, ['1']);
    w.V.send(rS, ['2']);
    w.V.send(rT, ['3']);
    return true;
  });
  w.V.send(o, []);
  w.run();
  w.T.receive(listen(tE(0), tIO(4)));
  w.S.receive(listen(tE(0), tIO(4)));
  assert.deepStrictEqual(w.take(), [
    { s: 'T', op: deliver(tE(5), ['1'], false, false) },
    { s: 'S', op: deliver(tE(6), ['2'], false, false) },
    { s: 'T', op: deliver(tE(5), ['3'], false, false) },
    { s: 'T', op: deliver(tE(4), [sym('fulfill'), IO(0)], false, false) },
    { s: 'T', op: gcE([4], [1]) },
    { s: 'S', op: deliver(tE(4), [sym('fulfill'), IO(0)], false, false) },
    { s: 'S', op: gcE([4], [1]) },
  ]);
});

test('SES-OUT-2: err(s) is record(desc:error, [s]) and VOID is record(void, [])', () => {
  const w = world();
  const a = w.V.send(w.V.makeObject(() => { throw new Error('x'); }), [], { answer: true }) ?? assert.fail();
  const p = w.V.makePromise();
  const v = w.V.send(p.resolver, [sym('fulfill'), 1n], { answer: true }) ?? assert.fail();
  w.run();
  const r = brokenReason(w.V.settlement(a));
  assert.deepStrictEqual(r, record(symbol('desc:error'), ['handler failed']));
  assert.deepStrictEqual(fulfilledValue(w.V.settlement(v)), record(symbol('void'), []));
  assert.deepStrictEqual(VOID, record(symbol('void'), []));
});

test('SES-HOOK-1: the export hook is asked once per occurrence, in walk order, before any allocation, and only when nothing else fails', () => {
  const calls: [U.Ref, U.Session, U.Session][] = [];
  let answers: (DescHandoffGive | undefined)[] = [];
  const w = world({ two: true, vat: { exportHook: (ref, from, to) => { calls.push([ref, from, to]); return answers.shift(); } } });
  const rT = importOf(w, w.T, 5);
  const rT2 = importOf(w, w.T, 6);
  const bS = w.S.bootstrap();
  const o = w.V.makeObject(() => 1n);
  const give = (id: string): DescHandoffGive => ({ ...giveDesc(), giftId: bytes(id) });
  answers = [give('a'), undefined, give('c')];
  const bad = w.V.send(bS, [o, rT, [rT2], rT], { answer: true }) ?? assert.fail();
  assert.deepStrictEqual(brokenReason(w.V.settlement(bad)), err('unpassable value'));
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map((c) => c[0]), [rT, rT2]);
  assert.ok(calls.every((c) => c[1] === w.T && c[2] === w.S));
  assert.deepStrictEqual(w.take(), []);
  calls.length = 0;
  answers = [give('1'), give('2'), give('3')];
  const q = w.V.send(bS, [o, rT, [rT2], rT], { answer: true }) ?? assert.fail();
  assert.equal(q.type, 'question');
  assert.deepEqual(calls.map((c) => c[0]), [rT, rT2, rT]);
  assert.deepStrictEqual(w.take(), [{
    s: 'S',
    op: deliver(tE(0), [IO(1), descToSyrup(give('1')), [descToSyrup(give('2'))], descToSyrup(give('3'))], 0, tIO(2)),
  }]);
  // no call when another Ref of the Value is not passable
  calls.length = 0;
  const q2 = w.V.send(bS, [], { answer: true }) ?? assert.fail();
  const p = w.V.makePromise();
  w.V.resolve(p.resolver, [rT, q2]);
  w.V.release(q2);
  w.V.send(bS, [p.promise]);
  w.take();
  w.S.receive(listen(tE(4), tIO(9)));
  assert.equal(calls.length, 0);
  assert.deepStrictEqual(w.takeOps(), [deliver(tE(9), [sym('break'), err('unpassable value')], false, false), gcE([9], [1])]);
});

test('SES-HOOK-2: the import hook is asked for each received handoff descriptor, in walk order, after the checks', () => {
  const calls: [string, U.Session][] = [];
  const w = world({ two: true, vat: { importHook: (d, s) => {
    const id = d.type === 'desc:handoff-give' ? new TextDecoder().decode(d.giftId) : d.type;
    calls.push([id, s]);
    return id === 'a' ? [id, w.V.makePromise().promise] : undefined;
  } } });
  const seen: U.ValueList[] = [];
  w.fix.set('look', w.V.makeObject((args) => { seen.push(args); return true; }));
  const give = (id: string): DescHandoffGive => ({ ...giveDesc(), giftId: bytes(id) });
  w.S.receive(fetchOp('look', 0));
  w.S.receive(deliver(tA(0), [descToSyrup(give('a')), [IO(3), descToSyrup(give('b'))]], false, false));
  w.run();
  assert.deepEqual(calls.map((c) => c[0]), ['a', 'b']);
  assert.ok(calls.every((c) => c[1] === w.S));
  const args = asList(seen[0]);
  const first = asList(args[0]);
  assert.equal(first[0], 'a');
  assert.equal(asRef(first[1]).type, 'promise');
  assert.ok(Object.isFrozen(first));
  const second = asList(args[1]);
  assert.equal(asRef(second[0]).type, 'import-object');
  assert.deepStrictEqual(second[1], give('b'));
  // not asked for an operation that fails its checks
  calls.length = 0;
  w.T.receive(deliver(tE(0), [descToSyrup(give('c')), { kind: 'record', label: sym('desc:import-promise'), fields: [0n] }], false, false));
  assert.deepEqual(calls, []);
  assert.equal(w.T.endReason, 'IMPORT_KIND');
});

test('SES-HOOK-3: a send made inside the export hook to a remote target of another session takes effect at once', () => {
  const w = world({ two: true, vat: { exportHook: (ref, from) => {
    const q = w.V.send(from.bootstrap(), [sym('deposit-gift'), ref], { answer: true });
    w.V.send(from.bootstrap(), [sym('note'), q ?? 'none']);
    return giveDesc();
  } } });
  const rT = importOf(w, w.T, 5);
  w.V.send(w.S.bootstrap(), [rT]);
  assert.deepStrictEqual(w.take(), [
    { s: 'T', op: deliver(tE(0), [sym('deposit-gift'), { kind: 'record', label: sym('desc:export'), fields: [5n] }], 0, tIO(1)) },
    { s: 'T', op: deliver(tE(0), [sym('note'), { kind: 'record', label: sym('desc:answer'), fields: [0n] }], false, false) },
    { s: 'S', op: deliver(tE(0), [descToSyrup(giveDesc())], false, false) },
  ]);
});
