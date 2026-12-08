// Helper, not a check: an independent reference model of spec/nodes/session.md,
// written from the node alone. It has the shape of the unit's contract so that
// the property checks can drive the unit and the model with the same scenario
// and compare what they emit. It is the oracle of those checks, never imported
// by the unit.
import { symbol, record, isList as isSyrupList, isStruct as isSyrupStruct, isRecord as isSyrupRecord } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { samePeer } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { publicId, sessionId as makeSessionId, comparePublicIds } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import {
  buildStartSession, verifyStartSession, collectDescriptors, descToSyrup, descFromSyrup, MessageError,
} from '../../messages/index.ts';
import type {
  Op, OpDeliver, OpListen, OpGcExports, OpGcAnswers, OpStartSession, TargetDesc, ImportDesc,
  DescSigEnvelope, DescHandoffGive, DescHandoffReceive, Descriptor,
} from '../../messages/index.ts';

// ---------- Contract-shaped types ----------

export type HandoffDesc = DescSigEnvelope | DescHandoffGive | DescHandoffReceive;
export type Value =
  | boolean | bigint | number | string | symbol | Uint8Array
  | ValueList | ValueStruct | ValueRecord | Ref | HandoffDesc;
export type ValueList = readonly Value[];
export interface ValueStruct { readonly kind: 'struct'; readonly entries: readonly (readonly [key: Value, value: Value])[] }
export interface ValueRecord { readonly kind: 'record'; readonly label: Value; readonly fields: readonly Value[] }
export const MAX_VALUE_DEPTH = 1000;
export type RefType = 'object' | 'promise' | 'resolver' | 'import-object' | 'import-promise' | 'question';
export type Settlement =
  | { readonly state: 'pending' }
  | { readonly state: 'fulfilled'; readonly value: Value }
  | { readonly state: 'broken'; readonly reason: Value };
export type SessionErrorCode = 'NOT_ESTABLISHED' | 'ENDED' | 'FOREIGN_REF' | 'RELEASED' | 'NOT_RESOLVER' | 'TOO_DEEP';
export type Handler = (args: ValueList) => Value;
export type Turn = () => void;
export type ExportHook = (ref: Ref, from: Session, to: Session) => HandoffDesc | undefined;
export type ImportHook = (desc: HandoffDesc, session: Session) => Value | undefined;
export interface VatOptions {
  readonly enqueue: (turn: Turn) => void;
  readonly exportHook?: ExportHook;
  readonly importHook?: ImportHook;
}
export interface SessionOptions {
  readonly keyPair: KeyPair;
  readonly location: PeerLocator;
  readonly output: (op: Op) => void;
  readonly expectedPeer?: PeerLocator;
  readonly fetch?: (swissNum: Uint8Array) => Ref | undefined;
  readonly bootstrapMethods?: Handler;
  readonly onEstablished?: () => void;
  readonly onEnd?: (reason: string) => void;
}
export interface SendOptions { readonly answer?: boolean }
export type SessionState = 'handshaking' | 'established' | 'ended';
export interface Session {
  readonly state: SessionState;
  readonly sessionId: Uint8Array | undefined;
  readonly peerPublicKey: Uint8Array | undefined;
  readonly peerLocation: PeerLocator | undefined;
  readonly endReason: string | undefined;
  receive(op: Op): void;
  receiveInvalid(error: unknown): void;
  abort(reason: string): void;
  disconnected(): void;
  bootstrap(): Ref;
}
export interface Vat {
  readonly sessions: readonly Session[];
  openSession(options: SessionOptions): Session;
  makeObject(handler: Handler): Ref;
  makePromise(): { readonly promise: Ref; readonly resolver: Ref };
  resolve(resolver: Ref, value: Value): void;
  breakPromise(resolver: Ref, reason: Value): void;
  send(target: Ref, args: ValueList, options?: SendOptions): Ref | undefined;
  whenSettled(ref: Ref, callback: (settlement: Settlement) => void): void;
  settlement(ref: Ref): Settlement;
  release(ref: Ref): void;
}

