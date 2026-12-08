// Promise shortening on one vat: when a listener is flushed rather than told
// (SES-NOT-1, SES-FL-1) for each kind of End and listener position, on
// sessions with and without flush; every flush fault, with the order of the
// checks of SES-DLV-1 before those of SES-FL-5 over random responses; which
// resolvers an op:flush may name (SES-FL-3); the flush turn (SES-FL-3,
// SES-TURN-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SyrupValue } from '../../syrup/index.ts';
import { descToSyrup } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import { Ref } from '../index.ts';
import type { Value, ValueList, Session } from '../index.ts';
import { Rng, Rig, established, kp, loc, startOf, LOC_S, SEED_S, SEED_P, SEED_X, sym, err, E, A, IO, IP, deliver, listen, gcE, abortOp, flushOp } from './fixtures.ts';

const ops = (rig: Rig): Op[] => rig.take().map((e) => e.op);

/** A vat with S (peer P) and T (peer X), S opened with the given flush; the app's keep object stores what it is sent. */
function twoSessions(flush: boolean): { rig: Rig; S: Session; T: Session; kept: Value[] } {
  const kept: Value[] = [];
  const rig = new Rig();
  const keep = (args: ValueList): Value => { kept.push(...args); return true; };
  const S = rig.open({ keyPair: kp(SEED_S), location: LOC_S, flush, bootstrapMethods: keep });
  S.receive(startOf(SEED_P, loc('peer-p'), 'Pplain'));
  const T = rig.open({ keyPair: kp(SEED_S), location: LOC_S, bootstrapMethods: keep });
  T.receive(startOf(SEED_X, loc('peer-x'), 'X'));
  rig.take();
  return { rig, S, T, kept };
}

type EndKind = 'importS' | 'importT' | 'questionS' | 'questionT' | 'ipromiseS' | 'object' | 'promise' | 'broken' | 'data';

test('SES-NOT-1, SES-FL-1, SES-LSN-1, SES-GC-3: a listener is flushed exactly when its session has flush: true, its position is at least 1 and End is a remote target; otherwise it is told', () => {
  const kinds: EndKind[] = ['importS', 'importT', 'questionS', 'questionT', 'ipromiseS', 'object', 'promise', 'broken', 'data'];
  for (const flush of [false, true]) {
    for (const k of [0, 3]) {
      for (const kind of kinds) {
        const { rig, S, T, kept } = twoSessions(flush);
        const V = rig.vat;
        // the peer of S hands us an import-promise at 7 (kept by the keep handler)
        S.receive(deliver(E(0), [sym('k'), IP(7)], false, false));
        rig.run();
        const ip = kept[1];
        assert.ok(ip instanceof Ref && ip.type === 'import-promise');
        const p = V.makePromise();
        V.send(S.bootstrap(), [p.promise]);          // p exported on S at 1 (desc:import-promise 1)
        const qS = V.send(S.bootstrap(), [], { answer: true }); // question 0 of S, resolver at 2
        const qT = V.send(T.bootstrap(), [], { answer: true });
        rig.take();
        assert.ok(qS !== undefined && qT !== undefined);
        S.receive(listen(E(1), k === 0 ? IO(0) : IO(k)));
        assert.deepStrictEqual(ops(rig), [], 'registered on the pending promise');
        const target: Value = kind === 'importS' ? S.bootstrap() : kind === 'importT' ? T.bootstrap() : kind === 'questionS' ? qS : kind === 'questionT' ? qT
          : kind === 'ipromiseS' ? ip : kind === 'object' ? V.makeObject(() => true) : kind === 'promise' ? V.makePromise().promise : kind === 'broken' ? sym('why') : 5n;
        if (kind === 'broken') V.breakPromise(p.resolver, target); else V.resolve(p.resolver, target);
        const remote = kind === 'importS' || kind === 'importT' || kind === 'questionS' || kind === 'questionT' || kind === 'ipromiseS';
        const tail: Op[] = k === 0 ? [] : [gcE([k], [1])];
        let expected: Op[];
        if (flush && k >= 1 && remote) expected = [flushOp(E(k), IO(3)), ...tail];
        else if (kind === 'promise') expected = [];
        else {
          const told: SyrupValue[] = kind === 'importS' ? [sym('fulfill'), E(0)] : kind === 'questionS' ? [sym('fulfill'), A(0)] : kind === 'ipromiseS' ? [sym('fulfill'), E(7)]
            : kind === 'importT' || kind === 'questionT' ? [sym('break'), err('unpassable value')] : kind === 'object' ? [sym('fulfill'), IO(3)]
              : kind === 'broken' ? [sym('break'), sym('why')] : [sym('fulfill'), 5n];
          expected = [deliver(E(k), told, false, false), ...tail];
        }
        assert.deepStrictEqual(ops(rig), expected, `flush ${String(flush)}, listener ${k}, End ${kind}`);
      }
    }
  }
});

