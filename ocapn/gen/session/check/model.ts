// An independent reference model of spec/nodes/session.md, written from the
// node alone, used as the oracle of the property checks (model.test.ts) and
// of the comparison cases. It has the contract's shape, with its own Ref
// class, so a scenario can be run on the model and on the unit side by side.
// Each rule cites the requirement it models.
import { record, symbol } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { samePeer } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { publicId, sessionId as computeSessionId } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import {
  buildStartSession, collectDescriptors, descToSyrup, verifyStartSession, MessageError,
} from '../../messages/index.ts';
import type { Op, Descriptor, OpDeliver, TargetDesc, ImportDesc } from '../../messages/index.ts';

export const MAX_VALUE_DEPTH = 1000;

export type MRefType = 'object' | 'promise' | 'resolver' | 'import-object' | 'import-promise' | 'question';
export type MSettlement =
  | { readonly state: 'pending' }
  | { readonly state: 'fulfilled'; readonly value: unknown }
  | { readonly state: 'broken'; readonly reason: unknown };
export type MHandler = (args: readonly unknown[]) => unknown;

export type MErrorCode = 'NOT_ESTABLISHED' | 'ENDED' | 'FOREIGN_REF' | 'RELEASED' | 'NOT_RESOLVER' | 'TOO_DEEP';

export class MSessionError extends Error {
  readonly code: MErrorCode;
  constructor(code: MErrorCode, message: string) {
    super(message);
    this.code = code;
    Object.defineProperty(this, 'name', { value: 'SessionError', enumerable: false, configurable: true, writable: true });
  }
}

type PState = { s: 'pending' } | { s: 'fulfilled'; v: unknown } | { s: 'broken'; r: unknown };

interface Msg { readonly args: readonly unknown[]; readonly answer: MRef | undefined }
type Reg = { kind: 'listener'; k: number } | { kind: 'cb'; fn: (s: MSettlement) => void };

interface ImportEntry { kind: 'import-object' | 'import-promise'; ref: MRef; wire: number; held: boolean; obligations: number }

let seqCounter = 0;

export class MRef {
  readonly type: MRefType;
  /** @internal */ readonly owner: ModelSession;
  /** @internal */ readonly seq: number;
  /** @internal promise-kind state */ pstate: PState = { s: 'pending' };
  /** @internal */ queue: Msg[] = [];
  /** @internal */ regs: Reg[] = [];
  /** @internal path-compressed End link */ link: MRef | undefined;
  /** @internal */ handler: MHandler | undefined;
  /** @internal */ isBootstrap = false;
  /** @internal resolver target */ target: MRef | undefined;
  /** @internal */ exportPos: number | undefined;
  /** @internal */ importPos = -1;
  /** @internal */ removed = false;
  /** @internal */ appReleased = false;
  /** @internal question */ answerPos = -1;
  /** @internal */ answerLive = false;
  /** @internal import-promise */ listened = false;
  constructor(owner: ModelSession, type: MRefType) {
    this.owner = owner;
    this.type = type;
    this.seq = seqCounter++;
  }
}

export interface MOptions {
  readonly keyPair: KeyPair;
  readonly location: PeerLocator;
  readonly output: (op: Op) => void;
  readonly enqueue: (turn: () => void) => void;
  readonly expectedPeer?: PeerLocator;
  readonly fetch?: (swissNum: Uint8Array) => unknown;
  readonly bootstrapMethods?: MHandler;
  readonly onEnd?: (reason: string) => void;
}

const SYM_FULFILL = symbol('fulfill');
const SYM_BREAK = symbol('break');
const SYM_FETCH = symbol('fetch');
export const err = (s: string): SyrupValue => record(symbol('desc:error'), [s]);
export const VOID: SyrupValue = record(symbol('void'), []);

class PeerFault extends Error {
  readonly faultCode: string;
  constructor(code: string) {
    super(code);
    this.faultCode = code;
  }
}

function isPlainObj(x: unknown): x is object {
  return typeof x === 'object' && x !== null;
}
function kindOf(x: unknown): unknown {
  return isPlainObj(x) ? Reflect.get(x, 'kind') : undefined;
}
const HANDOFF_TYPES = new Set(['desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive']);
function isHandoff(x: unknown): boolean {
  if (!isPlainObj(x) || x instanceof MRef || x instanceof Uint8Array || Array.isArray(x)) return false;
  const t = Reflect.get(x, 'type');
  return typeof t === 'string' && HANDOFF_TYPES.has(t);
}
function isHandoffDesc(x: unknown): x is Descriptor {
  return isHandoff(x);
}

