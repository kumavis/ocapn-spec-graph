// Values: the depth limit at several values of maxValueDepth (SES-VAL-1,
// SES-API-7, SES-VAL-4, SES-DLV-1), what a thrown value sends (SES-OBJ-2,
// SES-BOOT-1), round trips of received arguments (SES-VAL-2, SES-VAL-3), the
// order of the checks of send / resolve / breakPromise (SES-API-7, SES-API-4),
// against the checks' own reading of the rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { record } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { descToSyrup, descFromSyrup } from '../../messages/index.ts';
import { createVat, Ref, SessionError, MAX_VALUE_DEPTH } from '../index.ts';
import type { Value, ValueList, Vat, Handler } from '../index.ts';
import { Rng, Rig, established, kp, loc, sym, err, E, IO, IP, deliver, abortOp, gcE, depthOf, SEED_P } from './fixtures.ts';

const throwsCode = (f: () => unknown, code: string): boolean => {
  try { f(); return false; } catch (e) { return e instanceof SessionError && e.code === code; }
};

/** A random Value of exactly depth d (d = 0: a leaf), built from lists, structs and records. */
function valueOfDepth(rng: Rng, d: number, refs: readonly Ref[]): Value {
  if (d === 0) {
    const r = rng.int(8);
    if (r === 0 && refs.length > 0) return rng.pick(refs);
    return rng.pick<Value>([1n, -(2n ** 70n), 'leaf', sym('s'), true, 1.5, new Uint8Array([1, 2]), '']);
  }
  const deep = (): Value => valueOfDepth(rng, d - 1, refs);
  const shallow = (): Value => valueOfDepth(rng, rng.int(Math.min(d, 3)), refs);
  const k = rng.int(3);
  if (k === 0) {
    const xs: Value[] = [];
    if (rng.chance(0.3) && d === 1) return [];
    const at = rng.int(3);
    for (let i = 0; i < 3; i++) xs.push(i === at ? deep() : shallow());
    return xs;
  }
  if (k === 1) {
    if (d === 1 && rng.chance(0.3)) return { kind: 'struct', entries: [] };
    return { kind: 'struct', entries: [rng.chance(0.5) ? [deep(), shallow()] : [shallow(), deep()], [shallow(), shallow()]] };
  }
  if (rng.chance(0.4)) return { kind: 'record', label: deep(), fields: [shallow()] };
  return { kind: 'record', label: sym('pt'), fields: [shallow(), deep()] };
}

/** Plain Syrup data (no Ref, no descriptor) of exactly depth d. */
function dataOfDepth(rng: Rng, d: number): SyrupValue {
  if (d === 0) return rng.pick<SyrupValue>([1n, 'x', sym('s'), false, new Uint8Array([9])]);
  const k = rng.int(3);
  if (k === 0) return [dataOfDepth(rng, rng.int(Math.min(d, 3))), dataOfDepth(rng, d - 1)];
  if (k === 1) return { kind: 'struct', entries: [[dataOfDepth(rng, d - 1), dataOfDepth(rng, rng.int(Math.min(d, 3)))]] };
  return record(sym('pt'), [dataOfDepth(rng, d - 1)]);
}

function deepFrozen(v: unknown): boolean {
  const stack: unknown[] = [v];
  while (stack.length > 0) {
    const x = stack.pop();
    if (typeof x !== 'object' || x === null || x instanceof Ref || x instanceof Uint8Array) continue;
    if (!Object.isFrozen(x)) return false;
    for (const k of Object.keys(x)) stack.push(Reflect.get(x, k));
  }
  return true;
}

const GIVE = descToSyrup({
  type: 'desc:handoff-give', receiverKey: kp(SEED_P).publicKey, exporterLocation: loc('peer-x'),
  session: new Uint8Array(32).fill(0x11), gifterSide: new Uint8Array(32).fill(0x22), giftId: new TextEncoder().encode('gift'),
});

const LIMITS: readonly (number | undefined)[] = [1, 2, 3, 7, 64, undefined];

