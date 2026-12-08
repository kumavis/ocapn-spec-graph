// Reference model of the `session` node: an independent transcription of its
// requirements, written for the checks (property oracle, multi-vat scheduler).
// It is written for clarity, not speed: End is followed naively, values are
// walked several times. It exposes the contract's surface (createVat, Ref,
// SessionError, MAX_VALUE_DEPTH) plus `inspect` for the scenario generators.
import { symbol, record, struct, isRecord } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { samePeer } from '../../locators/index.ts';
import { publicId, sessionId as makeSessionId, comparePublicIds } from '../../crypto/index.ts';
import { buildStartSession, verifyStartSession, collectDescriptors, descToSyrup } from '../../messages/index.ts';
import type { Op, Descriptor, ImportDesc, TargetDesc, DescExport, OpDeliver, OpListen, OpFlush, OpGcExports, OpGcAnswers } from '../../messages/index.ts';
import type { ValueG, SettlementG, SessionOptionsG, VatOptionsG, HandoffDescG, SessionG, VatG } from './api.ts';

export type RefType = 'object' | 'promise' | 'resolver' | 'import-object' | 'import-promise' | 'question';
export type SessionErrorCode = 'NOT_ESTABLISHED' | 'ENDED' | 'FOREIGN_REF' | 'RELEASED' | 'NOT_RESOLVER' | 'TOO_DEEP';
export const MAX_VALUE_DEPTH = 1000;

const TOKEN: unique symbol = Symbol('model-ref');

export class Ref {
  readonly type: RefType;
  constructor(token: typeof TOKEN, type: RefType) {
    if (token !== TOKEN) throw new TypeError('Ref is created by the engine only');
    this.type = type;
    Object.freeze(this);
  }
}

export class SessionError extends Error {
  readonly code: SessionErrorCode;
  constructor(code: SessionErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'SessionError';
  }
}

export type Value = ValueG<Ref>;
export type Settlement = SettlementG<Ref>;
type Handler = (args: readonly Value[]) => Value;
type Outcome = { readonly ok: true; readonly value: Value } | { readonly ok: false; readonly reason: Value };

const SYM = (s: string): symbol => symbol(s);
export const err = (s: string): Value => record(symbol('desc:error'), [s]);
export const VOID: Value = record(symbol('void'), []);

function vStruct(entries: readonly (readonly [Value, Value])[]): Value {
  return Object.freeze({ kind: 'struct', entries: Object.freeze(entries.map(([a, b]) => Object.freeze([a, b] as const))) });
}
function vRecord(label: Value, fields: readonly Value[]): Value {
  return Object.freeze({ kind: 'record', label, fields: Object.freeze([...fields]) });
}

const HANDOFF_TYPES = new Set(['desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive']);
const DESC_LABELS = new Set(['desc:import-object', 'desc:import-promise', 'desc:export', 'desc:answer',
  'desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive']);

// ---------------------------------------------------------------- values

type Kind = 'ref' | 'bytes' | 'list' | 'struct' | 'record' | 'handoff' | 'leaf';

function kindOf(x: Value): Kind {
  if (x instanceof Ref) return 'ref';
  if (x instanceof Uint8Array) return 'bytes';
  if (Array.isArray(x)) return 'list';
  if (typeof x === 'object' && x !== null) {
    if ('kind' in x && x.kind === 'struct') return 'struct';
    if ('kind' in x && x.kind === 'record') return 'record';
    if ('type' in x && HANDOFF_TYPES.has(x.type)) return 'handoff';
  }
  return 'leaf';
}

function children(x: Value): readonly Value[] {
  if (Array.isArray(x)) return x;
  if (typeof x === 'object' && x !== null && !(x instanceof Ref) && !(x instanceof Uint8Array)) {
    if ('kind' in x && x.kind === 'struct' && 'entries' in x) {
      const out: Value[] = [];
      for (const [k, v] of x.entries) { out.push(k, v); }
      return out;
    }
    if ('kind' in x && x.kind === 'record' && 'fields' in x) return [x.label, ...x.fields];
  }
  return [];
}

/** Walk order (depth-first pre-order); calls fn for each node with its count of containers above. */
function walk(v: Value, fn: (x: Value, above: number) => boolean | void): void {
  const stack: [Value, number][] = [[v, 0]];
  while (stack.length > 0) {
    const top = stack.pop();
    if (!top) break;
    const [x, above] = top;
    if (fn(x, above) === false) return;
    const k = kindOf(x);
    if (k === 'list' || k === 'struct' || k === 'record') {
      const ch = children(x);
      for (let i = ch.length - 1; i >= 0; i--) stack.push([ch[i] ?? 0, above + 1]);
    }
  }
}

export function depthOf(v: Value): number {
  let max = 0;
  walk(v, (x, above) => {
    const k = kindOf(x);
    const d = k === 'list' || k === 'struct' || k === 'record' ? above + 1 : above;
    if (d > max) max = d;
  });
  return max;
}

function refsOf(v: Value): Ref[] {
  const out: Ref[] = [];
  walk(v, (x) => { if (x instanceof Ref) out.push(x); });
  return out;
}


// ------------------------------------------------------------------ nodes

interface Msg {
  readonly args: readonly Value[];
  readonly answer: Ref | undefined;
  readonly receivedOn: SessionImpl | undefined;
  readonly responseEntry?: number;
}

type Waiter =
  | { readonly kind: 'listener'; readonly session: SessionImpl; readonly pos: number }
  | { readonly kind: 'callback'; readonly cb: (s: Settlement) => void };

interface FlushRec { readonly session: SessionImpl; readonly k: number; readonly target: Ref; outstanding: boolean }