export class SessionError extends Error {
  override readonly name = 'SessionError' as const;
  readonly code: SessionErrorCode;
  constructor(code: SessionErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

// ---------- References ----------

type Outcome = { readonly ok: true; readonly value: Value } | { readonly ok: false; readonly reason: Value };
type Listener =
  | { readonly kind: 'peer'; readonly sess: SessionImpl; readonly k: number }
  | { readonly kind: 'cb'; readonly cb: (s: Settlement) => void };
interface Msg { readonly args: ValueList; readonly answer: Ref | undefined; readonly from: SessionImpl | undefined }
interface Export { readonly pos: number; count: number }

class RefState {
  readonly vat: VatImpl;
  readonly sess: SessionImpl | undefined;
  handler: Handler | undefined = undefined;
  bootOf: SessionImpl | undefined = undefined;
  target: Ref | undefined = undefined;          // resolver: its promise-kind Ref
  outcome: Outcome | undefined = undefined;     // promise-kind: undefined while pending
  fwd: Ref | undefined = undefined;             // End shortcut for a promise fulfilled with a Ref
  queue: Msg[] = [];
  listeners: Listener[] = [];
  position = 0;                                 // import position or answer position
  live = true;                                  // import entry not removed / answer position live
  released = false;                             // marked released by the application
  listened = false;                             // import-promise: op:listen sent
  readonly exports = new Map<SessionImpl, Export>();
  constructor(vat: VatImpl, sess: SessionImpl | undefined) { this.vat = vat; this.sess = sess; }
}

export class Ref {
  readonly type: RefType;
  /** Model internals. */
  readonly st: RefState;
  private constructor(type: RefType, st: RefState) { this.type = type; this.st = st; }
  static create(type: RefType, vat: VatImpl, sess: SessionImpl | undefined): Ref {
    return new Ref(type, new RefState(vat, sess));
  }
}

const isPromiseKind = (r: Ref): boolean => r.type === 'promise' || r.type === 'question' || r.type === 'import-promise';
const isRemote = (r: Ref): boolean => r.type === 'import-object' || r.type === 'import-promise' || r.type === 'question';

// ---------- Values ----------

const err = (s: string): ValueRecord => record(symbol('desc:error'), [s]);
const VOID: ValueRecord = record(symbol('void'), []);
const DESC_LABELS = new Set<symbol>([
  'desc:import-object', 'desc:import-promise', 'desc:export', 'desc:answer',
  'desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive',
].map((n) => symbol(n)));
const HANDOFF_TYPES = new Set<string>(['desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive']);

function isList(x: Value): x is ValueList { return Array.isArray(x); }

type Node =
  | { readonly t: 'ref'; readonly v: Ref }
  | { readonly t: 'list'; readonly v: ValueList }
  | { readonly t: 'struct'; readonly v: ValueStruct }
  | { readonly t: 'record'; readonly v: ValueRecord }
  | { readonly t: 'handoff'; readonly v: HandoffDesc }
  | { readonly t: 'leaf'; readonly v: Value };

function classify(x: Value): Node {
  if (x instanceof Ref) return { t: 'ref', v: x };
  if (x instanceof Uint8Array) return { t: 'leaf', v: x };
  if (isList(x)) return { t: 'list', v: x };
  if (typeof x === 'object') {
    if ('kind' in x) {
      if (x.kind === 'struct') return { t: 'struct', v: x };
      if (x.kind === 'record') return { t: 'record', v: x };
    }
    if ('type' in x && HANDOFF_TYPES.has(x.type)) return { t: 'handoff', v: x };
  }
  return { t: 'leaf', v: x };
}

function children(n: Node): readonly Value[] {
  if (n.t === 'list') return n.v;
  if (n.t === 'struct') { const out: Value[] = []; for (const [k, v] of n.v.entries) out.push(k, v); return out; }
  if (n.t === 'record') return [n.v.label, ...n.v.fields];
  return [];
}

/** Pre-order walk without recursion; returns the value's depth (SES-VAL-1). */
function walk(x: Value, visit: (n: Node) => boolean | void): number {
  const stack: { v: Value; d: number }[] = [{ v: x, d: 0 }];
  let depth = 0;
  while (stack.length > 0) {
    const top = stack.pop();
    if (top === undefined) break;
    const n = classify(top.v);
    if (visit(n) === false) return depth;
    const ch = children(n);
    const isContainer = n.t === 'list' || n.t === 'struct' || n.t === 'record';
    if (isContainer) depth = Math.max(depth, top.d + 1);
    for (let i = ch.length - 1; i >= 0; i--) { const c = ch[i]; if (c !== undefined) stack.push({ v: c, d: top.d + 1 }); }
  }
  return depth;
}

function depthOf(x: Value): number { return walk(x, () => true); }

/** A deeply frozen copy (Uint8Arrays and handoff descriptors kept). Depth is bounded by the callers. */
function freezeCopy(x: Value): Value {
  const n = classify(x);
  if (n.t === 'list') return Object.freeze(n.v.map(freezeCopy));
  if (n.t === 'struct') {
    return Object.freeze({ kind: 'struct', entries: Object.freeze(n.v.entries.map(([k, v]) => Object.freeze([freezeCopy(k), freezeCopy(v)] as const))) });
  }
  if (n.t === 'record') return Object.freeze({ kind: 'record', label: freezeCopy(n.v.label), fields: Object.freeze(n.v.fields.map(freezeCopy)) });
  return x;
}

class Fault { readonly code: string; constructor(code: string) { this.code = code; } }

// ---------- Session ----------

interface Entry { readonly kind: 'import-object' | 'import-promise'; readonly ref: Ref; wire: number; held: boolean; oblig: number }

class SessionImpl implements Session {
  state: SessionState = 'handshaking';
  sessionId: Uint8Array | undefined = undefined;
  peerPublicKey: Uint8Array | undefined = undefined;
  peerLocation: PeerLocator | undefined = undefined;
  endReason: string | undefined = undefined;
  readonly vat: VatImpl;
  readonly opts: SessionOptions;
  readonly bootObj: Ref;
  readonly bootImport: Ref;
  readonly imports = new Map<number, Entry>();
  readonly exports = new Map<number, Ref>();
  readonly answers = new Map<number, Ref>();
  readonly remotes: Ref[] = [];   // questions and import-promises, in creation order
  nextExport = 1;
  nextQuestion = 0;

  constructor(vat: VatImpl, opts: SessionOptions) {
    this.vat = vat;
    this.opts = opts;
    this.bootObj = Ref.create('object', vat, undefined);
    this.bootObj.st.bootOf = this;
    this.bootImport = Ref.create('import-object', vat, this);
  }

  emit(op: Op): void { this.opts.output(op); }

  // ----- received operations -----

  receive(op: Op): void {
    if (this.state === 'ended') return;
    try {
      if (this.state === 'handshaking') {
        if (op.type === 'op:start-session') this.handshake(op);
        else if (op.type === 'op:abort') this.end(op.reason);
        else throw new Fault('NOT_STARTED');
        return;
      }
      switch (op.type) {
        case 'op:start-session': throw new Fault('UNEXPECTED_START');
        case 'op:abort': this.end(op.reason); return;
        case 'op:deliver': this.rxDeliver(op); return;
        case 'op:listen': this.rxListen(op); return;
        case 'op:gc-exports': this.rxGcExports(op); return;
        case 'op:gc-answers': this.rxGcAnswers(op); return;
        case 'op:flush': throw new Fault('UNSUPPORTED_FLUSH');
        case 'op:get': case 'op:index': case 'op:untag': {
          this.checkTarget(op.receiver);
          if (this.answers.has(op.newAnswerPos)) throw new Fault('ANSWER_IN_USE');
          const a = this.vat.newPromise();
          this.answers.set(op.newAnswerPos, a);
          this.vat.resolveNow(a, { ok: false, reason: err('unsupported operation') });
          return;
        }
      }
    } catch (e) {
      if (e instanceof Fault) { this.peerFault(e.code); return; }
      throw e;
    }
  }

  receiveInvalid(_error: unknown): void { if (this.state !== 'ended') this.peerFault('INVALID_MESSAGE'); }
  abort(reason: string): void {
    if (this.state === 'ended') return;
    this.emit({ type: 'op:abort', reason });
    this.end(reason);
  }
  disconnected(): void { if (this.state !== 'ended') this.end('disconnected'); }
  bootstrap(): Ref {
    if (this.state === 'handshaking') throw new SessionError('NOT_ESTABLISHED', 'not established');
    if (this.state === 'ended') throw new SessionError('ENDED', 'ended');
    return this.bootImport;
  }

  peerFault(code: string): void {
    this.emit({ type: 'op:abort', reason: code });
    this.end(code);
  }

  end(reason: string): void {
    if (this.state === 'ended') return;
    this.state = 'ended';
    this.endReason = reason;
    for (const r of this.remotes) {
      if (r.st.outcome !== undefined) continue;
      if (r.type === 'question' && r.st.released) continue;
      this.vat.resolveNow(r, { ok: false, reason: err(reason) });
    }
    this.opts.onEnd?.(reason);
  }

  handshake(op: OpStartSession): void {
    if (!verifyStartSession(op)) throw new Fault('BAD_SIGNATURE');
    const own = this.opts.keyPair.publicKey;
    if (own.length === op.sessionPubkey.length && own.every((b, i) => b === op.sessionPubkey[i])) throw new Fault('SAME_KEY');
    if (this.opts.expectedPeer !== undefined && !samePeer(op.acceptableLocation, this.opts.expectedPeer)) throw new Fault('WRONG_PEER');
    const L = op.acceptableLocation;
    const others = this.vat.all.filter((o) => o !== this && o.state !== 'ended');
    for (const o of others) {
      if (o.state === 'established' && o.peerLocation !== undefined && samePeer(o.peerLocation, L)) throw new Fault('DUPLICATE_SESSION');
    }
    const theirs = publicId(op.sessionPubkey);
    for (const o of others) {
      if (o.state !== 'handshaking' || o.opts.expectedPeer === undefined || !samePeer(o.opts.expectedPeer, L)) continue;
      if (comparePublicIds(publicId(o.opts.keyPair.publicKey), theirs) === -1) o.abort('CROSSED_HELLOS');
      else throw new Fault('CROSSED_HELLOS');
    }
    this.state = 'established';
    this.peerPublicKey = op.sessionPubkey;
    this.peerLocation = op.acceptableLocation;
    this.sessionId = makeSessionId(publicId(own), theirs);
    this.opts.onEstablished?.();
  }

  checkTarget(d: TargetDesc | Descriptor): Ref {
    if (d.type === 'desc:export') {
      if (d.position === 0) return this.bootObj;
      const r = this.exports.get(d.position);
      if (r === undefined) throw new Fault('UNKNOWN_EXPORT');
      return r;
    }
    if (d.type === 'desc:answer') {
      const a = this.answers.get(d.position);
      if (a === undefined) throw new Fault('UNKNOWN_ANSWER');
      return a;
    }
    throw new Error('not a target');
  }

  checkImport(d: ImportDesc, seen: Map<number, string>): void {
    const k = d.position;
    if (k === 0 && d.type !== 'desc:import-object') throw new Fault('IMPORT_KIND');
    const kind = d.type === 'desc:import-object' ? 'import-object' : 'import-promise';
    const live = this.imports.get(k);
    if (live !== undefined && live.kind !== kind) throw new Fault('IMPORT_KIND');
    const prior = seen.get(k);
    if (prior !== undefined && prior !== kind) throw new Fault('IMPORT_KIND');
    seen.set(k, kind);
  }

  countImport(d: ImportDesc, held: boolean): Ref {
    const k = d.position;
    if (k === 0) return this.bootImport;
    let e = this.imports.get(k);
    if (e === undefined) {
      const kind = d.type === 'desc:import-object' ? 'import-object' : 'import-promise';
      const ref = Ref.create(kind, this.vat, this);
      ref.st.position = k;
      if (kind === 'import-promise') this.remotes.push(ref);
      e = { kind, ref, wire: 0, held: false, oblig: 0 };
      this.imports.set(k, e);
    }
    e.wire++;
    if (held) { e.held = true; e.ref.st.released = false; } else e.oblig++;
    return e.ref;
  }

  gcCheck(k: number): void {
    if (this.state === 'ended' || k === 0) return;
    const e = this.imports.get(k);
    if (e === undefined || e.held || e.oblig > 0) return;
    this.imports.delete(k);
    e.ref.st.live = false;
    this.emit({ type: 'op:gc-exports', exportPositions: [k], wireDeltas: [e.wire] });
  }

  /** SES-VAL-2: the received args with every descriptor occurrence replaced. */
  convert(x: SyrupValue): Value {
    if (x instanceof Uint8Array) return x;
    if (isSyrupList(x)) {
      const out: Value[] = [];
      for (const c of x) out.push(this.convert(c));
      return Object.freeze(out);
    }
    if (isSyrupStruct(x)) {
      return Object.freeze({ kind: 'struct', entries: Object.freeze(x.entries.map(([k, v]) => Object.freeze([this.convert(k), this.convert(v)] as const))) });
    }
    if (isSyrupRecord(x)) {
      if (typeof x.label === 'symbol' && DESC_LABELS.has(x.label)) {
        const d = descFromSyrup(x);
        switch (d.type) {
          case 'desc:import-object': case 'desc:import-promise': {
            const e = d.position === 0 ? undefined : this.imports.get(d.position);
            return e === undefined ? this.bootImport : e.ref;
          }
          case 'desc:export': case 'desc:answer': return this.checkTarget(d);
          default: {
            const hook = this.vat.opts.importHook;
            const got = hook === undefined ? undefined : hook(d, this);
            return got === undefined ? d : freezeCopy(got);
          }
        }
      }
      return Object.freeze({ kind: 'record', label: this.convert(x.label), fields: Object.freeze(x.fields.map((f) => this.convert(f))) });
    }
    return x;
  }

  rxDeliver(op: OpDeliver): void {
    const target = this.checkTarget(op.to);
    let descs: readonly Descriptor[];
    try { descs = collectDescriptors(op.args, { maxDepth: 1000 }); } catch (e) {
      if (e instanceof MessageError) throw new Fault('INVALID_MESSAGE');
      throw e;
    }
    const seen = new Map<number, string>();
    for (const d of descs) {
      if (d.type === 'desc:export' || d.type === 'desc:answer') this.checkTarget(d);
      else if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') this.checkImport(d, seen);
    }
    if (op.answerPos !== false && this.answers.has(op.answerPos)) throw new Fault('ANSWER_IN_USE');
    if (op.resolveMe !== false) this.checkImport(op.resolveMe, seen);
    // effects
    for (const d of descs) if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') this.countImport(d, true);
    if (op.resolveMe !== false) this.countImport(op.resolveMe, false);
    const conv = this.convert(op.args);
    const args: ValueList = isList(conv) ? conv : [];
    let answer: Ref | undefined;
    if (op.answerPos !== false || op.resolveMe !== false) {
      answer = this.vat.newPromise();
      if (op.answerPos !== false) this.answers.set(op.answerPos, answer);
      if (op.resolveMe !== false) answer.st.listeners.push({ kind: 'peer', sess: this, k: op.resolveMe.position });
    }
    this.vat.route(target, { args, answer, from: this });
  }

  rxListen(op: OpListen): void {
    const target = this.checkTarget(op.to);
    this.checkImport(op.resolver, new Map());
    this.countImport(op.resolver, false);
    this.vat.notify(this, op.resolver.position, target);
  }

  rxGcExports(op: OpGcExports): void {
    const remaining = new Map<number, number>();
    op.exportPositions.forEach((k, i) => {
      if (k === 0) return;
      const r = this.exports.get(k);
      if (r === undefined) throw new Fault('GC_UNKNOWN_EXPORT');
      const ex = r.st.exports.get(this);
      const have = remaining.get(k) ?? (ex === undefined ? 0 : ex.count);
      const d = op.wireDeltas[i] ?? 0;
      if (d > have) throw new Fault('GC_DELTA');
      remaining.set(k, have - d);
    });
    op.exportPositions.forEach((k, i) => {
      if (k === 0) return;
      const r = this.exports.get(k);
      if (r === undefined) return;
      const ex = r.st.exports.get(this);
      if (ex === undefined) return;
      ex.count -= op.wireDeltas[i] ?? 0;
      if (ex.count === 0) { this.exports.delete(k); r.st.exports.delete(this); }
    });
  }

  rxGcAnswers(op: OpGcAnswers): void {
    const seen = new Set<number>();
    for (const n of op.answerPositions) {
      if (!this.answers.has(n) || seen.has(n)) throw new Fault('GC_UNKNOWN_ANSWER');
      seen.add(n);
    }
    for (const n of op.answerPositions) this.answers.delete(n);
  }

  // ----- writing -----

  exportPos(r: Ref): number {
    if (r.st.bootOf === this) return 0;
    let ex = r.st.exports.get(this);
    if (ex === undefined) {
      ex = { pos: this.nextExport++, count: 0 };
      r.st.exports.set(this, ex);
      this.exports.set(ex.pos, r);
    }
    ex.count++;
    return ex.pos;
  }
}

// ---------- Vat ----------

const isLive = (r: Ref): boolean => r.st.live;

class VatImpl implements Vat {
  readonly opts: VatOptions;
  readonly all: SessionImpl[] = [];
  private frames: { readonly actions: (() => void)[]; i: number }[] = [];
  private draining = false;

  constructor(opts: VatOptions) { this.opts = opts; }

  get sessions(): readonly Session[] { return Object.freeze(this.all.filter((s) => s.state !== 'ended')); }

  sessOf(s: Session): SessionImpl {
    const found = this.all.find((x) => x === s);
    if (found === undefined) throw new Error('foreign session');
    return found;
  }

  openSession(options: SessionOptions): Session {
    const s = new SessionImpl(this, options);
    this.all.push(s);
    s.emit(buildStartSession(options.keyPair.privateKey, options.location));
    return s;
  }

  newPromise(): Ref { return Ref.create('promise', this, undefined); }

  makeObject(handler: Handler): Ref {
    const r = Ref.create('object', this, undefined);
    r.st.handler = handler;
    return r;
  }

  makePromise(): { readonly promise: Ref; readonly resolver: Ref } {
    const promise = this.newPromise();
    const resolver = Ref.create('resolver', this, undefined);
    resolver.st.target = promise;
    return Object.freeze({ promise, resolver });
  }

  // ----- argument checks (SES-API-4, SES-API-7) -----

  checkRef(r: Ref): void {
    if (r.st.vat !== this) throw new SessionError('FOREIGN_REF', 'foreign');
    if (r.st.released) throw new SessionError('RELEASED', 'released');
  }

  checkValue(x: Value): void {
    let bad: SessionErrorCode | undefined;
    const depth = walk(x, (n) => {
      if (n.t !== 'ref') return true;
      if (n.v.st.vat !== this) { bad = 'FOREIGN_REF'; return false; }
      if (n.v.st.released) { bad = 'RELEASED'; return false; }
      return true;
    });
    if (bad !== undefined) throw new SessionError(bad, 'bad value');
    if (depth > MAX_VALUE_DEPTH) throw new SessionError('TOO_DEEP', 'too deep');
  }

  /** SES-VAL-4: usable as a result. */
  usable(x: Value): boolean {
    let ok = true;
    const depth = walk(x, (n) => {
      if (n.t === 'ref' && n.v.st.vat !== this) { ok = false; return false; }
      return true;
    });
    return ok && depth <= MAX_VALUE_DEPTH;
  }

  // ----- End and settlement -----

  end(r: Ref): Ref {
    let cur = r;
    const path: Ref[] = [];
    for (;;) {
      const o = cur.st.outcome;
      if (!isPromiseKind(cur) || o === undefined || !o.ok || !(o.value instanceof Ref)) break;
      path.push(cur);
      cur = cur.st.fwd ?? o.value;
    }
    for (const p of path) p.st.fwd = cur;
    return cur;
  }

  settle(r: Ref): Settlement {
    const e = this.end(r);
    if (isPromiseKind(e)) {
      const o = e.st.outcome;
      if (o === undefined) return Object.freeze({ state: 'pending' });
      return o.ok ? Object.freeze({ state: 'fulfilled', value: o.value }) : Object.freeze({ state: 'broken', reason: o.reason });
    }
    return Object.freeze({ state: 'fulfilled', value: e });
  }

  settlement(ref: Ref): Settlement { this.checkRef(ref); return this.settle(ref); }

  whenSettled(ref: Ref, callback: (settlement: Settlement) => void): void {
    this.checkRef(ref);
    this.applySet(ref, callback);
  }

  applySet(r: Ref, cb: (s: Settlement) => void): void {
    const e = this.end(r);
    if (isPromiseKind(e) && e.st.outcome === undefined) {
      e.st.listeners.push({ kind: 'cb', cb });
      const s = e.st.sess;
      if (e.type === 'import-promise' && !e.st.listened && e.st.live && s !== undefined && s.state === 'established') {
        e.st.listened = true;
        const rsv = Ref.create('resolver', this, undefined);
        rsv.st.target = e;
        const e2 = s.exportPos(rsv);
        s.emit({ type: 'op:listen', to: { type: 'desc:export', position: e.st.position }, resolver: { type: 'desc:import-object', position: e2 }, wantsPartial: false });
      }
      return;
    }
    const s = this.settle(r);
    this.opts.enqueue(() => { cb(s); });
  }

  // ----- resolution (SES-PRM-1), without recursion -----

  resolveNow(p: Ref, outcome: Outcome): void {
    if (p.st.outcome !== undefined) return;
    let o = outcome;
    if (o.ok && o.value instanceof Ref && this.end(o.value) === p) o = { ok: false, reason: err('promise cycle') };
    p.st.outcome = o;
    const actions: (() => void)[] = [];
    if (p.type === 'promise') {
      for (const m of p.st.queue) {
        const fin = o;
        actions.push(() => {
          if (fin.ok && fin.value instanceof Ref) this.route(fin.value, m);
          else if (m.answer !== undefined) this.resolveNow(m.answer, fin.ok ? { ok: false, reason: err('not a reference') } : fin);
        });
      }
      p.st.queue = [];
    }
    for (const l of p.st.listeners) {
      if (l.kind === 'peer') actions.push(() => { this.notify(l.sess, l.k, p); });
      else actions.push(() => { this.applySet(p, l.cb); });
    }
    p.st.listeners = [];
    this.frames.push({ actions, i: 0 });
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.frames.length > 0) {
        const f = this.frames[this.frames.length - 1];
        if (f === undefined) break;
        const a = f.actions[f.i];
        if (a === undefined) { this.frames.pop(); continue; }
        f.i++;
        a();
      }
    } finally { this.draining = false; }
  }