test('SES-VAL-1, SES-API-7, SES-VAL-4: send, resolve, breakPromise and a handler\'s result against maxValueDepth 1, 2, 3, 7, 64 and the default', () => {
  const rng = new Rng(7);
  for (const L of LIMITS) {
    const limit = L ?? MAX_VALUE_DEPTH;
    const rig = new Rig(L === undefined ? {} : { maxValueDepth: L });
    const V = rig.vat;
    let seen: ValueList | undefined;
    const obj = V.makeObject((args) => { seen = args; return true; });
    const refs = [obj, V.makePromise().promise];
    const depths = L === undefined ? [998, 999, 1000, 1001] : [0, 1, Math.max(0, limit - 1), limit, limit + 1, limit + 2];
    for (const d of depths) {
      for (let rep = 0; rep < (d > 100 ? 1 : 12); rep++) {
        const v = d > 100 ? valueOfDepthDeep(d) : valueOfDepth(rng, d, refs);
        assert.equal(depthOf(v), d);
        // send: the arguments list adds one container
        const tooDeep = d + 1 > limit;
        assert.equal(throwsCode(() => V.send(obj, [v]), 'TOO_DEEP'), tooDeep, `L=${limit} d=${d}: send`);
        if (tooDeep) assert.equal(rig.turns.length, 0, 'a TOO_DEEP send has no effect');
        else {
          rig.run();
          assert.deepStrictEqual(seen, [v]);
          assert.ok(deepFrozen(seen), 'handler arguments are deeply frozen');
        }
        if (v instanceof Ref) continue;
        // resolve and breakPromise: the Value itself
        const pr = V.makePromise();
        assert.equal(throwsCode(() => { V.resolve(pr.resolver, v); }, 'TOO_DEEP'), d > limit, `L=${limit} d=${d}: resolve`);
        if (d <= limit) {
          const s = V.settlement(pr.promise);
          assert.equal(s.state, 'fulfilled');
          if (s.state === 'fulfilled') assert.deepStrictEqual(s.value, v);
        } else assert.equal(V.settlement(pr.promise).state, 'pending');
        const pb = V.makePromise();
        assert.equal(throwsCode(() => { V.breakPromise(pb.resolver, v); }, 'TOO_DEEP'), d > limit, `L=${limit} d=${d}: breakPromise`);
        // a handler's result deeper than the limit is not used (SES-VAL-4)
        const ret = V.makeObject(() => v);
        const p = V.send(ret, [], { answer: true });
        assert.ok(p !== undefined);
        rig.run();
        const s = V.settlement(p);
        if (d > limit) assert.deepStrictEqual(s, { state: 'broken', reason: err('unpassable value') });
        else assert.deepStrictEqual(s, { state: 'fulfilled', value: v });
      }
    }
  }
});

function valueOfDepthDeep(d: number): Value {
  let v: Value = 1n;
  for (let i = 0; i < d; i++) v = i % 3 === 0 ? [v] : i % 3 === 1 ? { kind: 'struct', entries: [[v, 0n]] } : { kind: 'record', label: sym('r'), fields: [v] };
  return v;
}

test('SES-VAL-1, SES-DLV-1: received arguments against maxValueDepth 1, 2, 3, 7, 64 and the default (INVALID_MESSAGE beyond it)', () => {
  const rng = new Rng(8);
  for (const L of LIMITS) {
    const limit = L ?? MAX_VALUE_DEPTH;
    const depths = L === undefined ? [999, 1000, 1001] : [Math.max(1, limit - 1), limit, limit + 1];
    for (const d of depths) {
      for (let rep = 0; rep < (d > 100 ? 1 : 6); rep++) {
        let seen: ValueList | undefined;
        const { rig, S } = established({ bootstrapMethods: (args) => { seen = args; return true; } }, L === undefined ? {} : { maxValueDepth: L });
        // the args list is one container: an element of depth d - 1 makes args of depth d
        const elem: SyrupValue = d - 1 > 100 ? nestData(d - 1) : dataOfDepth(rng, d - 1);
        const args: SyrupValue[] = [sym('m'), elem];
        assert.equal(depthOf(args), d);
        S.receive(deliver(E(0), args, false, false));
        rig.run();
        if (d > limit) {
          assert.deepStrictEqual(rig.take().map((e) => e.op), [abortOp('INVALID_MESSAGE')], `L=${limit} d=${d}`);
          assert.equal(seen, undefined);
        } else {
          assert.deepStrictEqual(rig.take(), [], `L=${limit} d=${d}`);
          assert.deepStrictEqual(seen, args);
        }
      }
    }
  }
});

function nestData(d: number): SyrupValue { let v: SyrupValue = 1n; for (let i = 0; i < d; i++) v = [v]; return v; }

