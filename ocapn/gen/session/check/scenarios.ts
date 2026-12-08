// Random scenarios (seeded, no clock) and a runner that plays one against the
// unit or against the reference model (model.ts) through the same steps, and
// returns the observable outcome as plain data. Used by model.test.ts and
// compare.ts.
import { record, symbol, struct } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import type { Op, TargetDesc, ImportDesc } from '../../messages/index.ts';
import * as Unit from '../index.ts';
import { createModelSession, MRef, MSessionError } from './model.ts';
import { kp, SEED_S, LOC_S, START_P } from './helpers.ts';

// ---------------- PRNG ----------------

export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rand {
  readonly next: () => number;
  constructor(seed: number) { this.next = prng(seed); }
  int(n: number): number { return Math.floor(this.next() * n); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(xs: readonly T[]): T {
    const x = xs[this.int(xs.length)];
    if (x === undefined) throw new Error('pick from empty list');
    return x;
  }
}

// ---------------- scenario steps (pure data) ----------------

export type ArgSel = { readonly k: 'data'; readonly v: SyrupValue } | { readonly k: 'ref'; readonly i: number } | { readonly k: 'list'; readonly items: readonly ArgSel[] };

export type Step =
  | { readonly k: 'rx'; readonly op: Op }
  | { readonly k: 'invalid' }
  | { readonly k: 'run' }
  | { readonly k: 'runOne' }
  | { readonly k: 'send'; readonly target: number; readonly args: readonly ArgSel[]; readonly answer: boolean }
  | { readonly k: 'release'; readonly ref: number }
  | { readonly k: 'makePromise' }
  | { readonly k: 'makeObject' }
  | { readonly k: 'resolve'; readonly resolver: number; readonly value: ArgSel; readonly broken: boolean }
  | { readonly k: 'whenSettled'; readonly ref: number }
  | { readonly k: 'settlement'; readonly ref: number }
  | { readonly k: 'abort'; readonly reason: string }
  | { readonly k: 'disconnected' };

const FIXTURES = ['echo', 'hold', 'echo-gc', 'first', 'boom', 'pair', 'greeter', 'nope'] as const;

const td = {
  E: (k: number): TargetDesc => ({ type: 'desc:export', position: k }),
  A: (n: number): TargetDesc => ({ type: 'desc:answer', position: n }),
  IO: (k: number): ImportDesc => ({ type: 'desc:import-object', position: k }),
  IP: (k: number): ImportDesc => ({ type: 'desc:import-promise', position: k }),
};
const sy = {
  E: (k: number): SyrupValue => record(symbol('desc:export'), [BigInt(k)]),
  A: (n: number): SyrupValue => record(symbol('desc:answer'), [BigInt(n)]),
  IO: (k: number): SyrupValue => record(symbol('desc:import-object'), [BigInt(k)]),
  IP: (k: number): SyrupValue => record(symbol('desc:import-promise'), [BigInt(k)]),
};

/** What the generator believes the peer may name: exports 1..exports, live answers. Wrong now and then on purpose. */
export interface PeerView { exports: number; answers: number[]; nextAnswer: number }

const NO_VIEW: PeerView = { exports: 5, answers: [0, 1, 2, 3, 4, 5], nextAnswer: 6 };

/** A random Syrup value; with `descs`, descriptor occurrences mostly within `view`. */
export function randomData(r: Rand, depth: number, descs: boolean, view: PeerView = NO_VIEW): SyrupValue {
  const leafKinds = descs ? 12 : 8;
  const kind = depth <= 0 ? r.int(leafKinds) : r.int(leafKinds + 3);
  if (kind === leafKinds) return Array.from({ length: r.int(4) }, () => randomData(r, depth - 1, descs, view));
  if (kind === leafKinds + 1) return struct(Array.from({ length: r.int(3) }, () => [randomData(r, 0, false), randomData(r, depth - 1, descs, view)] as const));
  if (kind === leafKinds + 2) return record(r.chance(0.5) ? symbol('r') : 'label', Array.from({ length: r.int(3) }, () => randomData(r, depth - 1, descs, view)));
  switch (kind) {
    case 0: return r.chance(0.5);
    case 1: return BigInt(r.int(2000) - 1000) * (r.chance(0.1) ? 10n ** 30n : 1n);
    case 2: return r.pick([0, -0, 1.5, Number.NaN, Number.POSITIVE_INFINITY, -2.25e10]);
    case 3: return r.pick(['', 'a', 'hello', 'é😀', 'fulfill']);
    case 4: return symbol(r.pick(['a', 'fulfill', 'break', 'x-y', '']));
    case 5: return Uint8Array.from({ length: r.int(5) }, () => r.int(256));
    case 6: return 'leaf';
    case 7: return r.int(3) === 0 ? record(symbol('void'), []) : 7n;
    case 8: return sy.IO(importPos(r, 'object'));
    case 9: return sy.IP(importPos(r, 'promise'));
    case 10: return sy.E(exportPos(r, view));
    default: return sy.A(answerPos(r, view));
  }
}

/** Import positions: objects at 0..7, promises at 11..17, crossed now and then (IMPORT_KIND). */
function importPos(r: Rand, kind: 'object' | 'promise'): number {
  if (r.chance(0.03)) return r.int(18);
  return kind === 'object' ? r.int(8) : 11 + r.int(7);
}

function exportPos(r: Rand, view: PeerView): number {
  if (r.chance(0.04)) return r.int(view.exports + 4);
  return r.int(view.exports + 1);
}

function answerPos(r: Rand, view: PeerView): number {
  if (view.answers.length === 0 || r.chance(0.04)) return r.int(view.nextAnswer + 2);
  return r.pick(view.answers);
}

function randomTarget(r: Rand, view: PeerView): TargetDesc {
  return view.answers.length > 0 && r.chance(0.35) ? td.A(answerPos(r, view)) : td.E(exportPos(r, view));
}

function randomImport(r: Rand): ImportDesc {
  return r.chance(0.8) ? td.IO(importPos(r, 'object')) : td.IP(importPos(r, 'promise'));
}

/** A fresh answer position, now and then one in use (ANSWER_IN_USE). */
function newAnswer(r: Rand, view: PeerView): number {
  if (view.answers.length > 0 && r.chance(0.03)) return r.pick(view.answers);
  const n = view.nextAnswer++;
  view.answers.push(n);
  return n;
}

function randomArgSel(r: Rand, depth: number): ArgSel {
  const c = r.int(10);
  if (c < 4) return { k: 'ref', i: r.int(64) };
  if (c < 6 && depth > 0) return { k: 'list', items: Array.from({ length: r.int(3) }, () => randomArgSel(r, depth - 1)) };
  return { k: 'data', v: randomData(r, 1, false) };
}

/** A random scenario of about `length` steps after the handshake. */
export function randomScenario(seed: number, length: number): Step[] {
  const r = new Rand(seed);
  const steps: Step[] = [{ k: 'rx', op: START_P }];
  const view: PeerView = { exports: 0, answers: [], nextAnswer: 0 };
  // export distinct fixtures first: they get positions 1.. in order
  const names = FIXTURES.filter((f) => f !== 'nope');
  const nFix = 1 + r.int(4);
  const chosen = new Set<string>();
  for (let i = 0; i < nFix; i++) chosen.add(r.pick(names));
  for (const name of chosen) {
    steps.push({ k: 'rx', op: { type: 'op:deliver', to: td.E(0), args: [symbol('fetch'), new TextEncoder().encode(name)], answerPos: r.chance(0.3) ? newAnswer(r, view) : false, resolveMe: td.IO(0) } });
    steps.push({ k: 'run' });
    view.exports++;
  }
  for (let i = 0; i < length; i++) {
    const c = r.int(100);
    if (c < 30) {
      const args = Array.from({ length: r.int(4) }, () => randomData(r, 2, r.chance(0.7), view));
      if (r.chance(0.2)) args.unshift(symbol('fetch'), new TextEncoder().encode(r.pick(FIXTURES)));
      if (r.chance(0.15)) args.unshift(symbol(r.pick(['fulfill', 'break'])));
      const to = randomTarget(r, view);
      steps.push({ k: 'rx', op: { type: 'op:deliver', to, args, answerPos: r.chance(0.4) ? newAnswer(r, view) : false, resolveMe: r.chance(0.5) ? randomImport(r) : false } });
    } else if (c < 38) {
      steps.push({ k: 'rx', op: { type: 'op:listen', to: randomTarget(r, view), resolver: randomImport(r), wantsPartial: r.chance(0.5) } });
    } else if (c < 40) {
      const n = 1 + r.int(2);
      steps.push({ k: 'rx', op: { type: 'op:gc-exports', exportPositions: Array.from({ length: n }, () => exportPos(r, view)), wireDeltas: Array.from({ length: n }, () => 1 + (r.chance(0.1) ? 1 : 0)) } });
    } else if (c < 44) {
      const n = answerPos(r, view);
      view.answers = view.answers.filter((x) => x !== n);
      steps.push({ k: 'rx', op: { type: 'op:gc-answers', answerPositions: r.chance(0.05) ? [n, n] : [n] } });
    } else if (c < 45) {
      const receiver = randomTarget(r, view);
      let n = newAnswer(r, view);
      if (n === 0) n = newAnswer(r, view);
      steps.push({ k: 'rx', op: { type: 'op:get', receiver, fieldName: 'f', newAnswerPos: Math.max(1, n) } });
    } else if (c < 58) {
      steps.push({ k: 'run' });
    } else if (c < 62) {
      steps.push({ k: 'runOne' });
    } else if (c < 72) {
      steps.push({ k: 'send', target: r.int(64), args: Array.from({ length: r.int(3) }, () => randomArgSel(r, 1)), answer: r.chance(0.6) });
    } else if (c < 77) {
      steps.push({ k: 'release', ref: r.int(64) });
    } else if (c < 81) {
      steps.push({ k: 'makePromise' });
    } else if (c < 83) {
      steps.push({ k: 'makeObject' });
    } else if (c < 89) {
      steps.push({ k: 'resolve', resolver: r.int(64), value: randomArgSel(r, 1), broken: r.chance(0.3) });
    } else if (c < 94) {
      steps.push({ k: 'whenSettled', ref: r.int(64) });
    } else if (c < 97) {
      steps.push({ k: 'settlement', ref: r.int(64) });
    } else if (c < 98) {
      steps.push(r.chance(0.5) ? { k: 'abort', reason: 'app-abort' } : { k: 'disconnected' });
    } else if (c < 99) {
      steps.push(r.chance(0.5) ? { k: 'invalid' } : { k: 'rx', op: { type: 'op:abort', reason: 'peer-abort' } });
    } else {
      steps.push({ k: 'rx', op: r.chance(0.5) ? START_P : { type: 'op:flush', to: { type: 'desc:export', position: 0 }, confirm: td.IO(1) } });
    }
  }
  steps.push({ k: 'run' });
  return steps;
}

// ---------------- the runner, generic over an implementation ----------------

export interface Impl<R extends object> {
  isRef(x: unknown): x is R;
  errorCode(e: unknown): string | undefined;
  create(o: {
    output: (op: Op) => void; enqueue: (t: () => void) => void; onEnd: (reason: string) => void;
    fetch: (s: Uint8Array) => R | undefined;
  }): ImplSession<R>;
}

interface ImplSession<R> {
  readonly state: string;
  readonly endReason: string | undefined;
  receive(op: Op): void;
  receiveInvalid(e: unknown): void;
  abort(reason: string): void;
  disconnected(): void;
  bootstrap(): R;
  makeObject(h: (args: readonly unknown[]) => unknown): R;
  makePromise(): { readonly promise: R; readonly resolver: R };
  resolve(r: R, v: unknown): void;
  breakPromise(r: R, v: unknown): void;
  send(t: R, args: readonly unknown[], answer: boolean): R | undefined;
  whenSettled(r: R, cb: (s: unknown) => void): void;
  settlement(r: R): unknown;
  release(r: R): void;
  refType(r: R): string;
}

function isValue(x: unknown): x is Unit.Value {
  switch (typeof x) {
    case 'boolean': case 'bigint': case 'number': case 'string': case 'symbol': return true;
    case 'object': return x !== null;
    default: return false;
  }
}
function toValue(x: unknown): Unit.Value {
  if (isValue(x)) return x;
  throw new TypeError('not a Value');
}
function toValueList(xs: readonly unknown[]): Unit.ValueList {
  return xs.map(toValue);
}

/** The runner's view of a generation of the unit (any module with the contract's names). */
export function unitImplOf(U: typeof Unit): Impl<Unit.Ref> {
  return {
  isRef: (x): x is Unit.Ref => x instanceof U.Ref,
  errorCode: (e) => (e instanceof U.SessionError ? e.code : undefined),
  create(o) {
    const S = U.createSession({ keyPair: kp(SEED_S), location: LOC_S, output: o.output, enqueue: o.enqueue, onEnd: o.onEnd, fetch: o.fetch });
    return {
      get state() { return S.state; },
      get endReason() { return S.endReason; },
      receive: (op) => S.receive(op),
      receiveInvalid: (e) => S.receiveInvalid(e),
      abort: (r) => S.abort(r),
      disconnected: () => S.disconnected(),
      bootstrap: () => S.bootstrap(),
      makeObject: (h) => S.makeObject((args) => toValue(h(args))),
      makePromise: () => S.makePromise(),
      resolve: (r, v) => S.resolve(r, toValue(v)),
      breakPromise: (r, v) => S.breakPromise(r, toValue(v)),
      send: (t, args, answer) => S.send(t, toValueList(args), { answer }),
      whenSettled: (r, cb) => S.whenSettled(r, cb),
      settlement: (r) => S.settlement(r),
      release: (r) => S.release(r),
      refType: (r) => r.type,
    };
  },
  };
}

export const unitImpl: Impl<Unit.Ref> = unitImplOf(Unit);

export const modelImpl: Impl<MRef> = {
  isRef: (x): x is MRef => x instanceof MRef,
  errorCode: (e) => (e instanceof MSessionError ? e.code : undefined),
  create(o) {
    const S = createModelSession({ keyPair: kp(SEED_S), location: LOC_S, output: o.output, enqueue: o.enqueue, onEnd: o.onEnd, fetch: o.fetch });
    return {
      get state() { return S.state; },
      get endReason() { return S.endReason; },
      receive: (op) => S.receive(op),
      receiveInvalid: (e) => S.receiveInvalid(e),
      abort: (r) => S.abort(r),
      disconnected: () => S.disconnected(),
      bootstrap: () => S.bootstrap(),
      makeObject: (h) => S.makeObject(h),
      makePromise: () => S.makePromise(),
      resolve: (r, v) => S.resolve(r, v),
      breakPromise: (r, v) => S.breakPromise(r, v),
      send: (t, args, answer) => S.send(t, args, { answer }),
      whenSettled: (r, cb) => S.whenSettled(r, cb),
      settlement: (r) => S.settlement(r),
      release: (r) => S.release(r),
      refType: (r) => r.type,
    };
  },
};

/** The observable outcome of a scenario, as plain data. Refs are named by first appearance. */
export interface Outcome {
  /** Each step's effects: the ops output, turns enqueued, ends, and what app calls returned or threw. */
  readonly trace: readonly unknown[];
  readonly state: string;
  readonly endReason: string | undefined;
}

export function runScenario<R extends object>(impl: Impl<R>, steps: readonly Step[]): Outcome {
  const trace: unknown[] = [];
  let ev: unknown[] = [];
  const turns: (() => void)[] = [];
  const pool: R[] = [];
  const names = new Map<R, string>();
  const name = (x: R, S: ImplSession<R>): string => {
    let n = names.get(x);
    if (n === undefined) {
      n = `ref${names.size}:${S.refType(x)}`;
      names.set(x, n);
      pool.push(x);
    }
    return n;
  };
  const fixtures = new Map<string, R>();
  const S: ImplSession<R> = impl.create({
    output: (op) => { ev.push(['out', op]); },
    enqueue: (t) => { turns.push(t); ev.push(['enqueue']); },
    onEnd: (reason) => { ev.push(['end', reason]); },
    fetch: (s) => { const n = new TextDecoder().decode(s); ev.push(['fetch', n]); return fixtures.get(n); },
  });
  // canonical form of a Value: Refs by name, containers rebuilt (bounded depth)
  const canon = (v: unknown, depth = 0): unknown => {
    if (impl.isRef(v)) return { ref: name(v, S) };
    if (depth > 20) return '…';
    if (v instanceof Uint8Array) return { bytes: Array.from(v) };
    if (Array.isArray(v)) return v.map((x: unknown) => canon(x, depth + 1));
    if (typeof v === 'object' && v !== null) {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort()) out[k] = canon(Reflect.get(v, k), depth + 1);
      return out;
    }
    if (typeof v === 'symbol') return { sym: Symbol.keyFor(v) ?? v.description ?? '' };
    if (typeof v === 'bigint') return { big: v.toString() };
    if (typeof v === 'number') return Object.is(v, -0) ? { num: '-0' } : Number.isNaN(v) ? { num: 'NaN' } : v;
    return v;
  };
  const refsIn = (v: unknown, acc: R[], depth = 0): void => {
    if (impl.isRef(v)) { acc.push(v); return; }
    if (depth > 20 || typeof v !== 'object' || v === null || v instanceof Uint8Array) return;
    const kids: unknown[] = Array.isArray(v) ? v : Object.values(v);
    for (const k of kids) {
      if (Array.isArray(k)) { for (const x of k) refsIn(x, acc, depth + 1); } else refsIn(k, acc, depth + 1);
    }
  };
  const call = (what: string, f: () => unknown): void => {
    try {
      const r = f();
      ev.push([what, canon(r)]);
    } catch (e) {
      const code = impl.errorCode(e);
      if (code === undefined) throw e;
      ev.push([what, 'throws', code]);
    }
  };
  const handler = (label: string, f: (args: readonly unknown[]) => unknown) => (args: readonly unknown[]): unknown => {
    ev.push(['call', label, canon(args)]);
    return f(args);
  };
  const mk = (label: string, f: (args: readonly unknown[]) => unknown): R => {
    const o = S.makeObject(handler(label, f));
    fixtures.set(label, o);
    return o;
  };
  mk('echo', (args) => args);
  mk('hold', (args) => { const acc: R[] = []; refsIn(args, acc); for (const x of acc) name(x, S); return true; });
  mk('echo-gc', (args) => { const acc: R[] = []; refsIn(args, acc); for (const x of acc) { name(x, S); S.release(x); } return args; });
  mk('first', (args) => args[0] ?? false);
  mk('boom', () => { throw new Error('boom'); });
  mk('pair', () => { const p = S.makePromise(); name(p.promise, S); name(p.resolver, S); return [p.promise, p.resolver]; });
  mk('greeter', (args) => {
    const t = args[0];
    if (!impl.isRef(t)) throw new Error('not a ref');
    const q = S.send(t, ['Hello'], true);
    if (q) S.release(q);
    S.release(t);
    return true;
  });
  for (const f of ['echo', 'hold', 'echo-gc', 'first', 'boom', 'pair', 'greeter']) {
    const o = fixtures.get(f);
    if (o !== undefined) name(o, S);
  }
  trace.push(ev);
  const pickRef = (i: number): R | undefined => (pool.length === 0 ? undefined : pool[i % pool.length]);
  const arg = (a: ArgSel): unknown => {
    if (a.k === 'data') return a.v;
    if (a.k === 'list') return a.items.map(arg);
    return pickRef(a.i) ?? 'no-ref';
  };
  for (const step of steps) {
    ev = [];
    trace.push(ev);
    switch (step.k) {
      case 'rx': S.receive(step.op); break;
      case 'invalid': S.receiveInvalid(new Error('bad frame')); break;
      case 'run': {
        let i = 0;
        try {
          while (i < turns.length) turns[i++]!();
        } finally {
          turns.splice(0, i);
        }
        break;
      }
      case 'runOne': turns.shift()?.(); break;
      case 'send': {
        const t = pickRef(step.target);
        if (t === undefined) { call('bootstrap', () => S.bootstrap()); break; }
        call('send', () => S.send(t, step.args.map(arg), step.answer));
        break;
      }
      case 'release': { const t = pickRef(step.ref); if (t !== undefined) call('release', () => S.release(t)); break; }
      case 'makePromise': call('makePromise', () => S.makePromise()); break;
      case 'makeObject': call('makeObject', () => S.makeObject(handler('app-object', (args) => args[0] ?? 'none'))); break;
      case 'resolve': {
        const t = pickRef(step.resolver);
        if (t === undefined) break;
        const v = arg(step.value);
        call(step.broken ? 'breakPromise' : 'resolve', () => (step.broken ? S.breakPromise(t, v) : S.resolve(t, v)));
        break;
      }
      case 'whenSettled': {
        const t = pickRef(step.ref);
        if (t !== undefined) {
          const label = `cb${step.ref}`;
          call('whenSettled', () => S.whenSettled(t, (s) => { ev.push(['settled', label, canon(s)]); }));
        }
        break;
      }
      case 'settlement': { const t = pickRef(step.ref); if (t !== undefined) call('settlement', () => S.settlement(t)); break; }
      case 'abort': S.abort(step.reason); break;
      case 'disconnected': S.disconnected(); break;
    }
    // bootstrap Ref joins the pool once established
    if (S.state === 'established' && !names.has(S.bootstrap())) name(S.bootstrap(), S);
  }
  return { trace, state: S.state, endReason: S.endReason };
}