interface ImportEntry { readonly kind: 'import-object' | 'import-promise'; readonly ref: Ref; wire: number; held: boolean; obligations: number }

class Node {
  readonly id: number;
  readonly ref: Ref;
  readonly vat: VatImpl;
  readonly type: RefType;
  status: 'pending' | 'fulfilled' | 'broken' = 'pending';
  outcome: Value = false;
  queue: Msg[] = [];
  waiters: Waiter[] = [];
  handler: Handler | undefined;
  bootOf: SessionImpl | undefined;
  promise: Ref | undefined;
  flushRec: FlushRec | undefined;
  session: SessionImpl | undefined;
  pos = -1;
  appReleased = false;
  entryRemoved = false;
  answerLive = false;
  listened = false;
  flushSession: SessionImpl | undefined;
  skip: Ref | undefined;
  constructor(id: number, ref: Ref, vat: VatImpl, type: RefType) {
    this.id = id; this.ref = ref; this.vat = vat; this.type = type;
  }
}

const NODES = new WeakMap<Ref, Node>();
function node(r: Ref): Node {
  const n = NODES.get(r);
  if (!n) throw new Error('unknown ref');
  return n;
}

const isPromiseKind = (t: RefType): boolean => t === 'promise' || t === 'question' || t === 'import-promise';
const isSessionKind = (t: RefType): boolean => t === 'question' || t === 'import-object' || t === 'import-promise';

// --------------------------------------------------------------- sessions

let sessionCounter = 0;

class SessionImpl implements SessionG<Ref> {
  state: 'handshaking' | 'established' | 'ended' = 'handshaking';
  sessionId: Uint8Array | undefined;
  peerPublicKey: Uint8Array | undefined;
  peerLocation: SessionOptionsG<Ref>['location'] | undefined;
  endReason: string | undefined;
  readonly uid = ++sessionCounter;
  readonly vat: VatImpl;
  readonly options: SessionOptionsG<Ref>;
  readonly imports = new Map<number, ImportEntry>();
  readonly exports = new Map<number, { readonly ref: Ref; count: number }>();
  readonly exportPos = new Map<Ref, number>();
  nextExport = 1;
  readonly answers = new Map<number, Ref>();
  nextQuestion = 0;
  readonly bootObj: Ref;
  readonly bootImport: Ref;
  /** questions, import-promises and flush promises of this session, in creation order (SES-END-3). */
  readonly endBreakable: Ref[] = [];

  constructor(vat: VatImpl, options: SessionOptionsG<Ref>) {
    this.vat = vat;
    this.options = options;
    const b = vat.newRef('object');
    node(b).bootOf = this;
    this.bootObj = b;
    const imp = vat.newRef('import-object');
    node(imp).session = this;
    node(imp).pos = 0;
    this.bootImport = imp;
    this.imports.set(0, { kind: 'import-object', ref: imp, wire: 0, held: false, obligations: 0 });
  }

  receive(op: Op): void { this.vat.receive(this, op); }
  receiveInvalid(_error: unknown): void { if (this.state !== 'ended') this.vat.fault(this, 'INVALID_MESSAGE'); }
  abort(reason: string): void {
    if (this.state === 'ended') return;
    this.vat.emit(this, { type: 'op:abort', reason });
    this.vat.endSession(this, reason);
  }
  disconnected(): void { if (this.state !== 'ended') this.vat.endSession(this, 'disconnected'); }
  bootstrap(): Ref {
    if (this.state === 'handshaking') throw new SessionError('NOT_ESTABLISHED', 'not established');
    if (this.state === 'ended') throw new SessionError('ENDED', 'ended');
    return this.bootImport;
  }
}

// -------------------------------------------------------------------- vat

interface Prepared { readonly value: Value; readonly hookDescs: HandoffDescG[] }

class VatImpl implements VatG<Ref, SessionImpl> {
  readonly opts: VatOptionsG<Ref, SessionImpl>;
  readonly all: SessionImpl[] = [];
  refCounter = 0;
  constructor(opts: VatOptionsG<Ref, SessionImpl>) { this.opts = opts; }

  get sessions(): readonly SessionImpl[] { return Object.freeze(this.all.filter((s) => s.state !== 'ended')); }

  newRef(type: RefType): Ref {
    const r = new Ref(TOKEN, type);
    NODES.set(r, new Node(++this.refCounter, r, this, type));
    return r;
  }

  emit(s: SessionImpl, op: Op): void {
    if (s.state === 'ended') throw new Error('model: emission on an ended session');
    s.options.output(op);
  }

  enqueue(turn: () => void): void { this.opts.enqueue(turn); }

  // ------------------------------------------------------------ End, liveness

  end(r: Ref): Ref {
    // Fulfilled links never change, so each visited node may remember a Ref further along its chain.
    let cur = r;
    const path: Node[] = [];
    for (;;) {
      const n = node(cur);
      if (isPromiseKind(n.type) && n.status === 'fulfilled' && n.outcome instanceof Ref) {
        path.push(n);
        cur = n.skip ?? n.outcome;
        continue;
      }
      for (const p of path) p.skip = cur;
      return cur;
    }
  }

  live(r: Ref): boolean {
    const n = node(r);
    if (n.type === 'import-object' || n.type === 'import-promise') return !n.entryRemoved;
    if (n.type === 'question') return n.answerLive;
    return true;
  }

  isRemoteTarget(e: Ref): boolean {
    const n = node(e);
    if (n.type === 'import-object') return true;
    return (n.type === 'question' || n.type === 'import-promise') && n.status === 'pending';
  }