  // ----- routing (SES-RTE-1, SES-RTE-2) -----

  route(r: Ref, m: Msg): void {
    const e = this.end(r);
    const brk = (reason: Value): void => { if (m.answer !== undefined) this.resolveNow(m.answer, { ok: false, reason }); };
    if (e.type === 'object' || e.type === 'resolver') {
      this.opts.enqueue(() => { this.deliveryTurn(e, m); });
      return;
    }
    const o = e.st.outcome;
    if (e.type === 'promise' && o === undefined) { e.st.queue.push(m); return; }
    if (o !== undefined) {
      if (!o.ok) brk(o.reason);
      else brk(err('not a reference'));
      return;
    }
    // remote target: import-object, pending question or import-promise
    const T = e.st.sess;
    if (T === undefined) throw new Error('remote without session');
    if (T.state === 'ended') { brk(err(T.endReason ?? '')); return; }
    if (!isLive(e)) { brk(err('released reference')); return; }
    const descs = this.passable(m.args, T);
    if (descs === undefined) { brk(err('unpassable value')); return; }
    if (m.answer === undefined) {
      T.emit({ type: 'op:deliver', to: this.targetDesc(e), args: this.writeList(m.args, T, descs), answerPos: false, resolveMe: false });
    } else {
      const q = this.question(T, e, m.args, descs);
      this.resolveNow(m.answer, { ok: true, value: q });
    }
  }

