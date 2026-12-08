// Helper, not a check: random multi-session scenarios (a fixed-seed PRNG), and an
// interpreter that plays one against an engine (the unit or the reference model)
// and records everything the contract makes observable, as plain data.
import { symbol, record, isList as isSyrupList, isStruct as isSyrupStruct, isRecord as isSyrupRecord } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { peerLocator } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import { buildStartSession, descToSyrup, descFromSyrup } from '../../messages/index.ts';
import type { Op, OpStartSession, TargetDesc, ImportDesc, DescHandoffGive } from '../../messages/index.ts';
import type { GEngine, GSession, GValue, GSettlement, HandoffDesc } from './engine.ts';

// ---------- PRNG ----------

export class Prng {
  private s: number;
  constructor(seed: number) { this.s = (seed >>> 0) ^ 0x9e3779b9; if (this.s === 0) this.s = 1; }
  next(): number { // xorshift32
    let x = this.s;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    this.s = x;
    return x;
  }
  int(n: number): number { return n <= 0 ? 0 : this.next() % n; }
  chance(p: number): boolean { return this.next() / 4294967296 < p; }
  pick<T>(xs: readonly T[]): T {
    const x = xs[this.int(xs.length)];
    if (x === undefined) throw new Error('empty pick');
    return x;
  }
  weighted<T>(xs: readonly (readonly [number, T])[]): T {
    const total = xs.reduce((n, [w]) => n + w, 0);
    let r = this.int(total);
    for (const [w, v] of xs) { if (r < w) return v; r -= w; }
    const last = xs[xs.length - 1];
    if (last === undefined) throw new Error('empty weighted');
    return last[1];
  }
}

// ---------- fixed material ----------

export const hex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
export const toHex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
export const sym = (s: string): symbol => symbol(s);
export const err = (s: string): SyrupValue => record(symbol('desc:error'), [s]);
export const VOID = record(symbol('void'), []);
export const E = (k: number): SyrupValue => record(symbol('desc:export'), [BigInt(k)]);
export const A = (n: number): SyrupValue => record(symbol('desc:answer'), [BigInt(n)]);
export const IO = (k: number): SyrupValue => record(symbol('desc:import-object'), [BigInt(k)]);
export const IP = (k: number): SyrupValue => record(symbol('desc:import-promise'), [BigInt(k)]);
export const tE = (k: number): TargetDesc => ({ type: 'desc:export', position: k });
export const tA = (n: number): TargetDesc => ({ type: 'desc:answer', position: n });
export const tIO = (k: number): ImportDesc => ({ type: 'desc:import-object', position: k });
export const tIP = (k: number): ImportDesc => ({ type: 'desc:import-promise', position: k });
export const deliver = (to: TargetDesc, args: readonly SyrupValue[], answerPos: number | false, resolveMe: ImportDesc | false): Op =>
  ({ type: 'op:deliver', to, args, answerPos, resolveMe });
export const listen = (to: TargetDesc, resolver: ImportDesc, wantsPartial = false): Op => ({ type: 'op:listen', to, resolver, wantsPartial });
export const gcE = (exportPositions: readonly number[], wireDeltas: readonly number[]): Op => ({ type: 'op:gc-exports', exportPositions, wireDeltas });
export const gcA = (answerPositions: readonly number[]): Op => ({ type: 'op:gc-answers', answerPositions });
export const abortOp = (reason: string): Op => ({ type: 'op:abort', reason });

export const SEED_S = '0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20';
export const SEED_P = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
export const SEED_X = '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb';
export const SEED_Y = 'c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7';
export const kp = (seed: string): KeyPair => keyPairFromSeed(hex(seed));
export const LOC_S = peerLocator('tcp-testing-only', 'session-s', [['host', '127.0.0.1'], ['port', '4001']]);
export const LOC_P = peerLocator('tcp-testing-only', 'peer-p', [['host', '127.0.0.1'], ['port', '4002']]);
export const LOC_X = peerLocator('tcp-testing-only', 'peer-x');
export const LOC_Y = peerLocator('tcp-testing-only', 'peer-y');