  released(r: Ref): boolean {
    const n = node(r);
    return isSessionKind(n.type) && n.appReleased;
  }

  // -------------------------------------------------------------- API checks

  checkRef(r: Ref): void {
    if (!(r instanceof Ref) || node(r).vat !== this) throw new SessionError('FOREIGN_REF', 'foreign ref');
    if (this.released(r)) throw new SessionError('RELEASED', 'released');
  }

  checkValue(v: Value): void {
    let bad: SessionErrorCode | undefined;
    walk(v, (x) => {
      if (x instanceof Ref) {
        if (node(x).vat !== this) { bad = 'FOREIGN_REF'; return false; }
        if (this.released(x)) { bad = 'RELEASED'; return false; }
      }
      return true;
    });
    if (bad) throw new SessionError(bad, 'bad value');
    if (depthOf(v) > MAX_VALUE_DEPTH) throw new SessionError('TOO_DEEP', 'too deep');
  }

  usable(v: Value): boolean {
    let ok = true;
    walk(v, (x) => { if (x instanceof Ref && node(x).vat !== this) { ok = false; return false; } return true; });
    return ok && depthOf(v) <= MAX_VALUE_DEPTH;
  }

  // ---------------------------------------------------------- writing values

  prepare(s: SessionImpl, v: Value): Prepared | undefined {
    const refs = refsOf(v);
    for (const r of refs) {
      const n = node(r);
      if (!isSessionKind(n.type)) continue;
      const t = n.session;
      if (!t) return undefined;
      if (t === s) { if (!this.live(r)) return undefined; continue; }
      if (t.state === 'ended' || !this.live(r)) return undefined;
    }
    const hookDescs: HandoffDescG[] = [];
    for (const r of refs) {
      const n = node(r);
      if (!isSessionKind(n.type) || n.session === s || !n.session) continue;
      const hook = this.opts.exportHook;
      if (!hook) return undefined;
      const d = hook(r, n.session, s);
      if (d === undefined) return undefined;
      hookDescs.push(d);
    }
    return { value: v, hookDescs };
  }

  exportOf(s: SessionImpl, r: Ref): number {
    if (r === s.bootObj) return 0;
    let pos = s.exportPos.get(r);
    if (pos === undefined) {
      pos = s.nextExport++;
      s.exportPos.set(r, pos);
      s.exports.set(pos, { ref: r, count: 0 });
    }
    const e = s.exports.get(pos);
    if (e) e.count++;
    return pos;
  }

  descOf(s: SessionImpl, r: Ref, hookDescs: HandoffDescG[], hi: { i: number }): Descriptor {
    const n = node(r);
    if (isSessionKind(n.type) && n.session !== s) {
      const d = hookDescs[hi.i++];
      if (!d) throw new Error('model: missing hook descriptor');
      return d;
    }
    if (n.type === 'import-object' || n.type === 'import-promise') return { type: 'desc:export', position: n.pos };
    if (n.type === 'question') return { type: 'desc:answer', position: n.pos };
    const pos = this.exportOf(s, r);
    return n.type === 'promise' ? { type: 'desc:import-promise', position: pos } : { type: 'desc:import-object', position: pos };
  }

  write(s: SessionImpl, p: Prepared): SyrupValue {
    const hi = { i: 0 };
    const rec = (x: Value): SyrupValue => {
      if (x instanceof Ref) return descToSyrup(this.descOf(s, x, p.hookDescs, hi));
      if (x instanceof Uint8Array) return x;
      if (Array.isArray(x)) {
        const out: SyrupValue[] = [];
        for (const c of x) out.push(rec(c));
        return Object.freeze(out);
      }
      if (typeof x === 'object' && x !== null) {
        if ('kind' in x && x.kind === 'struct') {
          const entries: (readonly [SyrupValue, SyrupValue])[] = [];
          for (const [a, b] of x.entries) { const ka = rec(a); entries.push([ka, rec(b)]); }
          return struct(entries);
        }
        if ('kind' in x && x.kind === 'record') {
          const label = rec(x.label);
          const fields: SyrupValue[] = [];
          for (const f of x.fields) fields.push(rec(f));
          return record(label, fields);
        }
        if ('type' in x) return descToSyrup(x);
      }
      if (typeof x === 'boolean' || typeof x === 'bigint' || typeof x === 'number' || typeof x === 'string' || typeof x === 'symbol') return x;
      throw new Error('model: not a value');
    };
    return rec(p.value);
  }

  targetDesc(e: Ref): TargetDesc {
    const n = node(e);
    return n.type === 'question' ? { type: 'desc:answer', position: n.pos } : { type: 'desc:export', position: n.pos };
  }

  // ------------------------------------------------------------- promises

  newPromise(): Ref { return this.newRef('promise'); }

  newResolver(promise: Ref | undefined): Ref {
    const r = this.newRef('resolver');
    node(r).promise = promise;
    return r;
  }

  breakAnswer(answer: Ref | undefined, reason: Value): void {
    if (answer) this.resolvePromise(answer, { ok: false, reason });
  }

  resolvePromise(p: Ref, outcome0: Outcome): void {
    const n = node(p);
    if (n.status !== 'pending') return;
    let outcome = outcome0;
    if (outcome.ok && outcome.value instanceof Ref && this.end(outcome.value) === p) {
      outcome = { ok: false, reason: err('promise cycle') };
    }
    n.status = outcome.ok ? 'fulfilled' : 'broken';
    n.outcome = outcome.ok ? outcome.value : outcome.reason;
    if (n.type === 'promise') {
      const q = n.queue;
      n.queue = [];
      for (const m of q) {
        if (!outcome.ok) this.breakAnswer(m.answer, outcome.reason);
        else if (outcome.value instanceof Ref) this.route(m, outcome.value);
        else this.breakAnswer(m.answer, err('not a reference'));
      }
    }
    const ws = n.waiters;
    n.waiters = [];
    for (const w of ws) {
      if (w.kind === 'listener') this.notify(w.session, w.pos, p);
      else this.applyWhenSettled(p, w.cb);
    }
  }