/** S with flush: true that has flushed listener 6 about its own import 5 (vector FS2): confirmation resolver at export 1. */
function flushedOnce(bootstrapMethods?: (args: ValueList) => Value): { rig: Rig; S: Session } {
  const { rig, S } = established({ flush: true, fetch: () => first, ...(bootstrapMethods === undefined ? {} : { bootstrapMethods }) });
  const first = rig.vat.makeObject((args) => args[0] ?? false);
  S.receive(deliver(E(0), [sym('fetch'), new Uint8Array([1])], 0, false));
  S.receive(deliver(A(0), [IO(5)], 1, IO(6)));
  rig.run();
  assert.deepStrictEqual(ops(rig), [flushOp(E(6), IO(1)), gcE([6], [1])]);
  return { rig, S };
}

test('SES-FL-5, SES-DLV-1, SES-ERR-2, SES-ERR-3: random responses to a flush: the checks of SES-DLV-1 first, then FLUSH_ANSWERED, then BAD_FLUSH_RESPONSE; a good response is answered in a turn', () => {
  const rng = new Rng(21);
  const seen = new Map<string, number>();
  const GIVE = descToSyrup({ type: 'desc:handoff-give', receiverKey: kp(SEED_P).publicKey, exporterLocation: loc('peer-x'), session: new Uint8Array(32), gifterSide: new Uint8Array(32), giftId: new Uint8Array(0) });
  for (let i = 0; i < 300; i++) {
    const { rig, S } = flushedOnce();
    const answered = rng.chance(0.25);
    if (answered) {
      S.receive(deliver(E(1), [sym('fulfill'), IO(20)], false, false));
      rig.run();
      assert.deepStrictEqual(ops(rig), [deliver(E(20), [sym('fulfill'), E(5)], false, false), gcE([20], [1])]);
    }
    // a random response: export 0 and 1 and answer 0 are live; import 5 is an import-object
    const firsts: SyrupValue[] = [sym('fulfill'), sym('fulfill'), sym('break'), 'fulfill', sym('other')];
    const seconds: { v: SyrupValue; fault?: string; imp?: number }[] = [
      { v: IO(21), imp: 21 }, { v: IP(22), imp: 22 }, { v: IO(5), imp: 5 }, { v: IP(5), fault: 'IMPORT_KIND' },
      { v: E(0) }, { v: E(9), fault: 'UNKNOWN_EXPORT' }, { v: A(0) }, { v: A(4), fault: 'UNKNOWN_ANSWER' }, { v: GIVE }, { v: 1n }, { v: [IO(23)] },
    ];
    const len = rng.pick([0, 1, 2, 2, 2, 2, 3]);
    const first = rng.pick(firsts);
    const second = rng.pick(seconds);
    const args: SyrupValue[] = len === 0 ? [] : len === 1 ? [first] : len === 2 ? [first, second.v] : [first, second.v, 'extra'];
    const answerPos = rng.chance(0.2) ? (rng.chance(0.5) ? 0 : 7) : false;
    const dlvFault = (len >= 2 ? second.fault : undefined) ?? (answerPos === 0 ? 'ANSWER_IN_USE' : undefined);
    const shapeOk = len === 2 && first === sym('fulfill') && second.imp !== undefined;
    const expected = dlvFault ?? (answered ? 'FLUSH_ANSWERED' : shapeOk ? undefined : 'BAD_FLUSH_RESPONSE');
    S.receive(deliver(E(1), args, answerPos, false));
    const out = ops(rig);
    seen.set(expected ?? 'ok', (seen.get(expected ?? 'ok') ?? 0) + 1);
    if (expected !== undefined) {
      assert.deepStrictEqual(out, [abortOp(expected)], `case ${i}`);
      assert.equal(S.state, 'ended');
      assert.equal(rig.turns.length, 0, 'no turn for a refused operation');
    } else {
      assert.deepStrictEqual(out, [], `case ${i}: nothing before the turn`);
      rig.run();
      const pos = second.imp ?? -1;
      const o2 = ops(rig);
      assert.deepStrictEqual(o2[0], deliver(E(pos), [sym('fulfill'), E(5)], false, false), `case ${i}`);
      // the response's import is counted with one obligation, removed when it is told: an entry that only the response made is collected
      if (pos !== 5) assert.deepStrictEqual(o2.slice(1), [gcE([pos], [1])]);
      else assert.deepStrictEqual(o2.slice(1), []);
    }
  }
  for (const k of ['ok', 'FLUSH_ANSWERED', 'BAD_FLUSH_RESPONSE', 'UNKNOWN_EXPORT', 'UNKNOWN_ANSWER', 'IMPORT_KIND', 'ANSWER_IN_USE']) assert.ok((seen.get(k) ?? 0) > 0, 'never: ' + k);
});