  targetDesc(e: Ref): TargetDesc {
    return e.type === 'question' ? { type: 'desc:answer', position: e.st.position } : { type: 'desc:export', position: e.st.position };
  }

  question(T: SessionImpl, e: Ref, args: ValueList, descs: HandoffDesc[]): Ref {
    const n = T.nextQuestion++;
    const q = Ref.create('question', this, T);
    q.st.position = n;
    T.remotes.push(q);
    const rsv = Ref.create('resolver', this, undefined);
    rsv.st.target = q;
    const written = this.writeList(args, T, descs);
    const pos = T.exportPos(rsv);
    T.emit({ type: 'op:deliver', to: this.targetDesc(e), args: written, answerPos: n, resolveMe: { type: 'desc:import-object', position: pos } });
    return q;
  }

  /** SES-EXP-3 and SES-HOOK-1: the hook descriptors for the Value on S, or undefined if not passable. */
  passable(x: Value, S: SessionImpl): HandoffDesc[] | undefined {
    const others: Ref[] = [];
    let ok = true;
    walk(x, (n) => {
      if (n.t !== 'ref') return true;
      const r = n.v;
      if (r.st.vat !== this) { ok = false; return false; }
      if (!isRemote(r)) return true;
      if (!isLive(r)) { ok = false; return false; }
      if (r.st.sess === S) return true;
      if (r.st.sess === undefined || r.st.sess.state === 'ended') { ok = false; return false; }
      others.push(r);
      return true;
    });
    if (!ok) return undefined;
    const descs: HandoffDesc[] = [];
    for (const r of others) {
      const hook = this.opts.exportHook;
      const from = r.st.sess;
      if (hook === undefined || from === undefined) return undefined;
      const d = hook(r, from, S);
      if (d === undefined) return undefined;
      descs.push(d);
    }
    return descs;
  }