/** Children of a container in walk order (MSG-WALK-1: struct key then value, record label then fields). */
function children(x: unknown): readonly unknown[] | undefined {
  if (x instanceof MRef || x instanceof Uint8Array) return undefined;
  if (Array.isArray(x)) {
    const arr: readonly unknown[] = x;
    return arr;
  }
  if (isHandoff(x)) return undefined;
  const k = kindOf(x);
  if (k === 'struct' && isPlainObj(x)) {
    const entries: unknown = Reflect.get(x, 'entries');
    const out: unknown[] = [];
    if (Array.isArray(entries)) {
      for (const e of entries) {
        if (Array.isArray(e)) out.push(e[0], e[1]);
      }
    }
    return out;
  }
  if (k === 'record' && isPlainObj(x)) {
    const fields: unknown = Reflect.get(x, 'fields');
    const out: unknown[] = [Reflect.get(x, 'label')];
    if (Array.isArray(fields)) out.push(...fields);
    return out;
  }
  return undefined;
}

/** Rebuilds a container with new children, frozen (SES-VAL-2, SES-VAL-3). */
function rebuild(x: unknown, kids: readonly unknown[]): unknown {
  if (Array.isArray(x)) return Object.freeze([...kids]);
  const k = kindOf(x);
  if (k === 'struct') {
    const entries: (readonly [unknown, unknown])[] = [];
    for (let i = 0; i < kids.length; i += 2) entries.push(Object.freeze([kids[i], kids[i + 1]] as const));
    return Object.freeze({ kind: 'struct', entries: Object.freeze(entries) });
  }
  return Object.freeze({ kind: 'record', label: kids[0], fields: Object.freeze(kids.slice(1)) });
}

/** Iterative post-order map over a Value; `leaf` maps every non-container. */
function mapValue(v: unknown, leaf: (x: unknown) => unknown): unknown {
  interface Frame { node: unknown; kids: readonly unknown[]; i: number; out: unknown[] }
  const top = children(v);
  if (top === undefined) return leaf(v);
  const stack: Frame[] = [{ node: v, kids: top, i: 0, out: [] }];
  let result: unknown;
  while (stack.length > 0) {
    const f = stack[stack.length - 1]!;
    if (f.i < f.kids.length) {
      const c = f.kids[f.i++];
      const ck = children(c);
      if (ck === undefined) f.out.push(leaf(c));
      else stack.push({ node: c, kids: ck, i: 0, out: [] });
    } else {
      stack.pop();
      const built = rebuild(f.node, f.out);
      const parent = stack[stack.length - 1];
      if (parent) parent.out.push(built);
      else result = built;
    }
  }
  return result;
}

/** Depth-first pre-order walk of a Value: visits leaves, reports max depth (SES-VAL-1). Stops past `limit`. */
function walk(v: unknown, visit: (leaf: unknown) => void, limit: number): number {
  const stack: { node: unknown; depth: number }[] = [{ node: v, depth: 1 }];
  let max = 0;
  while (stack.length > 0) {
    const { node, depth } = stack.pop()!;
    if (depth > max) max = depth;
    const ks = children(node);
    if (ks === undefined) {
      visit(node);
      continue;
    }
    if (depth > limit) continue;
    for (let i = ks.length - 1; i >= 0; i--) stack.push({ node: ks[i], depth: depth + 1 });
  }
  return max;
}

/** Container depth only (lists, structs, records): the reading under which leaves do not count. */
function containerDepth(v: unknown, limit: number): number {
  const stack: { node: unknown; depth: number }[] = [{ node: v, depth: 1 }];
  let max = 0;
  while (stack.length > 0) {
    const { node, depth } = stack.pop()!;
    const ks = children(node);
    if (ks === undefined) continue;
    if (depth > max) max = depth;
    if (depth > limit) continue;
    for (const k of ks) stack.push({ node: k, depth: depth + 1 });
  }
  return max;
}

/** Depth used for TOO_DEEP and SES-VAL-4. The node leaves open whether a leaf
 *  counts (see the report); the model uses container depth, and the checks only
 *  use values where both readings agree. */
function valueDepth(v: unknown): number {
  return containerDepth(v, MAX_VALUE_DEPTH + 1);
}

function isRefOf(x: unknown): x is MRef {
  return x instanceof MRef;
}

export class ModelSession {
  #o: MOptions;
  #state: 'handshaking' | 'established' | 'ended' = 'handshaking';
  #sessionId: Uint8Array | undefined;
  #peerPublicKey: Uint8Array | undefined;
  #peerLocation: PeerLocator | undefined;
  #endReason: string | undefined;
  #bootObj: MRef;
  #peerBoot: MRef;
  #imports = new Map<number, ImportEntry>();
  #exports = new Map<number, { ref: MRef; count: number }>();
  #nextExport = 1;
  #answers = new Map<number, MRef>();
  #nextQuestion = 0;
  #remotePromises: MRef[] = []; // questions and import-promises in creation order (SES-END-3)

  constructor(o: MOptions) {
    this.#o = o;
    this.#bootObj = new MRef(this, 'object');
    this.#bootObj.isBootstrap = true;
    this.#peerBoot = new MRef(this, 'import-object');
    this.#peerBoot.importPos = 0;
    // SES-API-1
    o.output(buildStartSession(o.keyPair.privateKey, o.location));
  }

