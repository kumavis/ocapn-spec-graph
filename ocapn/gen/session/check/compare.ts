// Comparison cases for `specgraph compare session` (not checks). Written from
// the node alone; each case uses the unit only through the `unit` it is given
// and the dependency contracts, and returns plain data: the operations a vat
// emitted, states, settlements with every Ref replaced by its type, codes of
// thrown SessionErrors. Families, with `count` spread over them in this order
// of priority: every vector row (its script run up to it); handshake orders;
// reference counting sequences; the depth limit at n - 1, n, n + 1; thrown
// values; responses to a flush; two-vat orderings with and without flush.
import { isDeepStrictEqual } from 'node:util';
import { symbol, record } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { peerLocator, samePeer } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { keyPairFromSeed, publicId, sessionId } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import { buildStartSession, descFromSyrup, descToSyrup } from '../../messages/index.ts';
import type { Op, Descriptor, TargetDesc, ImportDesc } from '../../messages/index.ts';
import type * as Unit from '../index.ts';
import { NOTATION, HARNESS, SCRIPTS } from './vectors.ts';

export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown }

// ---------- small helpers (self-contained: no check helper imports the unit) ----------

class Prng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number { return Math.floor(this.next() * n); }
  pick<T>(xs: readonly T[]): T { const x = xs[this.int(xs.length)]; if (x === undefined) throw new Error('empty'); return x; }
}

