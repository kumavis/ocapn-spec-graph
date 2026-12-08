// Lockstep driver: the same actions applied to the unit and to the reference
// model, each engine's observable events written to a log in canonical text,
// the two logs compared after every action. The generator chooses actions from
// the model's state (never from the unit's), with a seeded PRNG.
import { symbol, record } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { peerLocator } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import { buildStartSession, descToSyrup } from '../../messages/index.ts';
import type { Op, TargetDesc, ImportDesc, DescHandoffGive, DescExport } from '../../messages/index.ts';
import type { EngineG, RefShape, SessionG, VatG, ValueG, HandoffDescG, SessionOptionsG } from './api.ts';
import { Registry, canon, canonOp, canonSettlement, hex } from './canon.ts';
import * as Model from './model.ts';

// ------------------------------------------------------------------ PRNG

export class Prng {
  private s: number;
  constructor(seed: number) { this.s = (seed >>> 0) || 0x9e3779b9; }
  next(): number {
    // mulberry32
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number { return Math.floor(this.next() * n); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(xs: readonly T[]): T | undefined { return xs.length === 0 ? undefined : xs[this.int(xs.length)]; }
  weighted<T>(items: readonly (readonly [number, T])[]): T | undefined {
    let total = 0;
    for (const [w] of items) total += w;
    let x = this.next() * total;
    for (const [w, v] of items) { if (x < w) return v; x -= w; }
    return items[items.length - 1]?.[1];
  }
}

// --------------------------------------------------------------- fixtures

const hexBytes = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
export const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
export const SEEDS = {
  S: '0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20',
  P: '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60',
  X: '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb',
  Y: 'c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7',
} as const;
export type SeedName = keyof typeof SEEDS;
const KP = new Map<SeedName, KeyPair>();
export function kp(n: SeedName): KeyPair {
  let k = KP.get(n);
  if (!k) { k = keyPairFromSeed(hexBytes(SEEDS[n])); KP.set(n, k); }
  return k;
}
export const LOCS = {
  S: peerLocator('tcp-testing-only', 'session-s', [['host', '127.0.0.1'], ['port', '4001']]),
  P: peerLocator('tcp-testing-only', 'peer-p', [['host', '127.0.0.1'], ['port', '4002']]),
  X: peerLocator('tcp-testing-only', 'peer-x'),
  Y: peerLocator('tcp-testing-only', 'peer-y'),
} as const;
export type LocName = keyof typeof LOCS;
const STARTS = new Map<string, Op>();
export function start(key: SeedName, loc: LocName): Op {
  const k = `${key}/${loc}`;
  let op = STARTS.get(k);
  if (!op) { op = buildStartSession(kp(key).privateKey, LOCS[loc]); STARTS.set(k, op); }
  return op;
}
export function badStart(): Op {
  const a = start('P', 'P');
  const b = start('X', 'P');
  if (a.type !== 'op:start-session' || b.type !== 'op:start-session') throw new Error('start');
  return Object.freeze({ ...a, acceptableLocationSig: b.acceptableLocationSig });
}

export const sym = (s: string): symbol => symbol(s);
export const errRec = (s: string): SyrupValue => record(symbol('desc:error'), [s]);
export const IO = (k: number): SyrupValue => descToSyrup({ type: 'desc:import-object', position: k });
export const IP = (k: number): SyrupValue => descToSyrup({ type: 'desc:import-promise', position: k });
export const E = (k: number): SyrupValue => descToSyrup({ type: 'desc:export', position: k });
export const A = (n: number): SyrupValue => descToSyrup({ type: 'desc:answer', position: n });
export const giveDesc = (n: number): DescHandoffGive => Object.freeze({
  type: 'desc:handoff-give', receiverKey: kp('P').publicKey, exporterLocation: LOCS.X,
  session: new Uint8Array(32).fill(0x11), gifterSide: new Uint8Array(32).fill(0x22), giftId: bytes(`g${n}`),
});
export const GIVE_SYRUP = descToSyrup(giveDesc(0));

// ------------------------------------------------------------- behaviours

export type Beh = 'echo' | 'first' | 'throw' | 'const' | 'pair' | 'promise' | 'release' | 'keep' | 'fwd' | 'fwd0' | 'fwd1' | 'fwd2' | 'foreign' | 'deep' | 'count';
export const FIXTURES: readonly Beh[] = ['echo', 'first', 'throw', 'pair', 'promise', 'release', 'keep', 'fwd', 'fwd0', 'fwd1', 'fwd2', 'foreign', 'deep'];

/** A Value template: refs by registry index. */
export type Tmpl = { readonly r: number } | { readonly l: readonly Tmpl[] } | { readonly rec: string; readonly f: readonly Tmpl[] } | { readonly st: readonly (readonly [Tmpl, Tmpl])[] } | { readonly v: SyrupValue };

export interface SessionSpec {
  readonly key: SeedName;
  readonly expectedPeer?: LocName;
  readonly flush: boolean;
  readonly bootstrapMethods: boolean;
}

export type Action =
  | { readonly k: 'open'; readonly spec: SessionSpec }
  | { readonly k: 'recv'; readonly s: number; readonly op: Op; readonly note?: string }
  | { readonly k: 'recvMany'; readonly s: number; readonly ops: readonly Op[]; readonly note?: string }
  | { readonly k: 'invalid'; readonly s: number }
  | { readonly k: 'disconnect'; readonly s: number }
  | { readonly k: 'abort'; readonly s: number; readonly reason: string }
  | { readonly k: 'turn'; readonly i: number }
  | { readonly k: 'runAll' }
  | { readonly k: 'send'; readonly target: number; readonly args: readonly Tmpl[]; readonly answer: boolean | undefined }
  | { readonly k: 'resolve'; readonly resolver: number; readonly value: Tmpl; readonly brk: boolean }
  | { readonly k: 'when'; readonly ref: number; readonly label: string }
  | { readonly k: 'release'; readonly ref: number }
  | { readonly k: 'settle'; readonly ref: number }
  | { readonly k: 'makeObject'; readonly beh: Beh }
  | { readonly k: 'makePromise' }
  | { readonly k: 'bootstrap'; readonly s: number }
  | { readonly k: 'foreign'; readonly target: number };

export interface HookConfig { readonly exportHook: boolean; readonly deposit: boolean; readonly importHook: boolean }

// --------------------------------------------------------------------- side

export class Side<R extends RefShape & object, S extends SessionG<R>> {
  readonly api: EngineG<R, S>;
  readonly log: string[] = [];
  readonly turns: (() => void)[] = [];
  readonly reg: Registry<R>;
  readonly sessions: S[] = [];
  readonly vat: VatG<R, S>;
  readonly other: VatG<R, S>;
  readonly fixtures = new Map<string, R>();
  hookCalls = 0;
  importCalls = 0;
  readonly hooks: HookConfig;

  constructor(api: EngineG<R, S>, hooks: HookConfig) {
    this.api = api;
    this.hooks = hooks;
    const isRef = (x: unknown): x is R => x instanceof api.Ref;
    this.reg = new Registry<R>(isRef, (r) => r.type, (t) => { this.log.push(t); });
    const opts: Parameters<EngineG<R, S>['createVat']>[0] = {
      enqueue: (turn) => { this.log.push('enq'); this.turns.push(turn); },
      ...(hooks.exportHook ? { exportHook: (ref: R, from: S, to: S): HandoffDescG | undefined => this.exportHook(ref, from, to) } : {}),
      ...(hooks.importHook ? { importHook: (d: HandoffDescG, s: S): ValueG<R> | undefined => this.importHook(d, s) } : {}),
    };
    this.vat = api.createVat(opts);
    this.other = api.createVat({ enqueue: () => { /* never run */ } });
    for (const f of FIXTURES) {
      const r = this.vat.makeObject(this.handler(`fix:${f}`, f));
      this.fixtures.set(f, r);
      this.log.push(`fixture ${f} ${canon(r, this.reg)}`);
    }
  }

  sIdx(s: S): number { return this.sessions.indexOf(s); }

  exportHook(ref: R, from: S, to: S): HandoffDescG | undefined {
    const n = this.hookCalls++;
    this.log.push(`xhook#${n} ${canon(ref, this.reg)} ${this.sIdx(from)} ${this.sIdx(to)}`);
    if (n % 3 === 2) return undefined;
    if (this.hooks.deposit && from.state === 'established') {
      this.log.push(`deposit-ret ${this.callText(() => this.vat.send(from.bootstrap(), [sym('deposit-gift'), bytes(`g${n}`), ref]))}`);
    }
    return giveDesc(n);
  }

  importHook(d: HandoffDescG, s: S): ValueG<R> | undefined {
    const n = this.importCalls++;
    this.log.push(`ihook#${n} ${canon(d, this.reg)} ${this.sIdx(s)}`);
    return n % 2 === 0 ? undefined : `imported-${n}`;
  }

  callText(f: () => unknown): string {
    try {
      return `ret ${canon(f(), this.reg)}`;
    } catch (e) {
      if (e instanceof this.api.SessionError && typeof e === 'object' && e !== null && 'code' in e) return `throw SessionError ${String(e.code)}`;
      return `throw OTHER ${e instanceof Error ? e.name : typeof e}`;
    }
  }

  handler(name: string, beh: Beh): (args: readonly ValueG<R>[]) => ValueG<R> {
    return (args) => {
      this.log.push(`call ${name} ${canon(args, this.reg)} frozen=${String(Object.isFrozen(args))}`);
      switch (beh) {
        case 'echo': return args;
        case 'first': return args[0] ?? 'none';
        case 'throw': throw new Error('boom');
        case 'const': return 'c';
        case 'count': return BigInt(args.length);
        case 'pair': { const p = this.vat.makePromise(); this.log.push(`mk ${canon([p.promise, p.resolver], this.reg)}`); return [p.promise, p.resolver]; }
        case 'promise': { const p = this.vat.makePromise(); this.log.push(`mk ${canon([p.promise, p.resolver], this.reg)}`); return p.promise; }
        case 'release': {
          for (const a of args) if (this.reg.isRef(a)) this.log.push(`rel ${this.callText(() => { this.vat.release(a); })}`);
          return true;
        }
        case 'keep': return true;
        case 'fwd': {
          const t = args[0];
          if (!this.reg.isRef(t)) return 'none';
          let out: ValueG<R> = 'failed';
          this.log.push(`fwd ${this.callText(() => { const q = this.vat.send(t, ['fwd'], { answer: true }); if (q !== undefined) out = q; return q; })}`);
          return out;
        }
        case 'fwd0': case 'fwd1': case 'fwd2': {
          const j = Number(beh.slice(3));
          const s = this.sessions[j];
          if (!s) return 'nosession';
          let out: ValueG<R> = 'failed';
          this.log.push(`fwd ${this.callText(() => { const q = this.vat.send(s.bootstrap(), [sym('y')], { answer: true }); if (q !== undefined) out = q; return q; })}`);
          return out;
        }
        case 'foreign': return this.other.makeObject(() => 1n);
        case 'deep': { let x: ValueG<R> = 1n; for (let i = 0; i < 1001; i++) x = [x]; return x; }
      }
    };
  }

  open(spec: SessionSpec): void {
    const idx = this.sessions.length;
    const options: SessionOptionsG<R> = {
      keyPair: kp(spec.key),
      location: LOCS.S,
      output: (op) => { this.log.push(`out${idx} ${canonOp(op)}`); },
      fetch: (swiss) => {
        const name = new TextDecoder().decode(swiss);
        this.log.push(`fetch${idx} ${name}`);
        return this.fixtures.get(name);
      },
      onEstablished: () => { this.log.push(`est${idx}`); },
      onEnd: (reason) => { this.log.push(`end${idx} ${reason}`); },
      flush: spec.flush,
      ...(spec.expectedPeer !== undefined ? { expectedPeer: LOCS[spec.expectedPeer] } : {}),
      ...(spec.bootstrapMethods ? { bootstrapMethods: this.handler(`bm${idx}`, 'count') } : {}),
    };
    this.log.push(`open ${this.callText(() => { this.sessions.push(this.vat.openSession(options)); return 0n; })}`);
  }

  inst(t: Tmpl): ValueG<R> {
    if ('r' in t) { const r = this.reg.refs[t.r]; if (r === undefined) throw new Error('bad ref index'); return r; }
    if ('l' in t) return t.l.map((x) => this.inst(x));
    if ('rec' in t) return { kind: 'record', label: sym(t.rec), fields: t.f.map((x) => this.inst(x)) };
    if ('st' in t) return { kind: 'struct', entries: t.st.map(([a, b]) => [this.inst(a), this.inst(b)] as const) };
    return t.v;
  }

  apply(a: Action): void {
    const sess = (i: number): S => { const s = this.sessions[i]; if (!s) throw new Error('bad session'); return s; };
    const ref = (i: number): R => { const r = this.reg.refs[i]; if (r === undefined) throw new Error('bad ref'); return r; };
    switch (a.k) {
      case 'open': this.open(a.spec); break;
      case 'recv': this.log.push(`recv ${this.callText(() => { sess(a.s).receive(a.op); })}`); break;
      case 'recvMany': for (const op of a.ops) this.log.push(`recv ${this.callText(() => { sess(a.s).receive(op); })}`); break;
      case 'invalid': this.log.push(`invalid ${this.callText(() => { sess(a.s).receiveInvalid(new Error('frame')); })}`); break;
      case 'disconnect': this.log.push(`disc ${this.callText(() => { sess(a.s).disconnected(); })}`); break;
      case 'abort': this.log.push(`abort ${this.callText(() => { sess(a.s).abort(a.reason); })}`); break;
      case 'turn': {
        const t = this.turns.splice(a.i, 1)[0];
        if (!t) throw new Error('no turn');
        this.log.push(`turn ${this.callText(() => { t(); })}`);
        break;
      }
      case 'runAll': {
        let n = 0;
        while (this.turns.length > 0 && n < 500) {
          const t = this.turns.shift();
          if (t) this.log.push(`turn ${this.callText(() => { t(); })}`);
          n++;
        }
        break;
      }
      case 'send': this.log.push(`send ${this.callText(() => this.vat.send(ref(a.target), a.args.map((x) => this.inst(x)), a.answer === undefined ? undefined : { answer: a.answer }))}`); break;
      case 'resolve':
        this.log.push(`resolve ${this.callText(() => { if (a.brk) this.vat.breakPromise(ref(a.resolver), this.inst(a.value)); else this.vat.resolve(ref(a.resolver), this.inst(a.value)); })}`);
        break;
      case 'when':
        this.log.push(`when ${this.callText(() => { this.vat.whenSettled(ref(a.ref), (s) => { this.log.push(`cb ${a.label} ${canonSettlement(s, this.reg)} frozen=${String(Object.isFrozen(s))}`); }); })}`);
        break;
      case 'release': this.log.push(`release ${this.callText(() => { this.vat.release(ref(a.ref)); })}`); break;
      case 'settle': this.log.push(`settle ${this.callText(() => canonSettlement(this.vat.settlement(ref(a.ref)), this.reg))}`); break;
      case 'makeObject': this.log.push(`makeObject ${this.callText(() => this.vat.makeObject(this.handler(`obj${this.reg.refs.length}`, a.beh)))}`); break;
      case 'makePromise': this.log.push(`makePromise ${this.callText(() => { const p = this.vat.makePromise(); return [p.promise, p.resolver, Object.isFrozen(p)]; })}`); break;
      case 'bootstrap': this.log.push(`bootstrap ${this.callText(() => sess(a.s).bootstrap())}`); break;
      case 'foreign': this.log.push(`foreign ${this.callText(() => this.vat.send(ref(a.target), [this.other.makeObject(() => 1n)]))}`); break;
    }
  }

  /** State visible through the contract after an action. */
  snapshot(): string {
    const parts: string[] = [];
    this.sessions.forEach((s, i) => {
      parts.push(`s${i}:${s.state}:${s.endReason ?? '-'}:${s.sessionId ? hex(s.sessionId) : '-'}:${s.peerPublicKey ? hex(s.peerPublicKey) : '-'}:${s.peerLocation ? s.peerLocation.designator : '-'}`);
    });
    parts.push(`sessions=${this.vat.sessions.map((s) => this.sIdx(s)).join(',')} frozen=${String(Object.isFrozen(this.vat.sessions))}`);
    parts.push(`turns=${this.turns.length}`);
    const n = this.reg.refs.length;
    for (let i = 0; i < n; i++) {
      const r = this.reg.refs[i];
      if (r === undefined) continue;
      parts.push(`R${i}=${this.callText(() => canonSettlement(this.vat.settlement(r), this.reg))}`);
    }
    return parts.join(' ');
  }
}

// ----------------------------------------------------------------- ops

export const deliverOp = (to: TargetDesc, args: readonly SyrupValue[], answerPos: number | false, resolveMe: ImportDesc | false): Op =>
  Object.freeze({ type: 'op:deliver', to, args: Object.freeze([...args]), answerPos, resolveMe });
export const ex = (k: number): DescExport => Object.freeze({ type: 'desc:export', position: k });
export const an = (n: number): TargetDesc => Object.freeze({ type: 'desc:answer', position: n });
export const io = (k: number): ImportDesc => Object.freeze({ type: 'desc:import-object', position: k });
export const ip = (k: number): ImportDesc => Object.freeze({ type: 'desc:import-promise', position: k });

// ------------------------------------------------------------- generator

export interface Profile {
  readonly sessions: readonly SessionSpec[];
  readonly hooks: HookConfig;
  /** weights */
  readonly fault: number;
  readonly app: number;
  readonly ending: number;
  readonly holderBias: number;
}

interface PeerState { nextImport: number; nextAnswer: number }

export interface Stats { [key: string]: number }
const bump = (st: Stats, k: string): void => { st[k] = (st[k] ?? 0) + 1; };

export class Generator {
  readonly rnd: Prng;
  readonly profile: Profile;
  readonly model: Side<Model.Ref, Model.ModelSession>;
  readonly peers: PeerState[] = [];
  readonly stats: Stats;
  labels = 0;

  constructor(seed: number, profile: Profile, model: Side<Model.Ref, Model.ModelSession>, stats: Stats) {
    this.rnd = new Prng(seed);
    this.profile = profile;
    this.model = model;
    this.stats = stats;
  }

  /** The actions that open the profile's sessions and establish them with distinct peers. */
  setup(): Action[] {
    const out: Action[] = [];
    const peers: [SeedName, LocName][] = [['P', 'P'], ['X', 'X'], ['Y', 'Y']];
    this.profile.sessions.forEach((spec, i) => {
      out.push({ k: 'open', spec });
      const [key, loc] = peers[i] ?? ['Y', 'Y'];
      out.push({ k: 'recv', s: i, op: start(key, loc) });
      this.peers.push({ nextImport: 1, nextAnswer: 0 });
    });
    return out;
  }

  liveSessions(): number[] {
    const out: number[] = [];
    this.model.sessions.forEach((s, i) => { if (s.state === 'established') out.push(i); });
    return out;
  }

  freshImport(i: number): number {
    const p = this.peers[i];
    if (!p) return 1;
    return p.nextImport++;
  }

  freshAnswer(i: number): number {
    const p = this.peers[i];
    const view = Model.inspect(this.sess(i));
    if (!p) return 0;
    while (view.answers.includes(p.nextAnswer)) p.nextAnswer++;
    return p.nextAnswer++;
  }

  sess(i: number): Model.ModelSession {
    const s = this.model.sessions[i];
    if (!s) throw new Error('no session');
    return s;
  }

  /** An import descriptor for session i: fresh, reused, or (rarely) of the wrong kind. */
  importDesc(i: number, allowWrong: boolean): ImportDesc {
    const view = Model.inspect(this.sess(i));
    const live = view.imports.filter((x) => x.pos >= 1);
    const r = this.rnd.next();
    if (r < 0.6 || live.length === 0) return this.rnd.chance(0.75) ? io(this.freshImport(i)) : ip(this.freshImport(i));
    const e = this.rnd.pick(live);
    if (!e) return io(this.freshImport(i));
    const wrong = allowWrong && this.rnd.chance(0.15);
    const kind = (e.kind === 'import-object') !== wrong ? 'object' : 'promise';
    if (wrong) bump(this.stats, 'wrong-kind');
    return kind === 'object' ? io(e.pos) : ip(e.pos);
  }

  /** A target on session i: bootstrap, a live export, a live answer, or (if allowed) a dead one. */
  target(i: number, allowBad: boolean): TargetDesc {
    const view = Model.inspect(this.sess(i));
    if (allowBad && this.rnd.chance(0.1)) {
      bump(this.stats, 'bad-target');
      return this.rnd.chance(0.5) ? ex(1000 + this.rnd.int(5)) : an(1000 + this.rnd.int(5));
    }
    const choices: TargetDesc[] = [ex(0)];
    for (const e of view.exports) choices.push(ex(e.pos));
    for (const n of view.answers) choices.push(an(n));
    return this.rnd.pick(choices) ?? ex(0);
  }

  argItem(i: number, depth: number, allowBad: boolean): SyrupValue {
    const view = Model.inspect(this.sess(i));
    const k = this.rnd.int(10);
    switch (k) {
      case 0: return 'str';
      case 1: return BigInt(this.rnd.int(5));
      case 2: return bytes('b');
      case 3: case 4: { const d = this.importDesc(i, allowBad); return descToSyrup(d); }
      case 5: {
        const e = this.rnd.pick(view.exports);
        return e ? E(e.pos) : E(0);
      }
      case 6: {
        const n = this.rnd.pick(view.answers);
        return n !== undefined ? A(n) : sym('nil');
      }
      case 7: return depth < 2 ? [this.argItem(i, depth + 1, allowBad), this.argItem(i, depth + 1, allowBad)] : 'leaf';
      case 8: return this.rnd.chance(0.5) ? GIVE_SYRUP : record(sym('tagged'), [this.argItem(i, depth + 1, allowBad)]);
      default:
        if (allowBad && this.rnd.chance(0.3)) { bump(this.stats, 'bad-desc'); return record(sym('desc:export'), [-1n]); }
        return sym('s');
    }
  }

  args(i: number, allowBad: boolean): SyrupValue[] {
    const n = this.rnd.int(4);
    const out: SyrupValue[] = [];
    for (let j = 0; j < n; j++) out.push(this.argItem(i, 0, allowBad));
    return out;
  }

  answerPos(i: number, allowBad: boolean): number | false {
    const view = Model.inspect(this.sess(i));
    if (allowBad && view.answers.length > 0 && this.rnd.chance(0.1)) { bump(this.stats, 'answer-in-use'); return view.answers[0] ?? 0; }
    return this.rnd.chance(0.55) ? this.freshAnswer(i) : false;
  }

  resolveMe(i: number, allowBad: boolean): ImportDesc | false {
    return this.rnd.chance(0.6) ? this.importDesc(i, allowBad) : false;
  }

  /** An op from the peer of session i. */
  peerOp(i: number): Action {
    const bad = this.rnd.chance(this.profile.fault);
    const view = Model.inspect(this.sess(i));
    const resolvers = view.exports.filter((e) => e.resolverWithPromise);
    const kind = this.rnd.weighted<string>([
      [6, 'fetch'], [8, 'chain'], [8, 'deliver'], [5, 'answer'], [4, 'listen'], [2, 'gcE'], [view.answers.length > 0 || bad ? 1 : 0, 'gcA'],
      [view.outstanding.length > 0 ? 8 : 0, 'response'],
      [resolvers.length > 0 ? 3 : 0, 'flush'],
      [this.profile.holderBias, 'holder'],
      [bad ? 4 : 0, 'flushBad'],
      [bad ? 1 : 0, 'unsupported'],
      [bad ? 1 : 0, 'start'],
    ]) ?? 'deliver';
    switch (kind) {
      case 'fetch': {
        const name = this.rnd.pick(FIXTURES) ?? 'echo';
        const args: SyrupValue[] = this.rnd.chance(0.05) ? [sym('fetch')] : [sym('fetch'), bytes(this.rnd.chance(0.05) ? 'nope' : name)];
        return { k: 'recv', s: i, op: deliverOp(ex(0), args, this.answerPos(i, false), this.resolveMe(i, false)), note: 'fetch' };
      }
      case 'chain': {
        // fetch a forwarding fixture into a fresh answer, then pipeline on it asking for an answer with a resolver
        const name = this.rnd.pick<string>(['first', 'first', 'fwd', 'fwd0', 'fwd1', 'fwd2', 'promise', 'echo']) ?? 'first';
        const n = this.freshAnswer(i);
        const m = this.freshAnswer(i);
        const argChoices: SyrupValue[][] = [[IO(this.freshImport(i))], [IP(this.freshImport(i))], [A(n)]];
        const view2 = Model.inspect(this.sess(i));
        const someAnswer = this.rnd.pick(view2.answers);
        if (someAnswer !== undefined) argChoices.push([A(someAnswer)]);
        const arg = this.rnd.pick(argChoices) ?? [];
        bump(this.stats, 'chain');
        const ops: Op[] = [
          deliverOp(ex(0), [sym('fetch'), bytes(name)], n, false),
          deliverOp(an(n), arg, m, this.rnd.chance(0.8) ? io(this.freshImport(i)) : false),
        ];
        if (this.rnd.chance(0.5)) ops.push(Object.freeze({ type: 'op:listen', to: an(m), resolver: io(this.freshImport(i)), wantsPartial: false }));
        if (this.rnd.chance(0.5)) ops.push(deliverOp(an(m), [sym('m')], this.rnd.chance(0.5) ? this.freshAnswer(i) : false, false));
        return { k: 'recvMany', s: i, ops, note: 'chain' };
      }
      case 'deliver':
        return { k: 'recv', s: i, op: deliverOp(this.target(i, bad), this.args(i, bad), this.answerPos(i, bad), this.resolveMe(i, bad)) };
      case 'answer': {
        const r = this.rnd.pick(resolvers);
        if (!r) return { k: 'recv', s: i, op: deliverOp(ex(0), [sym('withdraw')], false, false) };
        const x = this.argItem(i, 0, false);
        const args: SyrupValue[] = this.rnd.chance(0.1) ? [sym('fulfill')] : [sym(this.rnd.chance(0.8) ? 'fulfill' : 'break'), x];
        return { k: 'recv', s: i, op: deliverOp(ex(r.pos), args, this.rnd.chance(0.3) ? this.freshAnswer(i) : false, this.resolveMe(i, false)), note: 'answer' };
      }
      case 'listen':
        return { k: 'recv', s: i, op: Object.freeze({ type: 'op:listen', to: this.target(i, bad), resolver: this.importDesc(i, bad), wantsPartial: this.rnd.chance(0.5) }) };
      case 'gcE': {
        const e = this.rnd.pick(view.exports);
        if (!e) return { k: 'recv', s: i, op: Object.freeze({ type: 'op:gc-exports', exportPositions: [0], wireDeltas: [1] }) };
        if (bad) {
          bump(this.stats, 'gc-bad');
          return this.rnd.chance(0.5)
            ? { k: 'recv', s: i, op: Object.freeze({ type: 'op:gc-exports', exportPositions: [e.pos], wireDeltas: [e.count + 1] }) }
            : { k: 'recv', s: i, op: Object.freeze({ type: 'op:gc-exports', exportPositions: [e.pos, 999], wireDeltas: [1, 1] }) };
        }
        const d = 1 + this.rnd.int(e.count);
        return { k: 'recv', s: i, op: Object.freeze({ type: 'op:gc-exports', exportPositions: [e.pos, 0], wireDeltas: [d, 3] }) };
      }
      case 'gcA': {
        const n = this.rnd.pick(view.answers);
        if (bad || n === undefined) return { k: 'recv', s: i, op: Object.freeze({ type: 'op:gc-answers', answerPositions: n === undefined ? [777] : [n, n] }) };
        return { k: 'recv', s: i, op: Object.freeze({ type: 'op:gc-answers', answerPositions: [n] }) };
      }
      case 'response': {
        const o = this.rnd.pick(view.outstanding);
        if (!o) return { k: 'runAll' };
        bump(this.stats, 'response');
        const d = this.rnd.chance(0.8) ? io(this.freshImport(i)) : ip(this.freshImport(i));
        return { k: 'recv', s: i, op: deliverOp(ex(o.confirmPos), [sym('fulfill'), descToSyrup(d)], this.rnd.chance(0.2) ? this.freshAnswer(i) : false, this.rnd.chance(0.3) ? io(this.freshImport(i)) : false), note: 'response' };
      }
      case 'flush': {
        const r = this.rnd.pick(resolvers);
        if (!r) return { k: 'runAll' };
        bump(this.stats, 'flush-received');
        return { k: 'recv', s: i, op: Object.freeze({ type: 'op:flush', to: ex(r.pos), confirm: this.rnd.chance(0.9) ? io(this.freshImport(i)) : ip(this.freshImport(i)) }), note: 'flush' };
      }
      case 'holder': {
        // Aim a flush at the resolver, exported on session i, of the target of a flush outstanding on another session.
        for (let j = 0; j < this.model.sessions.length; j++) {
          const other = this.model.sessions[j];
          if (!other || j === i) continue;
          for (const o of Model.inspect(other).outstanding) {
            const tgt = resolverTarget(view, o.target);
            if (tgt !== undefined) {
              bump(this.stats, 'holder-and-shortener');
              return { k: 'recv', s: i, op: Object.freeze({ type: 'op:flush', to: ex(tgt), confirm: io(this.freshImport(i)) }), note: 'holder' };
            }
          }
        }
        return { k: 'runAll' };
      }
      case 'flushBad': {
        const which = this.rnd.int(5);
        if (which === 0) { bump(this.stats, 'fault-flush-unknown'); return { k: 'recv', s: i, op: Object.freeze({ type: 'op:flush', to: ex(900), confirm: io(this.freshImport(i)) }) }; }
        if (which === 1) {
          const nr = this.rnd.pick(view.exports.filter((e) => !e.resolverWithPromise));
          bump(this.stats, 'fault-flush-not-resolver');
          return { k: 'recv', s: i, op: Object.freeze({ type: 'op:flush', to: ex(nr ? nr.pos : 0), confirm: io(this.freshImport(i)) }) };
        }
        if (which === 2) {
          const r = this.rnd.pick(resolvers);
          bump(this.stats, 'fault-flush-confirm-kind');
          return { k: 'recv', s: i, op: Object.freeze({ type: 'op:flush', to: ex(r ? r.pos : 0), confirm: ip(0) }) };
        }
        if (which === 3) {
          const o = this.rnd.pick(view.outstanding);
          if (!o) return { k: 'runAll' };
          bump(this.stats, 'fault-bad-response');
          const shapes: SyrupValue[][] = [[sym('fulfill'), 'x'], [sym('fulfill')], [sym('break'), IO(this.freshImport(i))], [sym('fulfill'), IO(this.freshImport(i)), 'extra'], [sym('fulfill'), [IO(this.freshImport(i))]]];
          return { k: 'recv', s: i, op: deliverOp(ex(o.confirmPos), this.rnd.pick(shapes) ?? [], false, false), note: 'bad-response' };
        }
        const c = this.rnd.pick(view.answered);
        if (c === undefined) return { k: 'runAll' };
        bump(this.stats, 'fault-flush-answered');
        return { k: 'recv', s: i, op: deliverOp(ex(c), [sym('fulfill'), IO(this.freshImport(i))], false, false), note: 'answered' };
      }
      case 'unsupported': {
        const t = this.target(i, false);
        const n = this.freshAnswer(i) + 1;
        const ops: Op[] = [
          Object.freeze({ type: 'op:get', receiver: t, fieldName: 'f', newAnswerPos: n }),
          Object.freeze({ type: 'op:index', receiver: t, index: 0, newAnswerPos: n }),
          Object.freeze({ type: 'op:untag', receiver: t, tag: 't', newAnswerPos: n }),
        ];
        return { k: 'recv', s: i, op: this.rnd.pick(ops) ?? ops[0] ?? start('P', 'P') };
      }
      default:
        return { k: 'recv', s: i, op: start('P', 'P') };
    }
  }

  tmpl(depth: number): Tmpl {
    const refs = this.model.reg.refs;
    const k = this.rnd.int(8);
    if (k < 3 && refs.length > 0) return { r: this.rnd.int(refs.length) };
    if (k === 3 && depth < 2) return { l: [this.tmpl(depth + 1), this.tmpl(depth + 1)] };
    if (k === 4 && depth < 2) return { rec: 'tag', f: [this.tmpl(depth + 1)] };
    if (k === 5 && depth < 2) return { st: [[{ v: 'k' }, this.tmpl(depth + 1)]] };
    if (k === 6) return { v: bytes('v') };
    return { v: BigInt(this.rnd.int(3)) };
  }

  appAction(): Action {
    const refs = this.model.reg.refs;
    const any = (): number => this.rnd.int(Math.max(1, refs.length));
    const resolvers = refs.map((r, i) => [r, i] as const).filter(([r]) => r.type === 'resolver').map(([, i]) => i);
    const kind = this.rnd.weighted<string>([[10, 'send'], [3, 'resolve'], [3, 'when'], [2, 'release'], [1, 'settle'], [1, 'makeObject'], [1, 'makePromise'], [1, 'bootstrap'], [this.profile.fault > 0 ? 0.5 : 0, 'foreign']]) ?? 'send';
    switch (kind) {
      case 'send': return { k: 'send', target: any(), args: [this.tmpl(0), this.tmpl(0)].slice(0, this.rnd.int(3)), answer: this.rnd.chance(0.6) ? true : this.rnd.chance(0.5) ? false : undefined };
      case 'resolve': return { k: 'resolve', resolver: this.rnd.chance(0.85) ? (this.rnd.pick(resolvers) ?? any()) : any(), value: this.tmpl(0), brk: this.rnd.chance(0.3) };
      case 'when': return { k: 'when', ref: any(), label: `L${this.labels++}` };
      case 'release': return { k: 'release', ref: any() };
      case 'settle': return { k: 'settle', ref: any() };
      case 'makeObject': return { k: 'makeObject', beh: this.rnd.pick(FIXTURES) ?? 'echo' };
      case 'makePromise': return { k: 'makePromise' };
      case 'bootstrap': return { k: 'bootstrap', s: this.rnd.int(this.model.sessions.length) };
      default: return { k: 'foreign', target: any() };
    }
  }

  next(): Action {
    const live = this.liveSessions();
    const turns = this.model.turns.length;
    const kind = this.rnd.weighted<string>([
      [live.length > 0 ? 10 : 0, 'peer'],
      [turns > 0 ? 8 : 0, 'turn'],
      [turns > 0 ? 1 : 0, 'runAll'],
      [this.profile.app, 'app'],
      [live.length > 0 ? this.profile.ending : 0, 'ending'],
    ]) ?? 'app';
    if (kind === 'peer') return this.peerOp(this.rnd.pick(live) ?? 0);
    if (kind === 'turn') return { k: 'turn', i: this.rnd.int(turns) };
    if (kind === 'runAll') return { k: 'runAll' };
    if (kind === 'ending') {
      const s = this.rnd.pick(live) ?? 0;
      const w = this.rnd.int(4);
      bump(this.stats, 'ending');
      if (w === 0) return { k: 'invalid', s };
      if (w === 1) return { k: 'disconnect', s };
      if (w === 2) return { k: 'abort', s, reason: 'app-abort' };
      return { k: 'recv', s, op: Object.freeze({ type: 'op:abort', reason: 'peer-abort' }) };
    }
    return this.appAction();
  }
}

/** The export position, in `view`, of a resolver whose promise is `target`. */
function resolverTarget(view: Model.SessionView, target: Model.Ref): number | undefined {
  for (const e of view.exports) {
    if (e.resolverWithPromise && Model.resolverOf(e.ref) === target) return e.pos;
  }
  return undefined;
}

/** Counts, from a model log, the operations and faults that occurred. */
export function tally(log: readonly string[], stats: Stats): void {
  for (const line of log) {
    const m = /^out\d+ (\w+)\(/.exec(line);
    if (m) bump(stats, `emit:${m[1] ?? ''}`);
    const ab = /^out\d+ abort\("([A-Z_]+)"\)/.exec(line);
    if (ab) bump(stats, `abort:${ab[1] ?? ''}`);
  }
}