  get state(): 'handshaking' | 'established' | 'ended' { return this.#state; }
  get sessionId(): Uint8Array | undefined { return this.#sessionId; }
  get peerPublicKey(): Uint8Array | undefined { return this.#peerPublicKey; }
  get peerLocation(): PeerLocator | undefined { return this.#peerLocation; }
  get endReason(): string | undefined { return this.#endReason; }

  // ---------------- helpers ----------------

  #emit(op: Op): void {
    this.#o.output(op); // SES-OUT-1
  }

  /** SES-PRM-4 with path compression (SES-NQ-1). */
  #end(r: MRef): MRef {
    const path: MRef[] = [];
    let cur = r;
    for (;;) {
      if (cur.link !== undefined) {
        path.push(cur);
        cur = cur.link;
        continue;
      }
      const isPk = cur.type === 'promise' || cur.type === 'question' || cur.type === 'import-promise';
      if (isPk && cur.pstate.s === 'fulfilled' && isRefOf(cur.pstate.v)) {
        cur.link = cur.pstate.v;
        path.push(cur);
        cur = cur.pstate.v;
        continue;
      }
      break;
    }
    for (const p of path) p.link = cur;
    return cur;
  }

  #isPromiseKind(r: MRef): boolean {
    return r.type === 'promise' || r.type === 'question' || r.type === 'import-promise';
  }

  /** SES-EXP-3 for a single Ref. */
  #refPassable(r: MRef): boolean {
    if (r.type === 'import-object' || r.type === 'import-promise') return !r.removed;
    if (r.type === 'question') return r.answerLive;
    return true;
  }

  #valuePassable(v: unknown): boolean {
    let ok = true;
    walk(v, (leaf) => {
      if (isRefOf(leaf) && !this.#refPassable(leaf)) ok = false;
    }, Number.POSITIVE_INFINITY);
    return ok;
  }

  /** SES-VAL-4: foreign Ref or too deep. */
  #handlerResultUsable(v: unknown): boolean {
    let ok = true;
    walk(v, (leaf) => {
      if (isRefOf(leaf) && leaf.owner !== this) ok = false;
    }, Number.POSITIVE_INFINITY);
    return ok && valueDepth(v) <= MAX_VALUE_DEPTH;
  }