  // ---------------------------------------------------------------- routing

  route(m: Msg, r: Ref): void {
    const e = this.end(r);
    const n = node(e);
    if (n.type === 'object' || n.type === 'resolver') {
      this.enqueue(() => {
        if (m.receivedOn && m.receivedOn.state === 'ended') return;
        this.deliverTo(e, m);
      });
      return;
    }
    if (n.status === 'broken') { this.breakAnswer(m.answer, n.outcome); return; }
    if (n.status === 'fulfilled') { this.breakAnswer(m.answer, err('not a reference')); return; }
    if (n.type === 'promise') { n.queue.push(m); return; }
    // remote target
    const t = n.session;
    if (!t) throw new Error('model: remote target without session');
    if (t.state === 'ended') { this.breakAnswer(m.answer, err(t.endReason ?? '')); return; }
    if (!this.live(e)) { this.breakAnswer(m.answer, err('released reference')); return; }
    const p = this.prepare(t, m.args);
    if (!p) { this.breakAnswer(m.answer, err('unpassable value')); return; }
    if (!m.answer) {
      const args = this.write(t, p);
      this.emit(t, { type: 'op:deliver', to: this.targetDesc(e), args: asList(args), answerPos: false, resolveMe: false });
      return;
    }
    const q = this.createQuestion(t, e, p);
    this.resolvePromise(m.answer, { ok: true, value: q });
  }

  createQuestion(t: SessionImpl, e: Ref, p: Prepared): Ref {
    const pos = t.nextQuestion++;
    const q = this.newRef('question');
    const qn = node(q);
    qn.session = t; qn.pos = pos; qn.answerLive = true;
    t.endBreakable.push(q);
    const res = this.newResolver(q);
    const args = this.write(t, p);
    const rpos = this.exportOf(t, res);
    this.emit(t, { type: 'op:deliver', to: this.targetDesc(e), args: asList(args), answerPos: pos, resolveMe: { type: 'desc:import-object', position: rpos } });
    return q;
  }

  // -------------------------------------------------------------- delivery

  deliverTo(e: Ref, m: Msg): void {
    const n = node(e);
    if (n.type === 'resolver') {
      if (n.flushRec) {
        if (m.responseEntry !== undefined) this.flushResponseTurn(n.flushRec, m);
        else this.breakAnswer(m.answer, err('bad resolver message'));
        return;
      }
      const a = m.args;
      if (a.length === 2 && (a[0] === SYM('fulfill') || a[0] === SYM('break'))) {
        const x = a[1] ?? false;
        if (n.promise) this.resolvePromise(n.promise, a[0] === SYM('fulfill') ? { ok: true, value: x } : { ok: false, reason: x });
        if (m.answer) this.resolvePromise(m.answer, { ok: true, value: VOID });
      } else {
        this.breakAnswer(m.answer, err('bad resolver message'));
      }
      return;
    }
    if (n.bootOf) {
      const s = n.bootOf;
      const a = m.args;
      if (a[0] === SYM('fetch')) {
        const swiss = a[1];
        if (a.length !== 2 || !(swiss instanceof Uint8Array)) { this.breakAnswer(m.answer, err('bad fetch arguments')); return; }
        let got: Ref | undefined;
        try { got = s.options.fetch ? s.options.fetch(swiss) : undefined; } catch { this.breakAnswer(m.answer, err('handler failed')); return; }
        if (got === undefined) { this.breakAnswer(m.answer, err('unknown swiss number')); return; }
        this.fulfillResult(m.answer, got);
        return;
      }
      const bm = s.options.bootstrapMethods;
      if (!bm) { this.breakAnswer(m.answer, err('unknown bootstrap method')); return; }
      this.callHandler(bm, m);
      return;
    }
    if (n.handler) this.callHandler(n.handler, m);
  }

  callHandler(h: Handler, m: Msg): void {
    let result: Value;
    try { result = h(m.args); } catch { this.breakAnswer(m.answer, err('handler failed')); return; }
    this.fulfillResult(m.answer, result);
  }

  fulfillResult(answer: Ref | undefined, result: Value): void {
    if (!answer) return;
    if (!this.usable(result)) { this.breakAnswer(answer, err('unpassable value')); return; }
    this.resolvePromise(answer, { ok: true, value: freezeValue(result) });
  }

  // ---------------------------------------------------------- notification

  notify(s: SessionImpl, k: number, r: Ref): void {
    if (s.state === 'ended') return;
    const e = this.end(r);
    const n = node(e);
    if (n.type === 'promise' && n.status === 'pending') { n.waiters.push({ kind: 'listener', session: s, pos: k }); return; }
    if (this.isRemoteTarget(e) && k >= 1 && s.options.flush === true) {
      this.flushListener(s, k, e);
      this.removeObligation(s, k);
      return;
    }
    let list: Value[];
    if (n.status === 'broken') list = [SYM('break'), n.outcome];
    else if (n.status === 'fulfilled') list = [SYM('fulfill'), n.outcome];
    else list = [SYM('fulfill'), e];
    this.emitNotification(s, k, list);
    this.removeObligation(s, k);
  }