test('SES-VAL-1: a handoff descriptor and a Ref are leaves; an object whose kind is struct or record is a container', () => {
  const V = createVat({ enqueue: () => {} , maxValueDepth: 1 });
  const o = V.makeObject(() => true);
  const give = descFromSyrup(GIVE);
  if (give.type !== 'desc:handoff-give') throw new Error('not a give');
  assert.equal(throwsCode(() => V.send(o, [give, o]), 'TOO_DEEP'), false);
  assert.equal(throwsCode(() => V.send(o, [{ kind: 'struct', entries: [] }]), 'TOO_DEEP'), true);
  assert.equal(throwsCode(() => V.send(o, [{ kind: 'record', label: 1n, fields: [] }]), 'TOO_DEEP'), true);
  assert.equal(throwsCode(() => V.send(o, [[]]), 'TOO_DEEP'), true);
  assert.equal(throwsCode(() => V.send(o, [new Uint8Array(3)]), 'TOO_DEEP'), false);
});

// ---------- thrown values ----------

const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
class MyError extends Error {}
function withMessage(m: unknown): Error { const e = new Error('x'); Object.defineProperty(e, 'message', { value: m }); return e; }

/** SES-OBJ-2 read by the checks: the text sent for a thrown value. */
function expectedText(x: unknown): string {
  if (x instanceof Error && typeof x.message === 'string' && !LONE.test(x.message)) return x.message;
  return 'handler failed';
}

function throwables(rng: Rng): unknown[] {
  const fixed: unknown[] = [
    new Error('boom'), new Error(''), new TypeError('type!'), new RangeError('range'), new MyError('mine'),
    new Error('é 😀 \u0000 tab\t'), new Error('a\uD800'), new Error('\uDC00x'), new Error('😀 ok'), new Error('end\uDBFF'),
    withMessage(42), withMessage(undefined), withMessage(Symbol.for('m')),
    'f', 42, undefined, null, { message: 'not an error' }, Symbol.for('thrown'), Object.create(Error.prototype),
  ];
  const pool = ['a', 'Z', ' ', 'é', '\uD800', '\uDC00', '😀', '\u0000', '中'];
  for (let i = 0; i < 40; i++) {
    let m = '';
    for (let j = rng.int(6); j > 0; j--) m += rng.pick(pool);
    fixed.push(rng.chance(0.8) ? new Error(m) : m);
  }
  return fixed;
}

test('SES-OBJ-2: a handler that throws breaks the answer with the Error\'s message, or \'handler failed\' (non-Error, non-string message, lone surrogate); the thrown value does not leave the turn', () => {
  const rng = new Rng(11);
  for (const [i, x] of throwables(rng).entries()) {
    const rig = new Rig();
    const V = rig.vat;
    const o = V.makeObject(() => { throw x; });
    const p = V.send(o, [], { answer: true });
    assert.ok(p !== undefined);
    assert.doesNotThrow(() => { rig.run(); });
    assert.deepStrictEqual(V.settlement(p), { state: 'broken', reason: err(expectedText(x)) }, `throwable ${i}`);
    // without an answer the result is discarded and nothing escapes
    V.send(o, []);
    assert.doesNotThrow(() => { rig.run(); });
  }
});

test('SES-OBJ-2, SES-BOOT-1, SES-BOOT-2: what a throwing bootstrapMethods or fetch sends to the peer is exactly err(text): nothing else of the thrown value', () => {
  const rng = new Rng(12);
  for (const x of throwables(rng)) {
    const thrower: Handler = () => { throw x; };
    const a = established({ bootstrapMethods: thrower });
    a.S.receive(deliver(E(0), [sym('method')], false, IO(1)));
    assert.doesNotThrow(() => { a.rig.run(); });
    assert.deepStrictEqual(a.rig.take().map((e) => e.op), [deliver(E(1), [sym('break'), err(expectedText(x))], false, false), gcE([1], [1])]);
    const b = established({ fetch: () => { throw x; } });
    b.S.receive(deliver(E(0), [sym('fetch'), new Uint8Array([1])], false, IO(1)));
    assert.doesNotThrow(() => { b.rig.run(); });
    assert.deepStrictEqual(b.rig.take().map((e) => e.op), [deliver(E(1), [sym('break'), err(expectedText(x))], false, false), gcE([1], [1])]);
  }
});