  /** SES-VAL-3. */
  write(x: Value, S: SessionImpl, descs: HandoffDesc[], at: { i: number }): SyrupValue {
    const n = classify(x);
    switch (n.t) {
      case 'ref': {
        const r = n.v;
        if (!isRemote(r)) {
          const pos = S.exportPos(r);
          return descToSyrup(r.type === 'promise' ? { type: 'desc:import-promise', position: pos } : { type: 'desc:import-object', position: pos });
        }
        if (r.st.sess === S) {
          if (r === S.bootImport) return descToSyrup({ type: 'desc:export', position: 0 });
          return descToSyrup(this.targetDesc(r));
        }
        const d = descs[at.i++];
        if (d === undefined) throw new Error('missing hook descriptor');
        return descToSyrup(d);
      }
      case 'handoff': return descToSyrup(n.v);
      case 'list': { const out: SyrupValue[] = []; for (const c of n.v) out.push(this.write(c, S, descs, at)); return out; }
      case 'struct': {
        const entries: (readonly [SyrupValue, SyrupValue])[] = [];
        for (const [k, v] of n.v.entries) { const wk = this.write(k, S, descs, at); entries.push([wk, this.write(v, S, descs, at)]); }
        return { kind: 'struct', entries };
      }
      case 'record': {
        const label = this.write(n.v.label, S, descs, at);
        const fields: SyrupValue[] = [];
        for (const f of n.v.fields) fields.push(this.write(f, S, descs, at));
        return { kind: 'record', label, fields };
      }
      case 'leaf': {
        const v = n.v;
        if (v instanceof Ref || isList(v) || (typeof v === 'object' && !(v instanceof Uint8Array))) throw new Error('unreachable');
        return v;
      }
    }
  }