  #allocExport(r: MRef): number {
    // SES-EXP-1
    if (r.exportPos === undefined) {
      r.exportPos = this.#nextExport++;
      this.#exports.set(r.exportPos, { ref: r, count: 0 });
    }
    const e = this.#exports.get(r.exportPos)!;
    e.count += 1;
    return r.exportPos;
  }

  /** SES-EXP-1, SES-EXP-2: the descriptor emitted for a Ref. */
  #descOf(r: MRef): Descriptor {
    if (r === this.#bootObj) return { type: 'desc:import-object', position: 0 };
    switch (r.type) {
      case 'object':
      case 'resolver':
        return { type: 'desc:import-object', position: this.#allocExport(r) };
      case 'promise':
        return { type: 'desc:import-promise', position: this.#allocExport(r) };
      case 'import-object':
      case 'import-promise':
        return { type: 'desc:export', position: r.importPos };
      case 'question':
        return { type: 'desc:answer', position: r.answerPos };
    }
  }

  #targetDesc(r: MRef): TargetDesc {
    if (r.type === 'question') return { type: 'desc:answer', position: r.answerPos };
    return { type: 'desc:export', position: r.importPos };
  }

  /** SES-VAL-3 (caller has checked passability). */
  #toSyrup(v: unknown): SyrupValue {
    const out = mapValue(v, (leaf) => {
      if (isRefOf(leaf)) return descToSyrup(this.#descOf(leaf));
      if (isHandoffDesc(leaf)) return descToSyrup(leaf);
      return leaf;
    });
    return asSyrup(out);
  }

  /** Deeply frozen copy of an application Value (Contract, Values). */
  #freezeCopy(v: unknown): unknown {
    return mapValue(v, (leaf) => leaf);
  }

  // ---------------- checks (SES-API-3, SES-API-4, SES-API-7) ----------------

  #checkState(): void {
    if (this.#state === 'handshaking') throw new MSessionError('NOT_ESTABLISHED', 'not established');
    if (this.#state === 'ended') throw new MSessionError('ENDED', 'ended');
  }

  #isAppReleased(r: MRef): boolean {
    return r.appReleased;
  }

  #checkRef(r: unknown): MRef {
    if (!isRefOf(r) || r.owner !== this) throw new MSessionError('FOREIGN_REF', 'foreign ref');
    if (this.#isAppReleased(r)) throw new MSessionError('RELEASED', 'released');
    return r;
  }

  #checkValue(v: unknown): void {
    let fault: MSessionError | undefined;
    walk(v, (leaf) => {
      if (fault || !isRefOf(leaf)) return;
      if (leaf.owner !== this) fault = new MSessionError('FOREIGN_REF', 'foreign ref in value');
      else if (this.#isAppReleased(leaf)) fault = new MSessionError('RELEASED', 'released ref in value');
    }, Number.POSITIVE_INFINITY);
    if (fault) throw fault;
    if (valueDepth(v) > MAX_VALUE_DEPTH) throw new MSessionError('TOO_DEEP', 'too deep');
  }

  // ---------------- promises (SES-PRM-1) with an explicit work stack ----------------

  #work: (() => void)[][] = [];
  #pending: (() => void)[][] = [];
  #draining = false;

  /** Runs `steps` in order. Called while another step runs, the steps run right
   *  after that step, before the rest of its frame (depth first), in call order;
   *  an explicit stack keeps long promise chains off the call stack (SES-NQ-2). */
  #run(steps: (() => void)[]): void {
    if (this.#draining) {
      this.#pending.push(steps);
      return;
    }
    this.#draining = true;
    this.#work.push(steps.slice().reverse());
    try {
      while (this.#work.length > 0) {
        const frame = this.#work[this.#work.length - 1]!;
        const step = frame.pop();
        if (step === undefined) {
          this.#work.pop();
          continue;
        }
        step();
        const nested = this.#pending;
        this.#pending = [];
        for (let i = nested.length - 1; i >= 0; i--) this.#work.push(nested[i]!.slice().reverse());
      }
    } finally {
      this.#draining = false;
      this.#work = [];
      this.#pending = [];
    }
  }

  #resolve(p: MRef, outcome: PState): void {
    this.#run([() => this.#resolveSteps(p, outcome)]);
  }

  #resolveSteps(p: MRef, outcome: PState): void {
    if (p.pstate.s !== 'pending') return; // once
    let oc = outcome;
    if (oc.s === 'fulfilled' && isRefOf(oc.v) && this.#end(oc.v) === p) oc = { s: 'broken', r: err('promise cycle') }; // SES-PRM-3
    p.pstate = oc;
    const queue = p.queue;
    p.queue = [];
    const regs = p.regs;
    p.regs = [];
    const steps: (() => void)[] = [];
    for (const m of queue) {
      steps.push(() => {
        if (oc.s === 'fulfilled' && isRefOf(oc.v)) this.#route(oc.v, m);
        else if (oc.s === 'broken') this.#breakAnswer(m, oc.r); // SES-PRM-2
        else this.#breakAnswer(m, err('not a reference'));
      });
    }
    for (const reg of regs) {
      steps.push(() => {
        if (reg.kind === 'listener') this.#notify(reg.k, p);
        else this.#settleApply(p, reg.fn);
      });
    }
    this.#run(steps);
  }

  #breakAnswer(m: Msg, reason: unknown): void {
    if (m.answer) this.#resolve(m.answer, { s: 'broken', r: reason });
  }

  // ---------------- routing (SES-RTE-1, SES-RTE-2) ----------------

  #isRemoteTarget(e: MRef): boolean {
    if (e.type === 'import-object') return true;
    if ((e.type === 'question' || e.type === 'import-promise') && e.pstate.s === 'pending') return true;
    return false;
  }

  #route(r: MRef, m: Msg): void {
    const e = this.#end(r);
    if (e.type === 'object' || e.type === 'resolver') {
      this.#o.enqueue(() => this.#deliveryTurn(e, m));
      return;
    }
    if (e.type === 'promise' && e.pstate.s === 'pending') {
      e.queue.push(m);
      return;
    }
    if (this.#isRemoteTarget(e)) {
      if (this.#state === 'ended') this.#breakAnswer(m, err(this.#endReason ?? ''));
      else if (!this.#refPassable(e)) this.#breakAnswer(m, err('released reference'));
      else if (!this.#valuePassable(m.args)) this.#breakAnswer(m, err('unpassable value'));
      else this.#sendToPeer(e, m);
      return;
    }
    if (e.pstate.s === 'broken') {
      this.#breakAnswer(m, e.pstate.r);
      return;
    }
    this.#breakAnswer(m, err('not a reference'));
  }

  #sendToPeer(e: MRef, m: Msg): void {
    if (!m.answer) {
      this.#emit({ type: 'op:deliver', to: this.#targetDesc(e), args: asList(this.#toSyrup(m.args)), answerPos: false, resolveMe: false });
      return;
    }
    const q = this.#makeQuestion(e, m.args);
    this.#resolve(m.answer, { s: 'fulfilled', v: q });
  }

  /** SES-SND-2: creates a question on remote target e and emits its op:deliver. */
  #makeQuestion(e: MRef, args: readonly unknown[]): MRef {
    const n = this.#nextQuestion++;
    const q = new MRef(this, 'question');
    q.answerPos = n;
    q.answerLive = true;
    this.#remotePromises.push(q);
    const res = new MRef(this, 'resolver');
    res.target = q;
    const to = this.#targetDesc(e);
    const converted = asList(this.#toSyrup(args));
    const pos = this.#allocExport(res);
    this.#emit({ type: 'op:deliver', to, args: converted, answerPos: n, resolveMe: { type: 'desc:import-object', position: pos } });
    return q;
  }

  // ---------------- turns (SES-TURN-1, SES-TURN-2, SES-OBJ-*, SES-BOOT-*, SES-RSV-1) ----------------

  #deliveryTurn(e: MRef, m: Msg): void {
    if (this.#state === 'ended') return; // SES-TURN-2
    if (e.isBootstrap) {
      this.#bootstrapTurn(m);
      return;
    }
    if (e.type === 'resolver') {
      this.#resolverMessage(e, m.args, m.answer);
      return;
    }
    const h = e.handler;
    if (!h) return;
    this.#callHandler(() => h(m.args), m);
  }

  #callHandler(f: () => unknown, m: Msg): void {
    let result: unknown;
    try {
      result = f();
    } catch {
      this.#breakAnswer(m, err('handler failed')); // SES-OBJ-2
      return;
    }
    if (!m.answer) return;
    if (!this.#handlerResultUsable(result)) {
      this.#breakAnswer(m, err('unpassable value')); // SES-VAL-4
      return;
    }
    this.#resolve(m.answer, { s: 'fulfilled', v: this.#freezeCopy(result) });
  }

  #bootstrapTurn(m: Msg): void {
    const a = m.args;
    if (a.length > 0 && a[0] === SYM_FETCH) {
      const s = a[1];
      if (a.length !== 2 || !(s instanceof Uint8Array)) {
        this.#breakAnswer(m, err('bad fetch arguments'));
        return;
      }
      const fetch = this.#o.fetch;
      let result: unknown;
      try {
        result = fetch ? fetch(s) : undefined;
      } catch {
        this.#breakAnswer(m, err('handler failed'));
        return;
      }
      if (result === undefined) {
        this.#breakAnswer(m, err('unknown swiss number'));
        return;
      }
      if (!m.answer) return;
      if (!this.#handlerResultUsable(result)) {
        this.#breakAnswer(m, err('unpassable value'));
        return;
      }
      this.#resolve(m.answer, { s: 'fulfilled', v: result });
      return;
    }
    const bm = this.#o.bootstrapMethods;
    if (!bm) {
      this.#breakAnswer(m, err('unknown bootstrap method'));
      return;
    }
    this.#callHandler(() => bm(a), m);
  }

  #resolverMessage(res: MRef, a: readonly unknown[], answer: MRef | undefined): void {
    if (a.length === 2 && (a[0] === SYM_FULFILL || a[0] === SYM_BREAK)) {
      const target = res.target;
      if (target) this.#resolve(target, a[0] === SYM_FULFILL ? { s: 'fulfilled', v: a[1] } : { s: 'broken', r: a[1] });
      if (answer) this.#resolve(answer, { s: 'fulfilled', v: VOID });
      return;
    }
    if (answer) this.#resolve(answer, { s: 'broken', r: err('bad resolver message') });
  }

  // ---------------- notification (SES-NOT-1) and settlement (SES-SET-1, SES-SET-2) ----------------

  #notify(k: number, r: MRef): void {
    if (this.#state !== 'established') return;
    const e = this.#end(r);
    if (e.type === 'promise' && e.pstate.s === 'pending') {
      e.regs.push({ kind: 'listener', k });
      return;
    }
    let value: unknown[];
    if (this.#isPromiseKind(e) && e.pstate.s === 'broken') value = [SYM_BREAK, e.pstate.r];
    else if (this.#isPromiseKind(e) && e.pstate.s === 'fulfilled') value = [SYM_FULFILL, e.pstate.v];
    else value = [SYM_FULFILL, e];
    if (!this.#valuePassable(value)) value = [SYM_BREAK, err('unpassable value')];
    this.#emit({ type: 'op:deliver', to: { type: 'desc:export', position: k }, args: asList(this.#toSyrup(value)), answerPos: false, resolveMe: false });
    if (k >= 1) {
      const entry = this.#imports.get(k);
      if (entry) {
        entry.obligations -= 1;
        this.#gc(entry); // SES-GC-2
      }
    }
  }

  #settleApply(r: MRef, fn: (s: MSettlement) => void): void {
    const e = this.#end(r);
    if (this.#isPromiseKind(e) && e.pstate.s === 'pending') {
      if (e.type === 'import-promise' && !e.listened && this.#state === 'established') {
        e.listened = true;
        const res = new MRef(this, 'resolver');
        res.target = e;
        const pos = this.#allocExport(res);
        this.#emit({ type: 'op:listen', to: { type: 'desc:export', position: e.importPos }, resolver: { type: 'desc:import-object', position: pos }, wantsPartial: false });
      }
      e.regs.push({ kind: 'cb', fn });
      return;
    }
    this.#o.enqueue(() => fn(this.#settlementOf(r)));
  }

  #settlementOf(r: MRef): MSettlement {
    const e = this.#end(r);
    if (this.#isPromiseKind(e)) {
      if (e.pstate.s === 'broken') return Object.freeze({ state: 'broken', reason: e.pstate.r });
      if (e.pstate.s === 'fulfilled') return Object.freeze({ state: 'fulfilled', value: e.pstate.v });
      return Object.freeze({ state: 'pending' });
    }
    if (e.type === 'object' || e.type === 'resolver' || e.type === 'import-object') return Object.freeze({ state: 'fulfilled', value: e });
    return Object.freeze({ state: 'pending' });
  }

  // ---------------- GC (SES-GC-1 .. SES-GC-7) ----------------

  #gc(entry: ImportEntry): void {
    if (this.#state !== 'established') return; // SES-GC-2
    if (entry.held || entry.obligations > 0) return;
    const k = entry.ref.importPos;
    if (this.#imports.get(k) !== entry) return;
    this.#imports.delete(k);
    entry.ref.removed = true;
    this.#emit({ type: 'op:gc-exports', exportPositions: [k], wireDeltas: [entry.wire] });
  }

  // ---------------- receiving ----------------

  receive(op: Op): void {
    if (this.#state === 'ended') return; // SES-END-5
    try {
      if (this.#state === 'handshaking') this.#receiveHandshaking(op);
      else this.#receiveEstablished(op);
    } catch (e) {
      if (e instanceof PeerFault) this.#fault(e.faultCode);
      else throw e;
    }
  }

  receiveInvalid(_error: unknown): void {
    if (this.#state === 'ended') return;
    this.#fault('INVALID_MESSAGE'); // SES-ERR-1
  }

  #fault(code: string): void {
    // SES-ERR-2
    this.#emit({ type: 'op:abort', reason: code });
    this.#endWith(code);
  }

  #receiveHandshaking(op: Op): void {
    if (op.type === 'op:abort') {
      this.#endWith(op.reason); // SES-HS-4
      return;
    }
    if (op.type !== 'op:start-session') throw new PeerFault('NOT_STARTED');
    if (!verifyStartSession(op)) throw new PeerFault('BAD_SIGNATURE');
    if (bytesEqual(op.sessionPubkey, this.#o.keyPair.publicKey)) throw new PeerFault('SAME_KEY');
    if (this.#o.expectedPeer !== undefined && !samePeer(op.acceptableLocation, this.#o.expectedPeer)) throw new PeerFault('WRONG_PEER');
    this.#state = 'established';
    this.#peerPublicKey = op.sessionPubkey;
    this.#peerLocation = op.acceptableLocation;
    this.#sessionId = computeSessionId(publicId(this.#o.keyPair.publicKey), publicId(op.sessionPubkey));
  }

  #checkTarget(d: TargetDesc): void {
    if (d.type === 'desc:export') {
      if (d.position !== 0 && !this.#exports.has(d.position)) throw new PeerFault('UNKNOWN_EXPORT');
    } else if (!this.#answers.has(d.position)) throw new PeerFault('UNKNOWN_ANSWER');
  }

  #targetRef(d: TargetDesc): MRef {
    if (d.type === 'desc:export') return d.position === 0 ? this.#bootObj : this.#exports.get(d.position)!.ref;
    return this.#answers.get(d.position)!;
  }

  #checkImport(d: ImportDesc, seen: Map<number, string>): void {
    const k = d.position;
    const entryKind = this.#imports.get(k)?.kind;
    const live = k === 0 ? 'desc:import-object' : entryKind !== undefined ? `desc:${entryKind}` : seen.get(k);
    if (live !== undefined && live !== d.type) throw new PeerFault('IMPORT_KIND');
    seen.set(k, d.type);
  }

  /** SES-IMP-1, SES-IMP-3: count one received occurrence and return its Ref. */
  #importOccurrence(d: ImportDesc, how: 'args' | 'resolver'): MRef {
    const k = d.position;
    if (k === 0) return this.#peerBoot;
    let entry = this.#imports.get(k);
    if (!entry) {
      const kind = d.type === 'desc:import-object' ? 'import-object' : 'import-promise';
      const ref = new MRef(this, kind);
      ref.importPos = k;
      if (kind === 'import-promise') this.#remotePromises.push(ref);
      entry = { kind, ref, wire: 0, held: false, obligations: 0 };
      this.#imports.set(k, entry);
    }
    entry.wire += 1;
    if (how === 'args') entry.held = true;
    else entry.obligations += 1;
    return entry.ref;
  }

  #receiveEstablished(op: Op): void {
    switch (op.type) {
      case 'op:start-session':
        throw new PeerFault('UNEXPECTED_START'); // SES-HS-5
      case 'op:abort':
        this.#endWith(op.reason);
        return;
      case 'op:deliver':
        this.#receiveDeliver(op);
        return;
      case 'op:listen': {
        this.#checkTarget(op.to);
        this.#checkImport(op.resolver, new Map());
        const ref = this.#importOccurrence(op.resolver, 'resolver');
        void ref;
        this.#run([() => this.#notify(op.resolver.position, this.#targetRef(op.to))]);
        return;
      }
      case 'op:gc-exports': {
        const remaining = new Map<number, number>();
        op.exportPositions.forEach((k, i) => {
          if (k === 0) return;
          const ex = this.#exports.get(k);
          if (!ex) throw new PeerFault('GC_UNKNOWN_EXPORT');
          const left = remaining.get(k) ?? ex.count;
          const d = op.wireDeltas[i] ?? 0;
          if (d > left) throw new PeerFault('GC_DELTA');
          remaining.set(k, left - d);
        });
        for (const [k, left] of remaining) {
          const ex = this.#exports.get(k)!;
          ex.count = left;
          if (left === 0) {
            this.#exports.delete(k);
            ex.ref.exportPos = undefined;
          }
        }
        return;
      }
      case 'op:gc-answers': {
        const seen = new Set<number>();
        for (const n of op.answerPositions) {
          if (!this.#answers.has(n) || seen.has(n)) throw new PeerFault('GC_UNKNOWN_ANSWER');
          seen.add(n);
        }
        for (const n of op.answerPositions) this.#answers.delete(n);
        return;
      }
      case 'op:flush':
        throw new PeerFault('UNSUPPORTED_FLUSH');
      case 'op:get':
      case 'op:index':
      case 'op:untag': {
        this.#checkTarget(op.receiver);
        if (this.#answers.has(op.newAnswerPos)) throw new PeerFault('ANSWER_IN_USE');
        const a = new MRef(this, 'promise');
        a.pstate = { s: 'broken', r: err('unsupported operation') };
        this.#answers.set(op.newAnswerPos, a);
        return;
      }
    }
  }

  #receiveDeliver(op: OpDeliver): void {
    // SES-DLV-1 checks
    this.#checkTarget(op.to);
    let descs: readonly Descriptor[];
    try {
      descs = collectDescriptors(op.args, { maxDepth: 1000 });
    } catch (e) {
      if (e instanceof MessageError) throw new PeerFault('INVALID_MESSAGE');
      throw e;
    }
    const seen = new Map<number, string>();
    for (const d of descs) {
      if (d.type === 'desc:export' || d.type === 'desc:answer') this.#checkTarget(d);
      else if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') this.#checkImport(d, seen);
    }
    if (op.answerPos !== false && this.#answers.has(op.answerPos)) throw new PeerFault('ANSWER_IN_USE');
    if (op.resolveMe !== false) this.#checkImport(op.resolveMe, seen);
    // SES-DLV-2 effects
    const refs: unknown[] = [];
    for (const d of descs) {
      if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') refs.push(this.#importOccurrence(d, 'args'));
      else if (d.type === 'desc:export') refs.push(this.#targetRef(d));
      else if (d.type === 'desc:answer') refs.push(this.#targetRef(d));
      else refs.push(d);
    }
    if (op.resolveMe !== false) this.#importOccurrence(op.resolveMe, 'resolver');
    const args = this.#incoming(op.args, refs);
    let answer: MRef | undefined;
    if (op.answerPos !== false || op.resolveMe !== false) {
      answer = new MRef(this, 'promise');
      if (op.answerPos !== false) this.#answers.set(op.answerPos, answer);
      if (op.resolveMe !== false) answer.regs.push({ kind: 'listener', k: op.resolveMe.position });
    }
    const target = this.#targetRef(op.to);
    const m: Msg = { args, answer };
    this.#run([() => this.#route(target, m)]);
  }

  /** SES-VAL-2: replaces descriptor occurrences, in walk order, by `refs`. */
  #incoming(args: readonly SyrupValue[], refs: readonly unknown[]): readonly unknown[] {
    let i = 0;
    const conv = mapDescAware(args, () => refs[i++]);
    if (i !== refs.length || !Array.isArray(conv)) throw new Error('model: descriptor walk mismatch');
    const list: readonly unknown[] = conv;
    return list;
  }

  // ---------------- ending (SES-END-*) ----------------

  #endWith(reason: string): void {
    if (this.#state === 'ended') return;
    this.#state = 'ended';
    this.#endReason = reason;
    const steps: (() => void)[] = [];
    for (const r of this.#remotePromises) {
      if (r.pstate.s !== 'pending') continue;
      if (r.type === 'question' && r.appReleased) continue;
      steps.push(() => this.#resolveSteps(r, { s: 'broken', r: err(reason) }));
    }
    this.#run(steps);
    this.#o.onEnd?.(reason);
  }

  abort(reason: string): void {
    if (this.#state === 'ended') return;
    this.#emit({ type: 'op:abort', reason });
    this.#endWith(reason);
  }

  disconnected(): void {
    if (this.#state === 'ended') return;
    this.#endWith('disconnected');
  }

  // ---------------- application API ----------------

  bootstrap(): MRef {
    this.#checkState();
    return this.#peerBoot;
  }

  makeObject(handler: MHandler): MRef {
    const r = new MRef(this, 'object');
    r.handler = handler;
    return r;
  }

  makePromise(): { readonly promise: MRef; readonly resolver: MRef } {
    const p = new MRef(this, 'promise');
    const r = new MRef(this, 'resolver');
    r.target = p;
    return Object.freeze({ promise: p, resolver: r });
  }

  #checkResolver(resolver: unknown): MRef {
    const r = this.#checkRef(resolver);
    if (r.type !== 'resolver') throw new MSessionError('NOT_RESOLVER', 'not a resolver');
    return r;
  }

  resolve(resolver: unknown, value: unknown): void {
    const r = this.#checkResolver(resolver);
    this.#checkValue(value);
    const v = this.#freezeCopy(value);
    if (r.target) this.#resolve(r.target, { s: 'fulfilled', v });
  }

  breakPromise(resolver: unknown, reason: unknown): void {
    const r = this.#checkResolver(resolver);
    this.#checkValue(reason);
    const v = this.#freezeCopy(reason);
    if (r.target) this.#resolve(r.target, { s: 'broken', r: v });
  }

  send(target: unknown, args: readonly unknown[], options?: { readonly answer?: boolean }): MRef | undefined {
    this.#checkState();
    const t = this.#checkRef(target);
    this.#checkValue(args);
    const copy = this.#freezeCopy(args);
    const list: readonly unknown[] = Array.isArray(copy) ? copy : [];
    if (options?.answer !== true) {
      this.#run([() => this.#route(t, { args: list, answer: undefined })]);
      return undefined;
    }
    const e = this.#end(t);
    if (this.#isRemoteTarget(e) && this.#refPassable(e)) {
      let q: MRef | undefined;
      this.#run([() => { q = this.#makeQuestion(e, list); }]);
      return q;
    }
    const p = new MRef(this, 'promise');
    this.#run([() => this.#route(t, { args: list, answer: p })]);
    return p;
  }

  whenSettled(ref: unknown, callback: (s: MSettlement) => void): void {
    const r = this.#checkRef(ref);
    this.#run([() => this.#settleApply(r, callback)]);
  }

  settlement(ref: unknown): MSettlement {
    const r = this.#checkRef(ref);
    return this.#settlementOf(r);
  }

  release(ref: unknown): void {
    if (!isRefOf(ref) || ref.owner !== this) throw new MSessionError('FOREIGN_REF', 'foreign ref');
    if (ref.type === 'import-object' || ref.type === 'import-promise') {
      if (ref.importPos === 0 || ref.appReleased) return;
      ref.appReleased = true; // SES-REL-1
      const entry = this.#imports.get(ref.importPos);
      if (entry && entry.ref === ref) {
        entry.held = false;
        this.#gc(entry);
      }
      return;
    }
    if (ref.type === 'question') {
      if (ref.appReleased) return;
      ref.appReleased = true; // SES-REL-2
      if (ref.answerLive && this.#state === 'established') {
        ref.answerLive = false;
        this.#emit({ type: 'op:gc-answers', answerPositions: [ref.answerPos] });
      }
    }
  }
}

/** Rebuilds a received Syrup value, replacing each descriptor occurrence (found as collectDescriptors finds them) by `next()`. */
function mapDescAware(v: SyrupValue, next: () => unknown): unknown {
  // A record is a descriptor occurrence when collectDescriptors of it alone yields exactly it at top level.
  const isDescRecord = (x: unknown): boolean => {
    if (kindOf(x) !== 'record' || !isPlainObj(x)) return false;
    const label: unknown = Reflect.get(x, 'label');
    if (typeof label !== 'symbol') return false;
    const name = Symbol.keyFor(label);
    return name !== undefined && DESC_LABELS.has(name);
  };
  interface Frame { node: unknown; kids: readonly unknown[]; i: number; out: unknown[] }
  const kidsOf = (x: unknown): readonly unknown[] | undefined => (isDescRecord(x) ? undefined : children(x));
  const top = kidsOf(v);
  if (top === undefined) return isDescRecord(v) ? next() : v;
  const stack: Frame[] = [{ node: v, kids: top, i: 0, out: [] }];
  let result: unknown;
  while (stack.length > 0) {
    const f = stack[stack.length - 1]!;
    if (f.i < f.kids.length) {
      const c = f.kids[f.i++];
      const ck = kidsOf(c);
      if (ck === undefined) f.out.push(isDescRecord(c) ? next() : c);
      else stack.push({ node: c, kids: ck, i: 0, out: [] });
    } else {
      stack.pop();
      const built = rebuild(f.node, f.out);
      const parent = stack[stack.length - 1];
      if (parent) parent.out.push(built);
      else result = built;
    }
  }
  return result;
}

const DESC_LABELS = new Set([
  'desc:import-object', 'desc:import-promise', 'desc:export', 'desc:answer',
  'desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive',
]);

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function isSyrup(x: unknown): x is SyrupValue {
  return x !== undefined && x !== null;
}
function asSyrup(x: unknown): SyrupValue {
  if (!isSyrup(x)) throw new TypeError('not a Syrup value');
  return x;
}
function asList(x: SyrupValue): readonly SyrupValue[] {
  if (!Array.isArray(x)) throw new TypeError('not a list');
  const l: readonly SyrupValue[] = x;
  return l;
}

export function createModelSession(o: MOptions): ModelSession {
  return new ModelSession(o);
}