let cachedOwn: KeyPair | undefined;
export const ownKey = (): KeyPair => (cachedOwn ??= kp(SEED_S));
interface Peer { readonly loc: PeerLocator; readonly start: OpStartSession }
let cachedPeers: readonly Peer[] | undefined;
/** Three distinct peers with their own op:start-session (built once). */
export function peers(): readonly Peer[] {
  cachedPeers ??= [
    { loc: LOC_P, start: buildStartSession(kp(SEED_P).privateKey, LOC_P) },
    { loc: LOC_X, start: buildStartSession(kp(SEED_X).privateKey, LOC_X) },
    { loc: LOC_Y, start: buildStartSession(kp(SEED_Y).privateKey, LOC_Y) },
  ];
  return cachedPeers;
}
let cachedGive: DescHandoffGive | undefined;
export function giveDesc(): DescHandoffGive {
  cachedGive ??= {
    type: 'desc:handoff-give', receiverKey: kp(SEED_P).publicKey, exporterLocation: LOC_X,
    session: hex('11'.repeat(32)), gifterSide: hex('22'.repeat(32)), giftId: bytes('gift'),
  };
  return cachedGive;
}

// ---------- scenarios ----------

/** A Value the application passes: leaves, Refs by index into the known list, lists. */
export type ArgSpec =
  | { readonly k: 'str'; readonly v: string }
  | { readonly k: 'int'; readonly v: bigint }
  | { readonly k: 'sym'; readonly v: string }
  | { readonly k: 'ref'; readonly i: number; readonly pref: Pref }
  | { readonly k: 'list'; readonly items: readonly ArgSpec[] };

/** Which known Refs an index picks from (all of them when none matches). */
export type Pref = 'any' | 'remote' | 'resolver' | 'promise' | 'ipromise' | 'other';

export type Action =
  | { readonly a: 'open'; readonly expect: number | undefined }
  | { readonly a: 'start'; readonly s: number; readonly peer: number }
  | { readonly a: 'rx'; readonly s: number; readonly op: Op }
  | { readonly a: 'invalid'; readonly s: number }
  | { readonly a: 'disconnect'; readonly s: number }
  | { readonly a: 'abort'; readonly s: number }
  | { readonly a: 'boot'; readonly s: number }
  | { readonly a: 'send'; readonly t: number; readonly pref: Pref; readonly args: readonly ArgSpec[]; readonly answer: boolean }
  | { readonly a: 'when'; readonly r: number; readonly pref: Pref }
  | { readonly a: 'settle'; readonly r: number; readonly pref: Pref }
  | { readonly a: 'release'; readonly r: number; readonly pref: Pref }
  | { readonly a: 'resolve'; readonly r: number; readonly pref: Pref; readonly v: ArgSpec; readonly brk: boolean }
  | { readonly a: 'object' }
  | { readonly a: 'promise' }
  | { readonly a: 'turn'; readonly i: number }
  | { readonly a: 'drain' };

/** Export positions at or above this are placeholders: the (p - EXP_SEEN)-th export position, modulo
 *  their number, that the engine has written on that session so far (0 if none). */
export const EXP_SEEN = 1_000_000;

export type HookMode = 'none' | 'decline' | 'answer';
export interface Scenario {
  readonly seed: number;
  readonly hooks: HookMode;
  readonly bootstrapMethods: boolean;
  readonly actions: readonly Action[];
}

const FIXTURES = ['echo', 'first', 'pair', 'keep', 'fwd', 'boom', 'drop', 'nope', 'shared-p', 'shared-r', 'shared-p2', 'shared-r2'] as const;