  emitNotification(s: SessionImpl, k: number, list: Value[]): void {
    let p = this.prepare(s, list);
    if (!p) p = this.prepare(s, [SYM('break'), err('unpassable value')]);
    if (!p) throw new Error('model: unpassable break');
    const args = this.write(s, p);
    this.emit(s, { type: 'op:deliver', to: { type: 'desc:export', position: k }, args: asList(args), answerPos: false, resolveMe: false });
  }

  flushListener(s: SessionImpl, k: number, e: Ref): void {
    const c = this.newResolver(undefined);
    node(c).flushRec = { session: s, k, target: e, outstanding: true };
    const ec = this.exportOf(s, c);
    this.emit(s, { type: 'op:flush', to: { type: 'desc:export', position: k }, confirm: { type: 'desc:import-object', position: ec } });
  }

  flushResponseTurn(rec: FlushRec, m: Msg): void {
    const s = rec.session;
    const k = m.responseEntry ?? 0;
    if (s.state !== 'ended') {
      const e = this.end(rec.target);
      const n = node(e);
      let list: Value[];
      if (n.type === 'promise' && n.status === 'pending') list = [SYM('fulfill'), e];
      else if (n.status === 'broken') list = [SYM('break'), n.outcome];
      else if (n.status === 'fulfilled') list = [SYM('fulfill'), n.outcome];
      else list = [SYM('fulfill'), e];
      this.emitNotification(s, k, list);
      this.removeObligation(s, k);
    }
    if (m.answer) this.resolvePromise(m.answer, { ok: true, value: VOID });
  }

  removeObligation(s: SessionImpl, k: number): void {
    if (k === 0 || s.state === 'ended') return;
    const entry = s.imports.get(k);
    if (!entry) return;
    entry.obligations--;
    this.gcCheck(s, k);
  }

  gcCheck(s: SessionImpl, k: number): void {
    if (k === 0 || s.state === 'ended') return;
    const entry = s.imports.get(k);
    if (!entry || entry.held || entry.obligations > 0) return;
    s.imports.delete(k);
    node(entry.ref).entryRemoved = true;
    this.emit(s, { type: 'op:gc-exports', exportPositions: [k], wireDeltas: [entry.wire] });
  }

  // -------------------------------------------------------------- settlement

  settlementOf(r: Ref): Settlement {
    const e = this.end(r);
    const n = node(e);
    if (n.status === 'broken') return Object.freeze({ state: 'broken', reason: n.outcome });
    if (n.status === 'fulfilled') return Object.freeze({ state: 'fulfilled', value: n.outcome });
    if (n.type === 'object' || n.type === 'resolver' || n.type === 'import-object') return Object.freeze({ state: 'fulfilled', value: e });
    return Object.freeze({ state: 'pending' });
  }

  applyWhenSettled(r: Ref, cb: (s: Settlement) => void): void {
    const e = this.end(r);
    const n = node(e);
    if (isPromiseKind(n.type) && n.status === 'pending') {
      if (n.type === 'import-promise' && !n.listened && !n.entryRemoved && n.session && n.session.state === 'established') {
        n.listened = true;
        const t = n.session;
        const res = this.newResolver(e);
        const pos = this.exportOf(t, res);
        this.emit(t, { type: 'op:listen', to: { type: 'desc:export', position: n.pos }, resolver: { type: 'desc:import-object', position: pos }, wantsPartial: false });
      }
      n.waiters.push({ kind: 'callback', cb });
      return;
    }
    const s = this.settlementOf(r);
    this.enqueue(() => { cb(s); });
  }

  // ---------------------------------------------------------- receiving

  fault(s: SessionImpl, code: string): void {
    this.emit(s, { type: 'op:abort', reason: code });
    this.endSession(s, code);
  }

  endSession(s: SessionImpl, reason: string): void {
    if (s.state === 'ended') return;
    s.state = 'ended';
    s.endReason = reason;
    for (const r of s.endBreakable) {
      const n = node(r);
      if (n.status !== 'pending') continue;
      if (n.type === 'question' && n.appReleased) continue;
      this.resolvePromise(r, { ok: false, reason: err(reason) });
    }
    s.options.onEnd?.(reason);
  }

  receive(s: SessionImpl, op: Op): void {
    if (s.state === 'ended') return;
    if (s.state === 'handshaking') { this.receiveHandshaking(s, op); return; }
    switch (op.type) {
      case 'op:start-session': this.fault(s, 'UNEXPECTED_START'); return;
      case 'op:abort': this.endSession(s, op.reason); return;
      case 'op:deliver': this.receiveDeliver(s, op); return;
      case 'op:listen': this.receiveListen(s, op); return;
      case 'op:gc-exports': this.receiveGcExports(s, op); return;
      case 'op:gc-answers': this.receiveGcAnswers(s, op); return;
      case 'op:flush': this.receiveFlush(s, op); return;
      case 'op:get': case 'op:index': case 'op:untag': {
        const t = this.lookupTarget(s, op.receiver);
        if (typeof t === 'string') { this.fault(s, t); return; }
        if (s.answers.has(op.newAnswerPos)) { this.fault(s, 'ANSWER_IN_USE'); return; }
        const p = this.newPromise();
        s.answers.set(op.newAnswerPos, p);
        this.resolvePromise(p, { ok: false, reason: err('unsupported operation') });
        return;
      }
    }
  }