test('SES-FL-5, SES-RSV-1: a message the application sends to a confirmation resolver breaks its answer with bad resolver message; resolve and breakPromise with one do nothing', () => {
  let conf: Value | undefined;
  const { rig, S } = flushedOnce((args) => { conf = args[1]; return true; });
  S.receive(deliver(E(0), [sym('k'), E(1)], false, false));
  rig.run();
  assert.ok(conf instanceof Ref && conf.type === 'resolver');
  const V = rig.vat;
  const a = V.send(conf, [sym('fulfill'), 1n], { answer: true });
  assert.ok(a !== undefined);
  rig.run();
  assert.deepStrictEqual(V.settlement(a), { state: 'broken', reason: err('bad resolver message') });
  V.resolve(conf, 1n);
  V.breakPromise(conf, 2n);
  rig.run();
  assert.deepStrictEqual(ops(rig), []);
  // the flush is still outstanding: a response is still answered
  S.receive(deliver(E(1), [sym('fulfill'), IO(20)], false, false));
  rig.run();
  assert.deepStrictEqual(ops(rig), [deliver(E(20), [sym('fulfill'), E(5)], false, false), gcE([20], [1])]);
});

test('SES-FL-3, SES-ERR-2: an op:flush may name only a resolver with a promise: position 0, an object, a promise and a confirmation resolver are FLUSH_NOT_RESOLVER; an unknown export is UNKNOWN_EXPORT; a confirm of the wrong kind is IMPORT_KIND', () => {
  const cases: [string, (rig: Rig, S: Session) => Op, string | undefined][] = [
    ['position 0', () => flushOp(E(0), IO(30)), 'FLUSH_NOT_RESOLVER'],
    ['unknown', () => flushOp(E(40), IO(30)), 'UNKNOWN_EXPORT'],
    ['object', (rig, S) => { rig.vat.send(S.bootstrap(), [rig.vat.makeObject(() => 1n)]); return flushOp(E(1), IO(30)); }, 'FLUSH_NOT_RESOLVER'],
    ['promise', (rig, S) => { rig.vat.send(S.bootstrap(), [rig.vat.makePromise().promise]); return flushOp(E(1), IO(30)); }, 'FLUSH_NOT_RESOLVER'],
    ['makePromise resolver', (rig, S) => { rig.vat.send(S.bootstrap(), [rig.vat.makePromise().resolver]); return flushOp(E(1), IO(30)); }, undefined],
    ['question resolver', (rig, S) => { rig.vat.send(S.bootstrap(), [], { answer: true }); return flushOp(E(1), IO(30)); }, undefined],
    ['confirm kind', (rig, S) => { rig.vat.send(S.bootstrap(), [], { answer: true }); return flushOp(E(1), IP(0)); }, 'IMPORT_KIND'],
  ];
  for (const [name, make, code] of cases) {
    const { rig, S } = established();
    const op = make(rig, S);
    rig.take();
    S.receive(op);
    if (code !== undefined) assert.deepStrictEqual(ops(rig), [abortOp(code)], name);
    else {
      assert.deepStrictEqual(ops(rig), [], name);
      assert.equal(rig.turns.length, 1, name + ': one flush turn');
      rig.run();
      assert.deepStrictEqual(ops(rig), [deliver(E(30), [sym('fulfill'), IO(2)], false, false), gcE([30], [1])], name);
    }
  }
  // a confirmation resolver has no promise
  const { rig, S } = flushedOnce();
  S.receive(flushOp(E(1), IO(30)));
  assert.deepStrictEqual(ops(rig), [abortOp('FLUSH_NOT_RESOLVER')]);
});

test('SES-FL-3, SES-PRM-1, SES-TURN-2: a flush turn resolves the flushed promise only if it is pending, and confirms either way; a flush turn of an ended session does nothing', () => {
  const { rig, S } = established();
  const V = rig.vat;
  const p = V.makePromise();
  V.send(S.bootstrap(), [p.resolver]);
  rig.take();
  V.resolve(p.resolver, 1n);
  S.receive(flushOp(E(1), IO(30)));
  rig.run();
  assert.deepStrictEqual(ops(rig), [deliver(E(30), [sym('fulfill'), IO(2)], false, false), gcE([30], [1])]);
  assert.deepStrictEqual(V.settlement(p.promise), { state: 'fulfilled', value: 1n });
  // pending: the flush turn fulfills it with a new pending promise of this vat; messages sent on it then wait
  const p2 = V.makePromise();
  V.send(S.bootstrap(), [p2.resolver]);
  rig.take();
  S.receive(flushOp(E(3), IO(31)));
  rig.run();
  assert.deepStrictEqual(ops(rig), [deliver(E(31), [sym('fulfill'), IO(4)], false, false), gcE([31], [1])]);
  assert.equal(V.settlement(p2.promise).state, 'pending');
  // the flush turn of an ended session does nothing
  const p3 = V.makePromise();
  V.send(S.bootstrap(), [p3.resolver]);
  rig.take();
  S.receive(flushOp(E(5), IO(32)));
  S.receive(abortOp('bye'));
  rig.run();
  assert.deepStrictEqual(ops(rig), []);
  assert.equal(V.settlement(p3.promise).state, 'pending');
});