// ---------- round trips ----------

/** Random received args: data leaves, containers, import descriptors (kinds fixed by position), E(0), a give. */
function wireArgs(rng: Rng, d: number): { sent: SyrupValue; back: SyrupValue } {
  if (d === 0 || rng.chance(0.35)) {
    const r = rng.int(14);
    if (r === 0) { const k = 1 + rng.int(5); return { sent: k % 2 === 1 ? IO(k) : IP(k), back: E(k) }; }
    if (r === 1) return { sent: E(0), back: IO(0) };
    if (r === 2) return { sent: GIVE, back: GIVE };
    const leaf = rng.pick<SyrupValue>([0n, 2n ** 80n, -7n, NaN, -0, Infinity, 1.25, '', 'text 😀', sym('s'), sym(''), true, false, new Uint8Array([]), new Uint8Array([0, 255])]);
    return { sent: leaf, back: leaf };
  }
  const k = rng.int(3);
  const n = rng.int(4);
  const kids: { sent: SyrupValue; back: SyrupValue }[] = [];
  for (let i = 0; i < n; i++) kids.push(wireArgs(rng, d - 1));
  if (k === 0) return { sent: kids.map((x) => x.sent), back: kids.map((x) => x.back) };
  if (k === 1) {
    const pairs: [{ sent: SyrupValue; back: SyrupValue }, { sent: SyrupValue; back: SyrupValue }][] = [];
    for (let i = 0; i + 1 < kids.length; i += 2) { const a = kids[i]; const b = kids[i + 1]; if (a !== undefined && b !== undefined) pairs.push([a, b]); }
    return { sent: { kind: 'struct', entries: pairs.map(([a, b]) => [a.sent, b.sent] as const) }, back: { kind: 'struct', entries: pairs.map(([a, b]) => [a.back, b.back] as const) } };
  }
  return { sent: record(sym('lbl'), kids.map((x) => x.sent)), back: record(sym('lbl'), kids.map((x) => x.back)) };
}

test('SES-VAL-2, SES-VAL-3, SES-EXP-1, SES-EXP-2: random received arguments echoed back keep every leaf and container; imports come back as desc:export, export 0 as desc:import-object 0, a give as itself', () => {
  const rng = new Rng(13);
  for (let i = 0; i < 120; i++) {
    const { rig, S } = established({ bootstrapMethods: (args) => args.slice(1) });
    const items: { sent: SyrupValue; back: SyrupValue }[] = [];
    for (let j = rng.int(4); j >= 0; j--) items.push(wireArgs(rng, 4));
    S.receive(deliver(E(0), [sym('echo'), ...items.map((x) => x.sent)], false, IO(9)));
    rig.run();
    assert.deepStrictEqual(rig.take().map((e) => e.op), [deliver(E(9), [sym('fulfill'), items.map((x) => x.back)], false, false), gcE([9], [1])], `case ${i}`);
  }
});

// ---------- check order of send, resolve, breakPromise ----------