  receiveHandshaking(s: SessionImpl, op: Op): void {
    if (op.type === 'op:abort') { this.endSession(s, op.reason); return; }
    if (op.type !== 'op:start-session') { this.fault(s, 'NOT_STARTED'); return; }
    if (!verifyStartSession(op)) { this.fault(s, 'BAD_SIGNATURE'); return; }
    if (bytesEqual(op.sessionPubkey, s.options.keyPair.publicKey)) { this.fault(s, 'SAME_KEY'); return; }
    const exp = s.options.expectedPeer;
    if (exp && !samePeer(op.acceptableLocation, exp)) { this.fault(s, 'WRONG_PEER'); return; }
    const L = op.acceptableLocation;
    const others = this.all.filter((o) => o !== s && o.state !== 'ended');
    for (const o of others) {
      if (o.state === 'established' && o.peerLocation && samePeer(o.peerLocation, L)) { this.fault(s, 'DUPLICATE_SESSION'); return; }
    }
    const pidK = publicId(op.sessionPubkey);
    for (const o of others) {
      if (o.state !== 'handshaking') continue;
      const oe = o.options.expectedPeer;
      if (!oe || !samePeer(oe, L)) continue;
      if (comparePublicIds(publicId(o.options.keyPair.publicKey), pidK) === -1) { o.abort('CROSSED_HELLOS'); continue; }
      this.fault(s, 'CROSSED_HELLOS');
      return;
    }
    s.state = 'established';
    s.peerPublicKey = op.sessionPubkey;
    s.peerLocation = L;
    s.sessionId = makeSessionId(publicId(s.options.keyPair.publicKey), publicId(op.sessionPubkey));
    s.options.onEstablished?.();
  }

  lookupTarget(s: SessionImpl, d: TargetDesc): Ref | string {
    if (d.type === 'desc:export') {
      if (d.position === 0) return s.bootObj;
      const e = s.exports.get(d.position);
      return e ? e.ref : 'UNKNOWN_EXPORT';
    }
    const a = s.answers.get(d.position);
    return a ?? 'UNKNOWN_ANSWER';
  }

  checkImport(s: SessionImpl, d: ImportDesc, seen: Map<number, string>): boolean {
    const kind = d.type === 'desc:import-object' ? 'import-object' : 'import-promise';
    const earlier = seen.get(d.position) ?? s.imports.get(d.position)?.kind;
    if (earlier !== undefined && earlier !== kind) return false;
    seen.set(d.position, kind);
    return true;
  }

  countImport(s: SessionImpl, d: ImportDesc, mode: 'args' | 'obligation' | 'response'): void {
    if (d.position === 0) return;
    let entry = s.imports.get(d.position);
    if (!entry) {
      const kind = d.type === 'desc:import-object' ? 'import-object' : 'import-promise';
      const r = this.newRef(kind);
      const n = node(r);
      n.session = s; n.pos = d.position;
      if (kind === 'import-promise') s.endBreakable.push(r);
      entry = { kind, ref: r, wire: 0, held: false, obligations: 0 };
      s.imports.set(d.position, entry);
    }
    entry.wire++;
    if (mode === 'args') { entry.held = true; node(entry.ref).appReleased = false; } else entry.obligations++;
  }

  importRef(s: SessionImpl, pos: number): Ref {
    const e = s.imports.get(pos);
    if (!e) throw new Error('model: missing import entry');
    return e.ref;
  }

  convert(s: SessionImpl, args: SyrupValue, descs: readonly Descriptor[]): readonly Value[] {
    let i = 0;
    const rec = (x: SyrupValue): Value => {
      if (Array.isArray(x)) return Object.freeze(x.map((c: SyrupValue) => rec(c)));
      if (typeof x === 'object' && x !== null && !(x instanceof Uint8Array)) {
        if (isRecord(x) && typeof x.label === 'symbol' && DESC_LABELS.has(Symbol.keyFor(x.label) ?? '')) {
          const d = descs[i++];
          if (!d) throw new Error('model: descriptor count');
          switch (d.type) {
            case 'desc:import-object': case 'desc:import-promise': return this.importRef(s, d.position);
            case 'desc:export': return d.position === 0 ? s.bootObj : (s.exports.get(d.position)?.ref ?? fail());
            case 'desc:answer': return s.answers.get(d.position) ?? fail();
            default: {
              const hook = this.opts.importHook;
              const got = hook ? hook(d, s) : undefined;
              return got === undefined ? d : got;
            }
          }
        }
        if ('kind' in x && x.kind === 'struct') return vStruct(x.entries.map(([a, b]) => { const ka = rec(a); return [ka, rec(b)] as const; }));
        if ('kind' in x && x.kind === 'record') { const label = rec(x.label); return vRecord(label, x.fields.map((f) => rec(f))); }
      }
      return x;
    };
    const out = rec(args);
    if (!Array.isArray(out)) throw new Error('model: args not a list');
    return out;
  }