/** A random scenario on one vat with two or three sessions. */
export function makeScenario(seed: number, length = 90): Scenario {
  const g = new Prng(seed);
  const nSess = 2 + g.int(2);
  const hooks = g.pick<HookMode>(['none', 'decline', 'answer', 'answer']);
  const actions: Action[] = [];
  // per-session generator bookkeeping (what a plausible peer would send)
  const nextAns: number[] = [];
  const kinds: Map<number, 'o' | 'p'>[] = [];
  const nextImp: number[] = [];
  const order = [0, 1, 2].slice(0, nSess);
  const peerOf = order.map((p) => (g.chance(0.08) ? g.int(3) : p));
  for (let s = 0; s < nSess; s++) {
    // mostly distinct peers; sometimes a wrong peer, a duplicate or crossed hellos
    const expect = g.chance(0.3) ? (g.chance(0.85) ? peerOf[s] : g.int(3)) : undefined;
    actions.push({ a: 'open', expect });
    nextAns.push(0); kinds.push(new Map()); nextImp.push(1);
  }
  for (let s = 0; s < nSess; s++) actions.push({ a: 'start', s, peer: peerOf[s] ?? 0 });
  const imp = (s: number, fresh: boolean): { k: number; o: boolean } => {
    const m = kinds[s] ?? new Map<number, 'o' | 'p'>();
    let k: number;
    if (fresh || g.chance(0.3)) { k = nextImp[s] ?? 1; nextImp[s] = k + 1; } else k = 1 + g.int(Math.max(1, (nextImp[s] ?? 1) - 1));
    let kind = m.get(k);
    if (kind === undefined) { kind = g.chance(0.3) ? 'p' : 'o'; m.set(k, kind); }
    if (g.chance(0.02)) kind = kind === 'o' ? 'p' : 'o';
    return { k, o: kind === 'o' };
  };
  const gone: Set<number>[] = Array.from({ length: nSess }, () => new Set<number>());
  const usedAns = (s: number): number => {
    for (let t = 0; t < 4; t++) { const n = g.int(Math.max(1, nextAns[s] ?? 0) + (g.chance(0.01) ? 2 : 0)); if (!(gone[s]?.has(n) ?? false) || t === 3) return n; }
    return 0;
  };
  const freshAns = (s: number): number => { const n = nextAns[s] ?? 0; nextAns[s] = n + 1; return n; };
  /** An export position: 0, a placeholder for one this side emitted (EXP_SEEN + i), or rarely any small one. */
  const exportPos = (): number => g.weighted([[2, 0], [12, EXP_SEEN + g.int(1000)], [1, 1 + g.int(8)]]);
  const peerArg = (s: number, depth: number): SyrupValue => g.weighted<() => SyrupValue>([
    [4, () => g.pick(['a', 'b', 'hello'])],
    [3, () => BigInt(g.int(10))],
    [2, () => sym(g.pick(['red', 'go', 'x']))],
    [6, () => { const i = imp(s, g.chance(0.5)); return i.o ? IO(i.k) : IP(i.k); }],
    [1, () => E(exportPos())],
    [1, () => ((nextAns[s] ?? 0) > 0 ? A(usedAns(s)) : E(0))],
    [1, () => (depth < 2 ? Array.from({ length: g.int(3) }, () => peerArg(s, depth + 1)) : 'deep')],
    [1, () => descToSyrup(giveDesc())],
    [1, () => record(sym('thing'), [peerArg(s, depth + 1)])],
  ])();
  const peerArgs = (s: number): SyrupValue[] => Array.from({ length: g.int(3) }, () => peerArg(s, 0));
  const answerOf = (s: number): { answerPos: number | false; resolveMe: ImportDesc | false } => {
    const answerPos = g.chance(0.5) ? (g.chance(0.95) ? freshAns(s) : usedAns(s)) : false;
    let resolveMe: ImportDesc | false = false;
    if (g.chance(0.45)) { const i = imp(s, true); resolveMe = i.o || g.chance(0.5) ? tIO(i.k) : tIP(i.k); }
    return { answerPos, resolveMe };
  };
  const target = (s: number): TargetDesc => (g.chance(0.5) && (nextAns[s] ?? 0) > 0 ? tA(usedAns(s)) : tE(exportPos()));
  const rxOp = (s: number): Op => g.weighted<() => Op>([
    [140, () => { const { answerPos, resolveMe } = answerOf(s); return deliver(tE(0), [sym('fetch'), bytes(g.pick(FIXTURES))], answerPos, resolveMe); }],
    [120, () => { const to = target(s); const args = peerArgs(s); const { answerPos, resolveMe } = answerOf(s); return deliver(to, args, answerPos, resolveMe); }],
    // a resolver message carries no answer: SES-RSV-1 leaves open whether the promise or the answer is resolved first
    [60, () => deliver(tE(exportPos()), [sym(g.pick(['fulfill', 'break'])), peerArg(s, 0)], false, false)],
    [10, () => { const { answerPos, resolveMe } = answerOf(s); return deliver(tE(0), [sym('other'), ...peerArgs(s)], answerPos, resolveMe); }],
    [50, () => { const to = target(s); const i = imp(s, true); return listen(to, i.o || g.chance(0.8) ? tIO(i.k) : tIP(i.k), g.chance(0.3)); }],
    [30, () => { const n = 1 + g.int(2); return gcE(Array.from({ length: n }, () => exportPos()), Array.from({ length: n }, () => (g.chance(0.85) ? 1 : 2))); }],
    [(nextAns[s] ?? 0) > 0 ? 20 : 0, () => { const n = usedAns(s); gone[s]?.add(n); return gcA([n]); }],
    [10, () => { const receiver = target(s); return { type: 'op:get', receiver, fieldName: 'f', newAnswerPos: freshAns(s) || freshAns(s) }; }],
    [3, () => g.weighted<Op>([[1, abortOp('bye')], [1, { type: 'op:flush', to: { type: 'desc:export', position: 0 }, confirm: tIO(1) }], [1, peers()[g.int(3)]?.start ?? abortOp('x')]])],
  ])();
  const appArg = (depth: number): ArgSpec => g.weighted<() => ArgSpec>([
    [3, () => ({ k: 'str', v: g.pick(['m', 'n']) })],
    [2, () => ({ k: 'int', v: BigInt(g.int(5)) })],
    [6, () => ({ k: 'ref', i: g.int(1000), pref: g.pick<Pref>(['any', 'remote', 'other', 'other', 'promise']) })],
    [1, () => (depth < 2 ? { k: 'list', items: [appArg(depth + 1)] } : { k: 'sym', v: 'z' })],
  ])();
  /** Each peer hands this side a few of its references, kept by the application. */
  const keepSome = (s: number): void => {
    const n = freshAns(s);
    actions.push({ a: 'rx', s, op: deliver(tE(0), [sym('fetch'), bytes('keep')], n, false) });
    const k = imp(s, true);
    const k2 = imp(s, true);
    actions.push({ a: 'rx', s, op: deliver(tA(n), [k.o ? IO(k.k) : IP(k.k), k2.o ? IO(k2.k) : IP(k2.k)], false, false) });
    actions.push({ a: 'drain' });
  };
  /** A shared local promise resolved by one peer with its own reference, and used by another
   *  peer (pipelined messages, a listen), in a random order. */
  const sharePattern = (): void => {
    const a = g.int(nSess);
    const b = (a + 1 + g.int(nSess - 1)) % nSess;
    const which = g.chance(0.5) ? '' : '2';
    const steps: (() => void)[] = [];
    const nb = freshAns(b);
    const resolveSteps = (): void => {
      const na = freshAns(a);
      actions.push({ a: 'rx', s: a, op: deliver(tE(0), [sym('fetch'), bytes('shared-r' + which)], na, false) });
      const k = imp(a, true);
      actions.push({ a: 'rx', s: a, op: deliver(tA(na), [sym(g.chance(0.85) ? 'fulfill' : 'break'), k.o ? IO(k.k) : IP(k.k)], false, false) });
    };
    actions.push({ a: 'rx', s: b, op: deliver(tE(0), [sym('fetch'), bytes('shared-p' + which)], nb, false) });
    steps.push(resolveSteps);
    steps.push(() => { const i = imp(b, true); actions.push({ a: 'rx', s: b, op: listen(tA(nb), tIO(i.k)) }); });
    steps.push(() => { const n2 = g.chance(0.5) ? freshAns(b) : false; actions.push({ a: 'rx', s: b, op: deliver(tA(nb), [sym('m'), ...peerArgs(b)], n2, false) }); });
    steps.push(() => { actions.push({ a: 'drain' }); });
    while (steps.length > 0) { const [f] = steps.splice(g.int(steps.length), 1); f?.(); if (g.chance(0.3)) actions.push({ a: 'turn', i: g.int(1000) }); }
  };
  for (let s = 0; s < nSess; s++) if (g.chance(0.7)) keepSome(s);
  const body = length - actions.length;
  for (let n = 0; n < body; n++) {
    const s = g.int(nSess);
    if (g.chance(0.04)) { sharePattern(); continue; }
    if (g.chance(0.02)) { keepSome(s); continue; }
    const act = g.weighted<() => Action>([
      [300, () => ({ a: 'rx', s, op: rxOp(s) })],
      [160, () => ({ a: 'turn', i: g.int(1000) })],
      [40, () => ({ a: 'drain' })],
      [100, () => {
        const args = Array.from({ length: g.int(3) }, () => appArg(0));
        const first = args[0];
        const resolverMsg = first !== undefined && first.k === 'sym';
        return { a: 'send', t: g.int(1000), pref: g.pick<Pref>(['any', 'remote', 'remote']), args, answer: !resolverMsg && g.chance(0.6) };
      }],
      [20, () => ({ a: 'send', t: g.int(1000), pref: 'resolver', args: [{ k: 'sym', v: g.pick(['fulfill', 'break']) }, appArg(1)], answer: false })],
      [50, () => ({ a: 'when', r: g.int(1000), pref: g.pick<Pref>(['any', 'remote', 'promise', 'ipromise']) })],
      [30, () => ({ a: 'settle', r: g.int(1000), pref: g.pick<Pref>(['any', 'remote', 'promise']) })],
      [50, () => ({ a: 'release', r: g.int(1000), pref: g.pick<Pref>(['any', 'remote', 'remote']) })],
      [30, () => ({ a: 'resolve', r: g.int(1000), pref: g.chance(0.9) ? 'resolver' : 'any', v: appArg(0), brk: g.chance(0.3) })],
      [20, () => ({ a: 'object' })],
      [20, () => ({ a: 'promise' })],
      [30, () => ({ a: 'boot', s })],
      [3, () => g.weighted<Action>([[1, { a: 'invalid', s }], [1, { a: 'disconnect', s }], [1, { a: 'abort', s }]])],
    ])();
    actions.push(act);
  }
  actions.push({ a: 'drain' });
  return { seed, hooks, bootstrapMethods: g.chance(0.5), actions };
}