const kps = new Map<number, KeyPair>();
const kpOf = (n: number): KeyPair => { let k = kps.get(n); if (k === undefined) { k = keyPairFromSeed(new Uint8Array(32).fill(n)); kps.set(n, k); } return k; };
const locOf = (d: string): PeerLocator => peerLocator('tcp-testing-only', d);
const sym = (s: string): symbol => symbol(s);
const rec = (l: string, k: number): SyrupValue => record(symbol(l), [BigInt(k)]);
const td = (d: Descriptor): TargetDesc => { if (d.type === 'desc:export' || d.type === 'desc:answer') return d; throw new Error('target'); };
const ti = (d: Descriptor): ImportDesc => { if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') return d; throw new Error('import'); };
const deliverOp = (to: number, args: readonly SyrupValue[], answerPos: number | false, resolveMe: number | false): Op =>
  ({ type: 'op:deliver', to: td(descFromSyrup(rec('desc:export', to))), args, answerPos, resolveMe: resolveMe === false ? false : ti(descFromSyrup(rec('desc:import-object', resolveMe))) });

/** Plain data for a Value or settlement: every Ref replaced by a tag naming its type. */
function plain(v: unknown, R: typeof Unit.Ref): unknown {
  if (v instanceof R) return { ref: v.type };
  if (v instanceof Uint8Array || typeof v !== 'object' || v === null) return v;
  if (Array.isArray(v)) return v.map((x) => plain(x, R));
  const o: Record<string, unknown> = {};
  for (const k of Object.keys(v)) o[k] = plain(Reflect.get(v, k), R);
  return o;
}
function codeOf(unit: typeof Unit, f: () => unknown): unknown {
  try { return { ok: plain(f(), unit.Ref) }; } catch (e) { if (e instanceof unit.SessionError) return { code: e.code }; throw e; }
}

interface Rec { vat: Unit.Vat; out: { s: number; op: Op }[]; turns: Unit.Turn[]; sessions: Unit.Session[] }
function recVat(unit: typeof Unit, extra: Partial<Unit.VatOptions> = {}): Rec {
  const r: Rec = { vat: unit.createVat({ ...extra, enqueue: (t) => { r.turns.push(t); } }), out: [], turns: [], sessions: [] };
  return r;
}
function openOn(r: Rec, opts: Omit<Unit.SessionOptions, 'output'>): Unit.Session {
  const i = r.sessions.length;
  const s = r.vat.openSession({ ...opts, output: (op) => { r.out.push({ s: i, op }); } });
  r.sessions.push(s);
  return s;
}
function runTurns(r: Rec): void { for (let i = 0; i < r.turns.length; i++) r.turns[i]?.(); r.turns = []; }
const startCache = new Map<string, Op>();
function startOf(n: number, d: string): Op {
  const k = n + '|' + d;
  let s = startCache.get(k);
  if (s === undefined) { s = buildStartSession(kpOf(n).privateKey, locOf(d)); startCache.set(k, s); }
  return s;
}

// ---------- family: vector rows ----------

function vectorCase(scriptIndex: number, rowIndex: number): CompareCase {
  const script = SCRIPTS[scriptIndex];
  const row = script?.rows[rowIndex];
  if (script === undefined || row === undefined) throw new Error('no row');
  const rows = script.mode === 'chain' ? script.rows.slice(0, rowIndex + 1) : [row];
  const ids = [...new Set(rows.flatMap((r) => r.ids))];
  return {
    name: `vector ${row.id}`,
    ids,
    run(unit) {
      const deps = { symbol, record, peerLocator, samePeer, keyPairFromSeed, publicId, sessionId, buildStartSession, descFromSyrup, descToSyrup, createVat: unit.createVat, Ref: unit.Ref, SessionError: unit.SessionError, isDeepStrictEqual };
      const body = [
        '"use strict";', `const { ${Object.keys(deps).join(', ')} } = deps;`, NOTATION, HARNESS, 'let v = {};',
        `const steps = [${rows.map((r) => `() => { ${r.step}; }`).join(',\n')}];`,
        `const thens = [${rows.map((r) => `() => (${r.then ?? 'true'})`).join(',\n')}];`,
        `return () => { if (${JSON.stringify(script.mode)} === 'established') { setup(); rx(START_P); } let last;`,
        '  for (let i = 0; i < steps.length; i++) { OUT = []; steps[i](); last = { out: OUT, then: thens[i]() }; } return last; };',
      ].join('\n');
      const make = new Function('deps', body);
      const go: unknown = Reflect.apply(make, undefined, [deps]);
      if (typeof go !== 'function') throw new Error('vector scope');
      return plain(Reflect.apply(go, undefined, []), unit.Ref);
    },
  };
}

// ---------- family: handshake orders ----------

function handshakeCase(seed: number): CompareCase {
  return {
    name: `handshake ${seed}`,
    ids: ['SES-API-1', 'SES-API-2', 'SES-HS-1', 'SES-HS-2', 'SES-HS-3', 'SES-HS-4', 'SES-HS-5', 'SES-HS-6', 'SES-END-1', 'SES-END-2', 'SES-END-5', 'SES-ERR-2', 'SES-OUT-1'],
    run(unit) {
      const g = new Prng(seed);
      const r = recVat(unit);
      const n = 2 + g.int(2);
      const opens: (() => void)[] = [];
      const receives: (() => void)[] = [];
      for (let i = 0; i < n; i++) {
        const mode = g.int(3);
        const exp = g.int(5) === 0 ? 'peer-q' : 'peer-p';
        const own = 1 + g.int(6);
        const peer = 1 + g.int(6);
        const from = g.int(5) === 0 ? 'peer-q' : 'peer-p';
        opens.push(() => { openOn(r, { keyPair: kpOf(own), location: locOf('me'), ...(mode === 0 ? { expectedPeer: locOf(exp) } : mode === 1 ? { accepted: true } : {}) }); });
        receives.push(() => { r.sessions[i]?.receive(startOf(peer, from)); });
        if (g.int(6) === 0) receives.push(() => { r.sessions[i]?.receive(startOf(peer, from)); });
      }
      // all sessions opened in order, then the peers' starts in a random order
      for (const o of opens) o();
      while (receives.length > 0) receives.splice(g.int(receives.length), 1)[0]?.();
      return plain({ out: r.out, states: r.sessions.map((s) => [s.state, s.endReason]) }, unit.Ref);
    },
  };
}

// ---------- family: reference counting ----------

function countingCase(seed: number): CompareCase {
  return {
    name: `counting ${seed}`,
    ids: ['SES-IMP-1', 'SES-IMP-2', 'SES-IMP-3', 'SES-EXP-1', 'SES-EXP-2', 'SES-GC-1', 'SES-GC-2', 'SES-GC-3', 'SES-GC-4', 'SES-GC-5', 'SES-GC-6',
      'SES-REL-1', 'SES-DLV-1', 'SES-DLV-2', 'SES-LSN-1', 'SES-NOT-1', 'SES-ERR-2', 'SES-ERR-3', 'SES-API-7', 'SES-RTE-1', 'SES-RTE-2', 'SES-OBJ-1', 'SES-BOOT-2', 'SES-TURN-1', 'SES-TURN-2'],
    run(unit) {
      const g = new Prng(seed);
      const r = recVat(unit);
      const held: Unit.Ref[] = [];
      const keep: Unit.Handler = (args) => { for (const a of args) if (a instanceof unit.Ref) held.push(a); return true; };
      const S = openOn(r, { keyPair: kpOf(1), location: locOf('me'), bootstrapMethods: keep });
      S.receive(startOf(2, 'peer-p'));
      held.push(S.bootstrap());
      const objs = [r.vat.makeObject(keep), r.vat.makeObject(keep)];
      const log: unknown[] = [];
      for (let step = 0; step < 40; step++) {
        const k = g.int(6);
        const imp = (): SyrupValue => { const p = g.int(6); return rec(p % 2 === 1 || p === 0 ? 'desc:import-object' : 'desc:import-promise', p); };
        if (k === 0) S.receive(deliverOp(g.int(3), [imp(), imp(), 'x'], false, g.int(2) === 0 ? false : 1 + 2 * g.int(3)));
        else if (k === 1) S.receive({ type: 'op:listen', to: td(descFromSyrup(rec('desc:export', g.int(3)))), resolver: ti(descFromSyrup(rec('desc:import-object', 1 + 2 * g.int(3)))), wantsPartial: false });
        else if (k === 2) runTurns(r);
        else if (k === 3 && held.length > 0) log.push(codeOf(unit, () => { r.vat.release(g.pick(held)); }));
        else if (k === 4 && held.length > 0) log.push(codeOf(unit, () => r.vat.send(g.pick(held), [g.pick(objs), g.pick(held)])));
        else S.receive({ type: 'op:gc-exports', exportPositions: [g.int(3)], wireDeltas: [1 + g.int(2)] });
      }
      runTurns(r);
      return plain({ out: r.out, log, state: S.state }, unit.Ref);
    },
  };
}

// ---------- family: the depth limit ----------

function depthCase(limit: number, d: number, how: number): CompareCase {
  return {
    name: `depth L=${limit} d=${d} ${how}`,
    ids: ['SES-VAL-1', 'SES-API-7', 'SES-VAL-4', 'SES-DLV-1', 'SES-ERR-2'],
    run(unit) {
      let v: SyrupValue = 1n;
      for (let i = 0; i < d; i++) v = i % 2 === 0 ? [v] : record(sym('r'), [v]);
      const r = recVat(unit, { maxValueDepth: limit });
      const o = r.vat.makeObject(() => v);
      if (how === 0) return codeOf(unit, () => r.vat.send(o, [v]));
      if (how === 1) return codeOf(unit, () => { r.vat.resolve(r.vat.makePromise().resolver, v); });
      if (how === 2) { const p = r.vat.send(o, [], { answer: true }); runTurns(r); return p === undefined ? 'none' : plain(r.vat.settlement(p), unit.Ref); }
      const S = openOn(r, { keyPair: kpOf(1), location: locOf('me'), bootstrapMethods: () => true });
      S.receive(startOf(2, 'peer-p'));
      S.receive(deliverOp(0, [v], false, false));
      runTurns(r);
      return plain({ out: r.out, state: S.state }, unit.Ref);
    },
  };
}

// ---------- family: thrown values ----------

const THROWN: readonly (() => unknown)[] = [
  () => new Error('boom'), () => new Error(''), () => new TypeError('t'), () => new Error('a\uD800'), () => new Error('😀'),
  () => 'text', () => 7, () => undefined, () => ({ message: 'm' }), () => { const e = new Error('x'); Object.defineProperty(e, 'message', { value: 1 }); return e; },
];
function thrownCase(i: number): CompareCase {
  return {
    name: `thrown ${i}`,
    ids: ['SES-OBJ-2', 'SES-OBJ-1', 'SES-OUT-2', 'SES-BOOT-2', 'SES-NOT-1'],
    run(unit) {
      const r = recVat(unit);
      const S = openOn(r, { keyPair: kpOf(1), location: locOf('me'), bootstrapMethods: () => { throw (THROWN[i] ?? (() => 0))(); } });
      S.receive(startOf(2, 'peer-p'));
      S.receive(deliverOp(0, [sym('m')], false, 1));
      runTurns(r);
      return plain(r.out, unit.Ref);
    },
  };
}

// ---------- family: responses to a flush ----------

function flushCase(seed: number): CompareCase {
  return {
    name: `flush response ${seed}`,
    ids: ['SES-FL-1', 'SES-FL-5', 'SES-DLV-1', 'SES-ERR-2', 'SES-NOT-1', 'SES-IMP-3', 'SES-GC-1', 'SES-GC-3'],
    run(unit) {
      const g = new Prng(seed);
      const r = recVat(unit);
      let first: Unit.Ref | undefined;
      const S = openOn(r, { keyPair: kpOf(1), location: locOf('me'), flush: true, fetch: () => first });
      first = r.vat.makeObject((args) => args[0] ?? false);
      S.receive(startOf(2, 'peer-p'));
      S.receive(deliverOp(0, [sym('fetch'), new Uint8Array([1])], 0, false));
      S.receive({ type: 'op:deliver', to: td(descFromSyrup(rec('desc:answer', 0))), args: [rec('desc:import-object', 5)], answerPos: 1, resolveMe: ti(descFromSyrup(rec('desc:import-object', 6))) });
      runTurns(r);
      for (let i = 0; i < 2; i++) {
        const firstArg = g.pick([sym('fulfill'), sym('break'), 'fulfill']);
        const second = g.pick<SyrupValue>([rec('desc:import-object', 20 + i), rec('desc:import-promise', 22), rec('desc:export', 0), rec('desc:export', 9), 1n]);
        const len = g.int(4);
        S.receive(deliverOp(1, [firstArg, second, 'x'].slice(0, len), g.int(4) === 0 ? 0 : false, false));
        runTurns(r);
      }
      return plain({ out: r.out, state: S.state }, unit.Ref);
    },
  };
}

// ---------- family: two vats ----------

function twoVatCase(seed: number, flush: boolean): CompareCase {
  return {
    name: `two vats ${flush ? 'flush' : 'no flush'} ${seed}`,
    ids: ['SES-TURN-1', 'SES-RTE-1', 'SES-RTE-2', 'SES-RTE-3', 'SES-PRM-1', 'SES-NOT-1', 'SES-SND-2', 'SES-FL-1', 'SES-FL-2', 'SES-FL-3', 'SES-FL-4', 'SES-FL-5', 'SES-FL-6', 'SES-HS-3', 'SES-BOOT-1'],
    run(unit) {
      const g = new Prng(seed);
      const vats = [0, 1].map(() => recVat(unit));
      const objs = new Map<string, Unit.Ref>();
      const sess = vats.map((r, i) => openOn(r, { keyPair: kpOf(10 + i), location: locOf('v' + i), flush, fetch: (s) => objs.get(new TextDecoder().decode(s) + i) }));
      const got: unknown[] = [];
      const A = vats[0]; const B = vats[1]; const SA = sess[0]; const SB = sess[1];
      if (A === undefined || B === undefined || SA === undefined || SB === undefined) throw new Error('vats');
      const pumpOnce = (rand: boolean): boolean => {
        const acts: (() => void)[] = [];
        for (const [from, to, s] of [[A, B, SB], [B, A, SA]] as const) if (from.out.length > 0) acts.push(() => { const e = from.out.shift(); if (e !== undefined) s.receive(e.op); });
        for (const v of vats) if (v.turns.length > 0) acts.push(() => { const t = v.turns.shift(); t?.(); });
        if (acts.length === 0) return false;
        if (rand) g.pick(acts)(); else for (const a of acts) a();
        return true;
      };
      while (pumpOnce(false)) { /* handshake */ }
      const final = A.vat.makeObject((args) => { got.push(args[0]); return true; });
      objs.set('a0', A.vat.makeObject(() => final));
      const fetchB = (name: string, i: number): Unit.Ref => {
        const q = (i === 0 ? A : B).vat.send((i === 0 ? SA : SB).bootstrap(), [sym('fetch'), new TextEncoder().encode(name)], { answer: true });
        while (pumpOnce(false)) { /* fetch */ }
        const s = q === undefined ? undefined : (i === 0 ? A : B).vat.settlement(q);
        if (s === undefined || s.state !== 'fulfilled' || !(s.value instanceof unit.Ref)) throw new Error('fetch');
        return s.value;
      };
      const a2 = fetchB('a', 1);
      objs.set('b1', B.vat.makeObject(() => B.vat.send(a2, ['y'], { answer: true }) ?? false));
      const b = fetchB('b', 0);
      const q = A.vat.send(b, ['x'], { answer: true });
      if (q === undefined) throw new Error('q');
      A.vat.send(q, ['z']);
      let w = false;
      for (let i = 0; i < 10000; i++) {
        if (!w && g.int(8) === 0) { A.vat.send(q, ['w']); w = true; continue; }
        if (!pumpOnce(true)) { if (w) break; A.vat.send(q, ['w']); w = true; }
      }
      return plain({ got, states: [SA.state, SB.state] }, unit.Ref);
    },
  };
}

// ---------- the generator ----------

export function* cases(seed: number, count: number): Iterable<CompareCase> {
  let made = 0;
  const vec: CompareCase[] = [];
  SCRIPTS.forEach((s, si) => { s.rows.forEach((_, ri) => { vec.push(vectorCase(si, ri)); }); });
  for (const c of vec) { if (made >= count) return; made++; yield c; }
  const g = new Prng(seed);
  const families: (() => CompareCase)[] = [];
  let k = 0;
  families.push(() => handshakeCase(g.int(1 << 30)));
  families.push(() => countingCase(g.int(1 << 30)));
  const depths: [number, number, number][] = [];
  for (const L of [1, 2, 3, 7, 1000]) for (const d of [L - 1, L, L + 1]) for (let how = 0; how < 4; how++) if (d >= 0) depths.push([L, d, how]);
  let di = 0;
  families.push(() => { const x = depths[di++ % depths.length] ?? [1, 1, 0]; return depthCase(x[0], x[1], x[2]); });
  let ti2 = 0;
  families.push(() => thrownCase(ti2++ % THROWN.length));
  families.push(() => flushCase(g.int(1 << 30)));
  families.push(() => twoVatCase(g.int(1 << 30), true));
  families.push(() => twoVatCase(g.int(1 << 30), false));
  const names = new Set(vec.map((c) => c.name));
  while (made < count) {
    const f = families[k++ % families.length];
    if (f === undefined) return;
    const c = f();
    if (names.has(c.name)) { if (k > count * 4) return; continue; }
    names.add(c.name);
    made++;
    yield c;
  }
}

export function bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }> {
  const est = (unit: typeof Unit, extra: Partial<Unit.SessionOptions> = {}): { r: Rec; S: Unit.Session } => {
    const r = recVat(unit);
    const S = openOn(r, { keyPair: kpOf(1), location: locOf('me'), ...extra });
    S.receive(startOf(2, 'peer-p'));
    return { r, S };
  };
  return [
    {
      name: 'SES-NQ-3 pipelined on one pending answer', sizes: [1000, 8000],
      run(unit, n) {
        let o: Unit.Ref | undefined;
        const { r, S } = est(unit, { fetch: () => o });
        o = r.vat.makeObject(() => true);
        S.receive(deliverOp(0, [sym('fetch'), new Uint8Array([1])], 0, false));
        const a0 = td(descFromSyrup(rec('desc:answer', 0)));
        for (let i = 0; i < n; i++) S.receive({ type: 'op:deliver', to: a0, args: [BigInt(i)], answerPos: false, resolveMe: false });
        runTurns(r);
        return r.out.length;
      },
    },
    {
      name: 'SES-NQ-3 an args list with n import occurrences', sizes: [1000, 8000],
      run(unit, n) {
        const { r, S } = est(unit, { bootstrapMethods: () => true });
        S.receive(deliverOp(0, [sym('m'), ...Array.from({ length: n }, (_, i) => rec('desc:import-object', 1 + 2 * i))], false, false));
        runTurns(r);
        return r.out.length;
      },
    },
  ];
}