  receiveDeliver(s: SessionImpl, op: OpDeliver): void {
    const target = this.lookupTarget(s, op.to);
    if (typeof target === 'string') { this.fault(s, target); return; }
    let descs: readonly Descriptor[];
    try { descs = collectDescriptors(op.args, { maxDepth: 1000 }); } catch { this.fault(s, 'INVALID_MESSAGE'); return; }
    const seen = new Map<number, string>();
    for (const d of descs) {
      if (d.type === 'desc:export' || d.type === 'desc:answer') {
        const t = this.lookupTarget(s, d);
        if (typeof t === 'string') { this.fault(s, t); return; }
      } else if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') {
        if (!this.checkImport(s, d, seen)) { this.fault(s, 'IMPORT_KIND'); return; }
      }
    }
    if (op.answerPos !== false && s.answers.has(op.answerPos)) { this.fault(s, 'ANSWER_IN_USE'); return; }
    if (op.resolveMe !== false && !this.checkImport(s, op.resolveMe, seen)) { this.fault(s, 'IMPORT_KIND'); return; }
    const tn = node(target);
    const rec = tn.flushRec && tn.flushRec.session === s ? tn.flushRec : undefined;
    let responseEntry: number | undefined;
    if (rec) {
      if (!rec.outstanding) { this.fault(s, 'FLUSH_ANSWERED'); return; }
      const a = op.args;
      const second = a[1];
      const ok = a.length === 2 && a[0] === SYM('fulfill') && second !== undefined && isRecord(second) &&
        (second.label === SYM('desc:import-object') || second.label === SYM('desc:import-promise'));
      if (!ok) { this.fault(s, 'BAD_FLUSH_RESPONSE'); return; }
      const d = descs[0];
      if (!d || (d.type !== 'desc:import-object' && d.type !== 'desc:import-promise')) { this.fault(s, 'BAD_FLUSH_RESPONSE'); return; }
      responseEntry = d.position;
    }
    // effects (SES-DLV-2)
    for (const d of descs) {
      if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') this.countImport(s, d, rec ? 'response' : 'args');
    }
    if (op.resolveMe !== false) this.countImport(s, op.resolveMe, 'obligation');
    if (rec) rec.outstanding = false;
    const args = this.convert(s, op.args, descs);
    let answer: Ref | undefined;
    if (op.answerPos !== false || op.resolveMe !== false) {
      answer = this.newPromise();
      if (op.answerPos !== false) s.answers.set(op.answerPos, answer);
      if (op.resolveMe !== false) node(answer).waiters.push({ kind: 'listener', session: s, pos: op.resolveMe.position });
    }
    const m: Msg = responseEntry === undefined ? { args, answer, receivedOn: s } : { args, answer, receivedOn: s, responseEntry };
    this.route(m, target);
  }

  receiveListen(s: SessionImpl, op: OpListen): void {
    const target = this.lookupTarget(s, op.to);
    if (typeof target === 'string') { this.fault(s, target); return; }
    if (!this.checkImport(s, op.resolver, new Map())) { this.fault(s, 'IMPORT_KIND'); return; }
    this.countImport(s, op.resolver, 'obligation');
    this.notify(s, op.resolver.position, target);
  }

  receiveGcExports(s: SessionImpl, op: OpGcExports): void {
    const remaining = new Map<number, number>();
    for (let i = 0; i < op.exportPositions.length; i++) {
      const k = op.exportPositions[i] ?? 0;
      const d = op.wireDeltas[i] ?? 0;
      if (k === 0) continue;
      const e = s.exports.get(k);
      if (!e) { this.fault(s, 'GC_UNKNOWN_EXPORT'); return; }
      const rem = remaining.get(k) ?? e.count;
      if (d > rem) { this.fault(s, 'GC_DELTA'); return; }
      remaining.set(k, rem - d);
    }
    for (const [k, rem] of remaining) {
      const e = s.exports.get(k);
      if (!e) continue;
      e.count = rem;
      if (rem === 0) { s.exports.delete(k); s.exportPos.delete(e.ref); }
    }
  }

  receiveGcAnswers(s: SessionImpl, op: OpGcAnswers): void {
    const seen = new Set<number>();
    for (const n of op.answerPositions) {
      if (!s.answers.has(n) || seen.has(n)) { this.fault(s, 'GC_UNKNOWN_ANSWER'); return; }
      seen.add(n);
    }
    for (const n of op.answerPositions) s.answers.delete(n);
  }

  receiveFlush(s: SessionImpl, op: OpFlush): void {
    const to: DescExport = op.to;
    const target = this.lookupTarget(s, to);
    if (typeof target === 'string') { this.fault(s, target); return; }
    const tn = node(target);
    if (tn.type !== 'resolver' || tn.promise === undefined) { this.fault(s, 'FLUSH_NOT_RESOLVER'); return; }
    if (!this.checkImport(s, op.confirm, new Map())) { this.fault(s, 'IMPORT_KIND'); return; }
    this.countImport(s, op.confirm, 'obligation');
    const confirmPos = op.confirm.position;
    const promise = tn.promise;
    this.enqueue(() => {
      if (s.state === 'ended') return;
      const f = this.newPromise();
      node(f).flushSession = s;
      s.endBreakable.push(f);
      const r2 = this.newResolver(f);
      this.resolvePromise(promise, { ok: true, value: f });
      this.notify(s, confirmPos, r2);
    });
  }

  // -------------------------------------------------------------- API

  openSession(options: SessionOptionsG<Ref>): SessionImpl {
    const s = new SessionImpl(this, options);
    this.all.push(s);
    options.output(buildStartSession(options.keyPair.privateKey, options.location));
    return s;
  }

  makeObject(handler: Handler): Ref {
    const r = this.newRef('object');
    node(r).handler = handler;
    return r;
  }

  makePromise(): { readonly promise: Ref; readonly resolver: Ref } {
    const p = this.newPromise();
    const r = this.newResolver(p);
    return Object.freeze({ promise: p, resolver: r });
  }

  checkResolver(r: Ref): Node {
    this.checkRef(r);
    const n = node(r);
    if (n.type !== 'resolver') throw new SessionError('NOT_RESOLVER', 'not a resolver');
    return n;
  }

  resolve(resolver: Ref, value: Value): void {
    const n = this.checkResolver(resolver);
    this.checkValue(value);
    if (n.flushRec || !n.promise) return;
    this.resolvePromise(n.promise, { ok: true, value: freezeValue(value) });
  }

  breakPromise(resolver: Ref, reason: Value): void {
    const n = this.checkResolver(resolver);
    this.checkValue(reason);
    if (n.flushRec || !n.promise) return;
    this.resolvePromise(n.promise, { ok: false, reason: freezeValue(reason) });
  }

  send(target: Ref, args: readonly Value[], options?: { readonly answer?: boolean }): Ref | undefined {
    this.checkRef(target);
    this.checkValue(args);
    const copy = freezeValue(args);
    const list: readonly Value[] = Array.isArray(copy) ? copy : [];
    if (options?.answer !== true) {
      this.route({ args: list, answer: undefined, receivedOn: undefined }, target);
      return undefined;
    }
    const e = this.end(target);
    const en = node(e);
    if (this.isRemoteTarget(e) && this.live(e) && en.session && en.session.state !== 'ended') {
      const p = this.prepare(en.session, list);
      if (!p) {
        const b = this.newPromise();
        this.resolvePromise(b, { ok: false, reason: err('unpassable value') });
        return b;
      }
      return this.createQuestion(en.session, e, p);
    }
    const p = this.newPromise();
    this.route({ args: list, answer: p, receivedOn: undefined }, target);
    return p;
  }

  whenSettled(ref: Ref, callback: (settlement: Settlement) => void): void {
    this.checkRef(ref);
    this.applyWhenSettled(ref, callback);
  }

  settlement(ref: Ref): Settlement {
    this.checkRef(ref);
    return this.settlementOf(ref);
  }

  release(ref: Ref): void {
    if (!(ref instanceof Ref) || node(ref).vat !== this) throw new SessionError('FOREIGN_REF', 'foreign ref');
    const n = node(ref);
    if (n.type === 'import-object' || n.type === 'import-promise') {
      if (n.pos === 0 || n.appReleased) return;
      n.appReleased = true;
      const s = n.session;
      if (!s || n.entryRemoved) return;
      const entry = s.imports.get(n.pos);
      if (!entry || entry.ref !== ref) return;
      entry.held = false;
      this.gcCheck(s, n.pos);
      return;
    }
    if (n.type === 'question') {
      if (n.appReleased) return;
      n.appReleased = true;
      const s = n.session;
      if (n.answerLive && s && s.state === 'established') this.emit(s, { type: 'op:gc-answers', answerPositions: [n.pos] });
      n.answerLive = false;
    }
  }
}