  writeList(args: ValueList, S: SessionImpl, descs: HandoffDesc[]): readonly SyrupValue[] {
    const at = { i: 0 };
    return args.map((a) => this.write(a, S, descs, at));
  }

  // ----- notification (SES-NOT-1) -----

  notify(S: SessionImpl, k: number, r: Ref): void {
    if (S.state === 'ended') return;
    const e = this.end(r);
    let list: ValueList;
    const o = e.st.outcome;
    if (e.type === 'promise' && o === undefined) { e.st.listeners.push({ kind: 'peer', sess: S, k }); return; }
    if (isPromiseKind(e) && o !== undefined) list = o.ok ? [symbol('fulfill'), o.value] : [symbol('break'), o.reason];
    else list = [symbol('fulfill'), e];
    let descs = this.passable(list, S);
    if (descs === undefined) { list = [symbol('break'), err('unpassable value')]; descs = []; }
    S.emit({ type: 'op:deliver', to: { type: 'desc:export', position: k }, args: this.writeList(list, S, descs), answerPos: false, resolveMe: false });
    if (k !== 0) {
      const ent = S.imports.get(k);
      if (ent !== undefined && ent.oblig > 0) { ent.oblig--; S.gcCheck(k); }
    }
  }

  // ----- turns -----

  deliveryTurn(e: Ref, m: Msg): void {
    if (m.from !== undefined && m.from.state === 'ended') return;
    const fulfill = (v: Value): void => { if (m.answer !== undefined) this.resolveNow(m.answer, { ok: true, value: v }); };
    const brk = (s: string): void => { if (m.answer !== undefined) this.resolveNow(m.answer, { ok: false, reason: err(s) }); };
    const callHandler = (h: Handler): void => {
      let result: Value;
      try { result = h(m.args); } catch { brk('handler failed'); return; }
      if (m.answer === undefined) return;
      if (!this.usable(result)) { brk('unpassable value'); return; }
      fulfill(freezeCopy(result));
    };
    if (e.type === 'resolver') {
      const p = e.st.target;
      const a0 = m.args[0];
      if (p !== undefined && m.args.length === 2 && (a0 === symbol('fulfill') || a0 === symbol('break'))) {
        const x = m.args[1];
        if (x !== undefined) this.resolveNow(p, a0 === symbol('fulfill') ? { ok: true, value: x } : { ok: false, reason: x });
        fulfill(VOID);
      } else brk('bad resolver message');
      return;
    }
    const boot = e.st.bootOf;
    if (boot !== undefined) {
      if (m.args[0] === symbol('fetch')) {
        const s = m.args[1];
        if (m.args.length !== 2 || !(s instanceof Uint8Array)) { brk('bad fetch arguments'); return; }
        let got: Ref | undefined;
        const f = boot.opts.fetch;
        try { got = f === undefined ? undefined : f(s); } catch { brk('handler failed'); return; }
        if (got === undefined) { brk('unknown swiss number'); return; }
        if (m.answer === undefined) return;
        if (!this.usable(got)) { brk('unpassable value'); return; }
        fulfill(got);
        return;
      }
      const bm = boot.opts.bootstrapMethods;
      if (bm === undefined) { brk('unknown bootstrap method'); return; }
      callHandler(bm);
      return;
    }
    const h = e.st.handler;
    if (h !== undefined) callHandler(h);
  }