test('SES-API-7, SES-API-4: the checks of send, resolve and breakPromise run in order (target, NOT_RESOLVER, then the Value in walk order, then TOO_DEEP) and the first failure has no effect', () => {
  const rng = new Rng(14);
  const { rig, S } = established({}, { maxValueDepth: 4 });
  const V: Vat = rig.vat;
  const W = createVat({ enqueue: () => {} });
  const released = S.bootstrap();
  const relQ = V.send(released, [], { answer: true });
  V.release(released);
  rig.take(); rig.run();
  assert.ok(relQ !== undefined && relQ.type === 'question');
  const obj = V.makeObject(() => true);
  const kinds = ['ok', 'foreign', 'released'] as const;
  for (let i = 0; i < 400; i++) {
    const tk = rng.pick(kinds);
    const op = rng.pick(['send', 'resolve', 'break'] as const);
    const asResolver = rng.chance(0.7);
    const pr = V.makePromise();
    const target: Ref = tk === 'foreign' ? W.makePromise().resolver : tk === 'released' ? released : (op === 'send' || asResolver ? (op === 'send' ? obj : pr.resolver) : obj);
    // a Value with Refs of three kinds at random places, and a random depth
    const slots: (typeof kinds[number])[] = [];
    const leaf = (): Value => { const k = rng.pick(kinds); slots.push(k); return k === 'ok' ? obj : k === 'foreign' ? W.makeObject(() => 1n) : released; };
    const d = 1 + rng.int(6);
    let v: Value = rng.chance(0.5) ? [leaf(), 'x'] : [leaf()];
    for (let j = 1; j < d; j++) v = rng.chance(0.5) ? [v, leaf()] : [leaf(), v];
    if (rng.chance(0.4)) { slots.length = 0; v = d > 1 ? nestData(d) : ['x']; }
    // the walk order of the Refs is the order they were placed: rebuild it from the value
    const order: string[] = [];
    walkRefs(v, (r) => { order.push(r === obj ? 'ok' : r === released ? 'released' : 'foreign'); });
    const expected = tk === 'foreign' ? 'FOREIGN_REF' : tk === 'released' ? 'RELEASED'
      : (op !== 'send' && target.type !== 'resolver') ? 'NOT_RESOLVER'
        : order.find((k) => k !== 'ok') === 'foreign' ? 'FOREIGN_REF' : order.find((k) => k !== 'ok') === 'released' ? 'RELEASED'
          : depthOf(op === 'send' ? [v] : v) > 4 ? 'TOO_DEEP' : undefined;
    let got: unknown;
    const turnsBefore = rig.turns.length;
    try {
      if (op === 'send') V.send(target, [v], rng.chance(0.5) ? { answer: true } : {});
      else if (op === 'resolve') V.resolve(target, v);
      else V.breakPromise(target, v);
    } catch (x) { got = x; }
    if (expected === undefined) assert.equal(got, undefined, `case ${i}`);
    else {
      assert.ok(got instanceof SessionError && got instanceof Error && got.code === expected, `case ${i}: expected ${expected}`);
      assert.equal(rig.turns.length, turnsBefore, 'no effect');
      assert.deepStrictEqual(rig.take(), []);
      if (op !== 'send' && tk === 'ok' && target === pr.resolver) assert.equal(V.settlement(pr.promise).state, 'pending');
    }
    rig.run(); rig.take();
  }
  // whenSettled and settlement check their Ref as the target is checked
  assert.ok(throwsCode(() => V.settlement(W.makeObject(() => 1n)), 'FOREIGN_REF'));
  assert.ok(throwsCode(() => V.settlement(released), 'RELEASED'));
  assert.ok(throwsCode(() => { V.whenSettled(W.makeObject(() => 1n), () => {}); }, 'FOREIGN_REF'));
  assert.ok(throwsCode(() => { V.whenSettled(released, () => {}); }, 'RELEASED'));
  V.release(relQ);
  assert.ok(throwsCode(() => V.send(relQ, []), 'RELEASED'));
  assert.ok(throwsCode(() => V.send(obj, [[relQ]]), 'RELEASED'));
});

function walkRefs(v: unknown, f: (r: Ref) => void): void {
  const stack: unknown[] = [v];
  while (stack.length > 0) {
    const x = stack.pop();
    if (x instanceof Ref) f(x);
    else if (Array.isArray(x)) for (let i = x.length - 1; i >= 0; i--) stack.push(x[i]);
  }
}

test('SES-API-4: a Ref of another Vat is FOREIGN_REF as target, resolver or ref, and anywhere inside a Value argument, struct and record included', () => {
  const V = createVat({ enqueue: () => {} });
  const W = createVat({ enqueue: () => {} });
  const o = V.makeObject(() => true);
  const f = W.makeObject(() => true);
  const pr = V.makePromise();
  for (const v of [[f], [[1n, f]], [{ kind: 'struct', entries: [[f, 1n]] }], [{ kind: 'struct', entries: [[1n, [f]]] }], [{ kind: 'record', label: f, fields: [] }], [{ kind: 'record', label: sym('r'), fields: [2n, f] }]] satisfies Value[]) {
    assert.ok(throwsCode(() => V.send(o, v), 'FOREIGN_REF'));
    assert.ok(throwsCode(() => { V.resolve(pr.resolver, v); }, 'FOREIGN_REF'));
    assert.ok(throwsCode(() => { V.breakPromise(pr.resolver, v); }, 'FOREIGN_REF'));
  }
  assert.ok(throwsCode(() => { V.resolve(W.makePromise().resolver, 1n); }, 'FOREIGN_REF'));
  assert.ok(throwsCode(() => { V.release(f); }, 'FOREIGN_REF'));
  assert.equal(V.settlement(pr.promise).state, 'pending');
});