function fail(): never { throw new Error('model: lookup failed after checks'); }

function asList(v: SyrupValue): readonly SyrupValue[] {
  if (!Array.isArray(v)) throw new Error('model: args not a list');
  return v;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** A frozen copy of an application Value (containers copied, leaves kept). */
function freezeValue(v: Value): Value {
  if (v instanceof Ref || v instanceof Uint8Array) return v;
  if (Array.isArray(v)) return Object.freeze(v.map((c: Value) => freezeValue(c)));
  if (typeof v === 'object' && v !== null) {
    if ('kind' in v && v.kind === 'struct') return vStruct(v.entries.map(([a, b]) => [freezeValue(a), freezeValue(b)] as const));
    if ('kind' in v && v.kind === 'record') return vRecord(freezeValue(v.label), v.fields.map((f) => freezeValue(f)));
  }
  return v;
}

export function createVat(options: VatOptionsG<Ref, SessionImpl>): VatImpl {
  return new VatImpl(options);
}

export type ModelSession = SessionImpl;
export type ModelVat = VatImpl;

// ------------------------------------------------------------ inspection

export interface SessionView {
  readonly state: string;
  readonly flush: boolean;
  /** live exports: position, Ref type, whether a resolver with a promise, whether a confirmation resolver */
  readonly exports: readonly { readonly pos: number; readonly type: RefType; readonly resolverWithPromise: boolean; readonly confirm: boolean; readonly count: number; readonly ref: Ref }[];
  readonly answers: readonly number[];
  readonly imports: readonly { readonly pos: number; readonly kind: string; readonly obligations: number; readonly held: boolean }[];
  /** outstanding flushes sent on this session: confirmation export position and target */
  readonly outstanding: readonly { readonly confirmPos: number; readonly target: Ref }[];
  /** confirmation resolvers already answered and still exported */
  readonly answered: readonly number[];
}

export function inspect(s: ModelSession): SessionView {
  const exports = [...s.exports].map(([pos, e]) => {
    const n = node(e.ref);
    return { pos, type: n.type, resolverWithPromise: n.type === 'resolver' && n.promise !== undefined, confirm: n.flushRec !== undefined, count: e.count, ref: e.ref };
  });
  const outstanding: { confirmPos: number; target: Ref }[] = [];
  const answered: number[] = [];
  for (const x of exports) {
    const rec = node(x.ref).flushRec;
    if (rec && rec.session === s) {
      if (rec.outstanding) outstanding.push({ confirmPos: x.pos, target: rec.target });
      else answered.push(x.pos);
    }
  }
  return {
    state: s.state,
    flush: s.options.flush === true,
    exports,
    answers: [...s.answers.keys()],
    imports: [...s.imports].map(([pos, e]) => ({ pos, kind: e.kind, obligations: e.obligations, held: e.held })),
    outstanding,
    answered,
  };
}

/** The session of a session-bound Ref, its position, and the export position on `s` of a resolver's promise's resolver. */
export function refInfo(r: Ref): { readonly type: RefType; readonly session: ModelSession | undefined; readonly pos: number; readonly pending: boolean } {
  const n = node(r);
  return { type: n.type, session: n.session, pos: n.pos, pending: n.status === 'pending' };
}

/** The resolver Refs (with a promise) whose promise End-reaches `target`'s chain start: used to aim a flush at a question's resolver. */
export function resolverOf(r: Ref): Ref | undefined {
  const n = node(r);
  return n.promise;
}