  // ----- application API -----

  send(target: Ref, args: ValueList, options?: SendOptions): Ref | undefined {
    this.checkRef(target);
    this.checkValue(args);
    const copy = freezeCopy(args);
    const list: ValueList = isList(copy) ? copy : [];
    if (options?.answer !== true) { this.route(target, { args: list, answer: undefined, from: undefined }); return undefined; }
    const e = this.end(target);
    const T = e.st.sess;
    const remoteTarget = e.type === 'import-object' || (isRemote(e) && e.st.outcome === undefined);
    if (remoteTarget && T !== undefined && T.state !== 'ended' && isLive(e)) {
      const descs = this.passable(list, T);
      if (descs !== undefined) return this.question(T, e, list, descs);
      const p = this.newPromise();
      p.st.outcome = { ok: false, reason: err('unpassable value') };
      return p;
    }
    const a = this.newPromise();
    this.route(target, { args: list, answer: a, from: undefined });
    return a;
  }

  resolverTarget(resolver: Ref): Ref {
    this.checkRef(resolver);
    if (resolver.type !== 'resolver') throw new SessionError('NOT_RESOLVER', 'not a resolver');
    const t = resolver.st.target;
    if (t === undefined) throw new Error('resolver without target');
    return t;
  }

  resolve(resolver: Ref, value: Value): void {
    const p = this.resolverTarget(resolver);
    this.checkValue(value);
    this.resolveNow(p, { ok: true, value: freezeCopy(value) });
  }

  breakPromise(resolver: Ref, reason: Value): void {
    const p = this.resolverTarget(resolver);
    this.checkValue(reason);
    this.resolveNow(p, { ok: false, reason: freezeCopy(reason) });
  }

  release(ref: Ref): void {
    if (ref.st.vat !== this) throw new SessionError('FOREIGN_REF', 'foreign');
    const S = ref.st.sess;
    if (S === undefined || ref.st.released) return;
    if (ref.type === 'question') {
      ref.st.released = true;
      if (ref.st.live && S.state === 'established') S.emit({ type: 'op:gc-answers', answerPositions: [ref.st.position] });
      ref.st.live = false;
      return;
    }
    if (ref === S.bootImport) return;
    ref.st.released = true;
    const e = S.imports.get(ref.st.position);
    if (e !== undefined && e.ref === ref) { e.held = false; S.gcCheck(ref.st.position); }
  }
}

export function createVat(options: VatOptions): Vat { return new VatImpl(options); }