// ---------- interpreter ----------

const LABEL_IO = symbol('desc:import-object');
const LABEL_IP = symbol('desc:import-promise');
const LABEL_E = symbol('desc:export');

function mapSyrup(x: SyrupValue, f: (r: SyrupValue) => SyrupValue | undefined): SyrupValue {
  const got = f(x);
  if (got !== undefined) return got;
  if (x instanceof Uint8Array || typeof x !== 'object') return x;
  if (isSyrupList(x)) return x.map((c) => mapSyrup(c, f));
  if (isSyrupStruct(x)) return { kind: 'struct', entries: x.entries.map(([k, v]) => [mapSyrup(k, f), mapSyrup(v, f)] as const) };
  if (isSyrupRecord(x)) return { kind: 'record', label: mapSyrup(x.label, f), fields: x.fields.map((c) => mapSyrup(c, f)) };
  return x;
}

/** Records in `exps` every export position the engine wrote in `op`, in order of first appearance. */
function noteExports(op: Op, exps: number[]): void {
  const add = (k: number): void => { if (k !== 0 && !exps.includes(k)) exps.push(k); };
  if (op.type === 'op:deliver') {
    mapSyrup(op.args, (r) => {
      if (isSyrupRecord(r) && (r.label === LABEL_IO || r.label === LABEL_IP)) {
        const k = r.fields[0];
        if (typeof k === 'bigint') add(Number(k));
        return r;
      }
      return undefined;
    });
    if (op.resolveMe !== false) add(op.resolveMe.position);
  }
  if (op.type === 'op:listen') add(op.resolver.position);
}

/** Replaces the placeholder export positions of a generated operation (see EXP_SEEN). */
export function resolveOp(op: Op, exps: readonly number[]): Op {
  const pos = (p: number): number => (p < EXP_SEEN ? p : exps.length === 0 ? 0 : (exps[(p - EXP_SEEN) % exps.length] ?? 0));
  const target = (d: TargetDesc): TargetDesc => (d.type === 'desc:export' ? tE(pos(d.position)) : d);
  const args = (a: readonly SyrupValue[]): readonly SyrupValue[] => a.map((v) => mapSyrup(v, (r) => {
    if (isSyrupRecord(r) && r.label === LABEL_E) {
      const k = r.fields[0];
      if (typeof k === 'bigint' && k >= BigInt(EXP_SEEN)) return E(pos(Number(k)));
      return r;
    }
    return undefined;
  }));
  switch (op.type) {
    case 'op:deliver': return { ...op, to: target(op.to), args: args(op.args) };
    case 'op:listen': return { ...op, to: target(op.to) };
    case 'op:get': return { ...op, receiver: target(op.receiver) };
    case 'op:gc-exports': return { ...op, exportPositions: op.exportPositions.map(pos) };
    default: return op;
  }
}

export type TraceEvent = readonly unknown[];

/** Plays `sc` against `eng` and returns the observable trace (plain data). */
export function play<R extends { readonly type: string }, S extends GSession<R>>(eng: GEngine<R, S>, sc: Scenario): TraceEvent[] {
  const trace: TraceEvent[] = [];
  const turns: (() => void)[] = [];
  const known: R[] = [];
  const index = new Map<R, number>();
  const sessions: S[] = [];
  const exps: number[][] = [];
  const sIdx = (s: S): number => sessions.indexOf(s);
  const learn = (r: R): number => {
    let i = index.get(r);
    if (i === undefined) { i = known.length; known.push(r); index.set(r, i); }
    return i;
  };
  const isList = (x: GValue<R>): x is readonly GValue<R>[] => Array.isArray(x);
  /** Canonical plain form of a Value; learns its Refs in walk order. Depth here is small. */
  const canon = (x: GValue<R>, depth = 0): unknown => {
    if (depth > 50) return ['deep'];
    if (eng.isRef(x)) return ['ref', learn(x), x.type];
    if (x instanceof Uint8Array) return ['bytes', toHex(x)];
    if (isList(x)) return ['list', Object.isFrozen(x) ? 'frozen' : 'UNFROZEN', ...x.map((c) => canon(c, depth + 1))];
    if (typeof x === 'symbol') return ['sym', Symbol.keyFor(x)];
    if (typeof x === 'object') {
      if ('kind' in x && x.kind === 'struct') {
        return ['struct', Object.isFrozen(x) && Object.isFrozen(x.entries) ? 'frozen' : 'UNFROZEN', ...x.entries.map(([k, v]) => [canon(k, depth + 1), canon(v, depth + 1)])];
      }
      if ('kind' in x && x.kind === 'record') {
        return ['record', Object.isFrozen(x) && Object.isFrozen(x.fields) ? 'frozen' : 'UNFROZEN', canon(x.label, depth + 1), ...x.fields.map((c) => canon(c, depth + 1))];
      }
      if ('type' in x) return ['handoff', descToSyrup(x)];
    }
    return x;
  };
  const canonSettlement = (s: GSettlement<R>): unknown => {
    const frozen = Object.isFrozen(s) ? 'frozen' : 'UNFROZEN';
    if (s.state === 'pending') return ['pending', frozen];
    if (s.state === 'fulfilled') return ['fulfilled', frozen, canon(s.value)];
    return ['broken', frozen, canon(s.reason)];
  };
  const attempt = (label: string, f: () => unknown): void => {
    try {
      const r = f();
      if (r !== undefined) trace.push(['ret', label, r]);
    } catch (e) {
      const code = eng.errorCode(e);
      if (code === undefined) {
        trace.push(['CRASH', label, e instanceof Error ? `${e.name}: ${e.message}` : String(e)]);
        throw new ScenarioCrash(trace);
      }
      trace.push(['throw', label, code]);
    }
  };
  // the session a remote Ref most likely belongs to (where it was first seen); only steers picks
  const tags = new Map<R, number>();
  const isRemoteRef = (r: R): boolean => r.type === 'import-object' || r.type === 'import-promise' || r.type === 'question';
  const prefers = (r: R, pref: Pref, avoid: number | undefined): boolean => {
    switch (pref) {
      case 'any': return true;
      case 'remote': return isRemoteRef(r);
      case 'resolver': return r.type === 'resolver';
      case 'promise': return r.type === 'promise';
      case 'ipromise': return r.type === 'import-promise';
      case 'other': { const t = tags.get(r); return isRemoteRef(r) && t !== undefined && t !== avoid; }
    }
  };
  const refAt = (i: number, pref: Pref = 'any', avoid?: number): R | undefined => {
    let c = known.filter((r) => prefers(r, pref, avoid));
    if (c.length === 0 && pref === 'other') c = known.filter(isRemoteRef);
    const from = c.length > 0 ? c : known;
    return from.length === 0 ? undefined : from[i % from.length];
  };
  const build = (a: ArgSpec, avoid: number | undefined): GValue<R> => {
    switch (a.k) {
      case 'str': case 'int': return a.v;
      case 'sym': return sym(a.v);
      case 'ref': return refAt(a.i, a.pref, avoid) ?? 'no-ref';
      case 'list': return a.items.map((x) => build(x, avoid));
    }
  };
  let hookCount = 0;
  const vat = eng.createVat({
    enqueue: (t) => { turns.push(t); trace.push(['enqueue', turns.length]); },
    ...(sc.hooks === 'none' ? {} : {
      exportHook: (ref: R, from: S, to: S): HandoffDesc | undefined => {
        trace.push(['exportHook', canon(ref), sIdx(from), sIdx(to)]);
        if (sc.hooks !== 'answer' || hookCount++ % 3 === 2) return undefined;
        if (hookCount % 2 === 0) {
          // SES-HOOK-3: a send on the Ref's own session, inside the hook
          attempt('hook-send', () => { vat.send(from.bootstrap(), [sym('deposit-gift'), bytes('gift'), ref]); });
        }
        return giveDesc();
      },
      importHook: (desc: HandoffDesc, session: S): GValue<R> | undefined => {
        trace.push(['importHook', descToSyrup(desc), sIdx(session)]);
        if (sc.hooks !== 'answer' || hookCount++ % 2 === 0) return undefined;
        return vat.makePromise().promise;
      },
    }),
  });
  const shared = [vat.makePromise(), vat.makePromise()];
  const fixtures = new Map<string, R>();
  const call = (name: string, f: (args: readonly GValue<R>[]) => GValue<R>): R =>
    vat.makeObject((args) => { trace.push(['call', name, canon(args)]); return f(args); });
  fixtures.set('echo', call('echo', (args) => args));
  fixtures.set('first', call('first', (args) => args[0] ?? 'none'));
  fixtures.set('pair', call('pair', () => { const p = vat.makePromise(); return [p.promise, p.resolver]; }));
  const keeps: R[] = [];
  /** 'keep' fetched on session i: tags the remote Refs it receives with i. */
  const keepFor = (i: number): R => {
    let k = keeps[i];
    if (k === undefined) {
      k = call(`keep${String(i)}`, (args) => {
        for (const a of args) if (eng.isRef(a) && isRemoteRef(a) && !tags.has(a)) tags.set(a, i);
        return true;
      });
      keeps[i] = k;
    }
    return k;
  };
  fixtures.set('fwd', call('fwd', (args) => {
    const t = args[0];
    if (!eng.isRef(t)) return 'not a ref';
    let out: R | undefined;
    attempt('fwd-send', () => { out = vat.send(t, args.slice(1), { answer: true }); });
    return out ?? 'failed';
  }));
  fixtures.set('boom', call('boom', () => { throw new Error('boom'); }));
  fixtures.set('drop', call('drop', (args) => {
    for (const a of args) if (eng.isRef(a)) attempt('drop-release', () => { vat.release(a); });
    return args;
  }));
  const s0 = shared[0];
  const s1 = shared[1];
  if (s0 !== undefined && s1 !== undefined) {
    fixtures.set('shared-p', s0.promise); fixtures.set('shared-r', s0.resolver);
    fixtures.set('shared-p2', s1.promise); fixtures.set('shared-r2', s1.resolver);
  }
  for (const r of fixtures.values()) learn(r);
  let label = 0;
  const statesKey = (): string => JSON.stringify([
    sessions.map((s) => [s.state, s.endReason ?? null, s.sessionId === undefined ? null : toHex(s.sessionId)]),
    vat.sessions.map(sIdx),
  ]);
  let lastStates = '';
  const runTurn = (i: number): void => {
    if (turns.length === 0) return;
    const [t] = turns.splice(i % turns.length, 1);
    trace.push(['run', i % (turns.length + 1)]);
    if (t !== undefined) attempt('turn', () => { t(); });
  };
  sc.actions.forEach((act, n) => {
    const sess = (s: number): S | undefined => sessions[s % Math.max(1, sessions.length)];
    switch (act.a) {
      case 'open': {
        const i = sessions.length;
        const seen: number[] = [];
        exps.push(seen);
        const expected = act.expect === undefined ? undefined : peers()[act.expect]?.loc;
        const s = vat.openSession({
          keyPair: ownKey(), location: LOC_S,
          output: (op) => { trace.push(['out', i, op]); noteExports(op, seen); },
          onEnd: (reason) => { trace.push(['end', i, reason]); },
          onEstablished: () => { trace.push(['established', i]); },
          fetch: (swiss) => {
            const name = new TextDecoder().decode(swiss);
            trace.push(['fetch', i, name]);
            if (name === 'nope') return undefined;
            if (name === 'keep') return keepFor(i);
            return fixtures.get(name);
          },
          ...(sc.bootstrapMethods && i !== 1 ? { bootstrapMethods: (args: readonly GValue<R>[]): GValue<R> => { trace.push(['bootstrapMethods', i, canon(args)]); return BigInt(args.length); } } : {}),
          ...(expected === undefined ? {} : { expectedPeer: expected }),
        });
        sessions.push(s);
        break;
      }
      case 'start': { const s = sess(act.s); const p = peers()[act.peer]; if (s !== undefined && p !== undefined) s.receive(p.start); break; }
      case 'rx': sess(act.s)?.receive(resolveOp(act.op, exps[act.s % Math.max(1, exps.length)] ?? [])); break;
      case 'invalid': sess(act.s)?.receiveInvalid(new Error('frame')); break;
      case 'disconnect': sess(act.s)?.disconnected(); break;
      case 'abort': sess(act.s)?.abort('app abort'); break;
      case 'boot': { const s = sess(act.s); if (s !== undefined) attempt(`boot${String(n)}`, () => { const b = s.bootstrap(); tags.set(b, act.s % sessions.length); return canon(b); }); break; }
      case 'send': {
        const t = refAt(act.t, act.pref);
        if (t === undefined) break;
        const tt = tags.get(t);
        const args = act.args.map((x) => build(x, tt));
        attempt(`send${String(n)}`, () => {
          const r = vat.send(t, args, act.answer ? { answer: true } : {});
          if (r === undefined) return ['undefined'];
          if (tt !== undefined && !tags.has(r)) tags.set(r, tt);
          return canon(r);
        });
        break;
      }
      case 'when': {
        const r = refAt(act.r, act.pref);
        if (r === undefined) break;
        const l = label++;
        attempt(`when${String(n)}`, () => { vat.whenSettled(r, (s) => { trace.push(['settled', l, canonSettlement(s)]); }); });
        break;
      }
      case 'settle': { const r = refAt(act.r, act.pref); if (r !== undefined) attempt(`settle${String(n)}`, () => canonSettlement(vat.settlement(r))); break; }
      case 'release': { const r = refAt(act.r, act.pref); if (r !== undefined) attempt(`release${String(n)}`, () => { vat.release(r); }); break; }
      case 'resolve': {
        const r = refAt(act.r, act.pref);
        if (r === undefined) break;
        const v = build(act.v, undefined);
        attempt(`resolve${String(n)}`, () => { if (act.brk) vat.breakPromise(r, v); else vat.resolve(r, v); });
        break;
      }
      case 'object': { const r = vat.makeObject((args) => { trace.push(['call', 'app-object', canon(args)]); return args[0] ?? 'none'; }); trace.push(['ret', 'object', canon(r)]); break; }
      case 'promise': { const p = vat.makePromise(); trace.push(['ret', 'promise', canon(p.promise), canon(p.resolver), Object.isFrozen(p)]); break; }
      case 'turn': runTurn(act.i); break;
      case 'drain': { let k = 0; while (turns.length > 0 && k++ < 2000) runTurn(0); break; }
    }
    const st = statesKey();
    if (st !== lastStates) { trace.push(['states', st]); lastStates = st; }
  });
  // final state of every known Ref
  for (let i = 0; i < known.length; i++) {
    const r = known[i];
    if (r !== undefined) attempt(`final${String(i)}`, () => canonSettlement(vat.settlement(r)));
  }
  return trace;
}

export class ScenarioCrash extends Error {
  readonly trace: TraceEvent[];
  constructor(trace: TraceEvent[]) { super('engine threw something other than a SessionError'); this.trace = trace; }
}

/** The trace, or the trace up to a crash with the crash as its last event. */
export function playSafe<R extends { readonly type: string }, S extends GSession<R>>(eng: GEngine<R, S>, sc: Scenario): TraceEvent[] {
  try { return play(eng, sc); } catch (e) {
    if (e instanceof ScenarioCrash) return e.trace;
    return [['CRASH', 'scenario', e instanceof Error ? `${e.name}: ${e.message}` : String(e)]];
  }
}

export const typedDesc = descFromSyrup;
