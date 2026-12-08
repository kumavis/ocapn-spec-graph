// The vat: local objects, promises and resolvers, routing, resolution, notification, turns,
// and writing Values on a session.

import { descToSyrup } from '../messages/index.ts';
import type { TargetDesc } from '../messages/index.ts';
import type { SyrupValue, SyrupList } from '../syrup/index.ts';
import { Ref, RefData, refData, PENDING, FULFILLED, BROKEN } from './ref.ts';
import type { Msg, Listener, ImportEntry } from './ref.ts';
import {
  SessionError, MAX_VALUE_DEPTH,
} from './types.ts';
import type {
  Value, ValueList, Handler, Settlement, VatOptions, SessionOptions, SendOptions, Session, Vat, HandoffDesc,
  SessionErrorCode,
} from './types.ts';
import { scan, walk, freezeCopy, freezeCopyList, isHandoffDesc } from './values.ts';
import type { Builder } from './values.ts';
import { SessionImpl } from './session.ts';
import { FULFILL, BREAK, FETCH, VOID, err, exportDesc, importObjectDesc, answerDesc } from './wire.ts';

function isScalar(x: Value): x is boolean | bigint | number | string | symbol | Uint8Array {
  const t = typeof x;
  return t === 'boolean' || t === 'bigint' || t === 'number' || t === 'string' || t === 'symbol' || x instanceof Uint8Array;
}

function isPromiseKind(d: RefData): boolean {
  return d.type === 'promise' || d.type === 'question' || d.type === 'import-promise';
}

/** An export entry of a session (SES-EXP-1). */
export interface ExportEntry {
  readonly pos: number;
  readonly ref: RefData;
  count: number;
}

interface ResFrame {
  readonly p: RefData;
  readonly queue: Msg[] | null;
  qi: number;
  readonly listeners: Listener[] | null;
  li: number;
}

class Stop {}
const STOP = new Stop();

export class VatImpl implements Vat {
  readonly enqueueFn: (turn: () => void) => void;
  readonly options: VatOptions;
  readonly all: SessionImpl[] = [];
  #seq = 0;
  #resStack: ResFrame[] = [];
  #resRunning = false;

  constructor(options: VatOptions) {
    // req: SES-API-1
    this.options = options;
    this.enqueueFn = options.enqueue;
  }

  newRefData(type: RefData['type'], session: SessionImpl | null): RefData {
    return new RefData(this, type, this.#seq++, session);
  }

  // ---------- Surface ----------

  // req: SES-API-8
  get sessions(): readonly Session[] {
    const out: Session[] = [];
    for (const s of this.all) if (s.state !== 'ended') out.push(s);
    return Object.freeze(out);
  }

  openSession(options: SessionOptions): Session {
    const s = new SessionImpl(this, options);
    this.all.push(s);
    s.start();
    return s;
  }

  // req: SES-API-6
  makeObject(handler: Handler): Ref {
    const d = this.newRefData('object', null);
    d.handler = handler;
    return d.ref;
  }

  makePromise(): { readonly promise: Ref; readonly resolver: Ref } {
    const p = this.newRefData('promise', null);
    const r = this.newRefData('resolver', null);
    r.resolves = p;
    return Object.freeze({ promise: p.ref, resolver: r.ref });
  }

  resolve(resolver: Ref, value: Value): void {
    const r = this.#checkResolver(resolver);
    this.#checkValue(value);
    // req: SES-RSV-1
    this.resolvePromise(r.resolves!, FULFILLED, freezeCopy(value));
  }

  breakPromise(resolver: Ref, reason: Value): void {
    const r = this.#checkResolver(resolver);
    this.#checkValue(reason);
    this.resolvePromise(r.resolves!, BROKEN, freezeCopy(reason));
  }

  send(target: Ref, args: ValueList, options?: SendOptions): Ref | undefined {
    const t = this.#checkTarget(target);
    this.#checkValue(args);
    const list = freezeCopyList(args);
    if (options?.answer !== true) {
      // req: SES-SND-1
      this.route(t, { args: list, answer: null, recv: null });
      return undefined;
    }
    // req: SES-SND-2
    const e = this.endOf(t);
    if (this.isRemoteTarget(e)) {
      const T = e.session!;
      if (T.state !== 'ended' && this.isLive(e)) {
        const plan = this.prepare(list, T);
        if (plan === null) {
          const p = this.newRefData('promise', null);
          this.resolvePromise(p, BROKEN, err('unpassable value'));
          return p.ref;
        }
        return this.createQuestion(T, e, list, plan).ref;
      }
    }
    const p = this.newRefData('promise', null);
    this.route(t, { args: list, answer: p, recv: null });
    return p.ref;
  }

  // req: SES-SET-1
  whenSettled(ref: Ref, callback: (settlement: Settlement) => void): void {
    const d = this.#checkTarget(ref);
    this.applySet(d, callback);
  }

  // req: SES-SET-2
  settlement(ref: Ref): Settlement {
    const d = this.#checkTarget(ref);
    return this.settlementOf(this.endOf(d));
  }

  release(ref: Ref): void {
    const d = this.#own(ref);
    if (d.type === 'import-object' || d.type === 'import-promise') {
      // req: SES-REL-1
      const entry = d.entry!;
      if (entry.pos === 0 || d.appReleased) return; // req: SES-GC-4
      d.appReleased = true;
      if (!entry.removed) {
        entry.held = false;
        d.session!.gcCheck(entry);
      }
    } else if (d.type === 'question') {
      // req: SES-REL-2
      if (d.appReleased) return;
      d.appReleased = true;
      const T = d.session!;
      if (d.answerLive && T.state === 'established') {
        T.emit({ type: 'op:gc-answers', answerPositions: Object.freeze([d.answerPos]) });
      }
      d.answerLive = false;
    }
  }

  // ---------- Argument checks (SES-API-4, SES-API-7) ----------

  #own(ref: Ref): RefData {
    const d = refData(ref);
    // req: SES-API-4
    if (d.vat !== this) throw new SessionError('FOREIGN_REF', 'the Ref belongs to another vat');
    return d;
  }

  // req: SES-API-7
  #checkTarget(ref: Ref): RefData {
    const d = this.#own(ref);
    if (d.appReleased) throw new SessionError('RELEASED', 'the Ref was released');
    return d;
  }

  #checkResolver(ref: Ref): RefData {
    const d = this.#checkTarget(ref);
    if (d.type !== 'resolver') throw new SessionError('NOT_RESOLVER', 'not a resolver');
    return d;
  }

  #checkValue(v: Value): void {
    let fault: SessionErrorCode | null = null;
    const depth = scan(v, (x) => {
      if (x instanceof Ref) {
        const d = refData(x);
        if (d.vat !== this) fault = 'FOREIGN_REF';
        else if (d.appReleased) fault = 'RELEASED';
        if (fault !== null) return true;
      }
      return false;
    });
    if (fault !== null) throw new SessionError(fault, 'the Value holds a Ref it may not');
    if (depth > MAX_VALUE_DEPTH) throw new SessionError('TOO_DEEP', 'the Value is too deep');
  }

  /** SES-VAL-4: a Ref of another Vat or a depth beyond the limit makes a result unusable. */
  #usable(v: Value): boolean {
    let bad = false;
    const depth = scan(v, (x) => {
      if (x instanceof Ref && refData(x).vat !== this) {
        bad = true;
        return true;
      }
      return false;
    });
    return !bad && depth <= MAX_VALUE_DEPTH;
  }

  // ---------- End, liveness, settlement ----------

  // req: SES-PRM-4, SES-NQ-1
  endOf(r: RefData): RefData {
    let e = r;
    while (e.fwd !== null) e = e.fwd;
    let c = r;
    while (c.fwd !== null && c.fwd !== e) {
      const n: RefData = c.fwd;
      c.fwd = e;
      c = n;
    }
    return e;
  }

  // req: SES-EXP-3
  isLive(d: RefData): boolean {
    if (d.session === null) return true;
    if (d.type === 'question') return d.answerLive;
    return d.entry !== null && !d.entry.removed;
  }

  isRemoteTarget(e: RefData): boolean {
    if (e.type === 'import-object') return true;
    return (e.type === 'question' || e.type === 'import-promise') && e.pstate === PENDING;
  }

  settlementOf(e: RefData): Settlement {
    if (e.pstate === BROKEN) return Object.freeze({ state: 'broken', reason: e.value });
    if (e.pstate === FULFILLED) return Object.freeze({ state: 'fulfilled', value: e.value });
    if (e.type === 'object' || e.type === 'resolver' || e.type === 'import-object') {
      return Object.freeze({ state: 'fulfilled', value: e.ref });
    }
    return Object.freeze({ state: 'pending' });
  }

  // ---------- Resolution (SES-PRM-1) ----------

  // req: SES-NQ-2
  /** Resolves p; nested resolutions are run depth-first from an explicit stack (SES-NQ-2). */
  resolvePromise(p: RefData, state: 1 | 2, value: Value): void {
    // req: SES-PRM-1
    if (p.pstate !== PENDING) return;
    let st: 1 | 2 = state;
    let v: Value = value;
    if (st === FULFILLED && v instanceof Ref) {
      // req: SES-PRM-3
      if (this.endOf(refData(v)) === p) {
        st = BROKEN;
        v = err('promise cycle');
      }
    }
    p.pstate = st;
    p.value = v;
    if (st === FULFILLED && v instanceof Ref) p.fwd = refData(v);
    const frame: ResFrame = { p, queue: p.queue, qi: 0, listeners: p.listeners, li: 0 };
    p.queue = null;
    p.listeners = null;
    this.#resStack.push(frame);
    if (this.#resRunning) return;
    this.#resRunning = true;
    try {
      const stack = this.#resStack;
      while (stack.length > 0) {
        const top = stack[stack.length - 1]!;
        if (top.queue !== null && top.qi < top.queue.length) {
          const msg = top.queue[top.qi++]!;
          this.#dispatchQueued(top.p, msg);
          continue;
        }
        if (top.listeners !== null && top.li < top.listeners.length) {
          const l = top.listeners[top.li++]!;
          if (l.kind === 'peer') this.notify(l.session, l.entry, top.p);
          else this.applySet(top.p, l.cb);
          continue;
        }
        stack.pop();
      }
    } finally {
      this.#resStack = [];
      this.#resRunning = false;
    }
  }

  #dispatchQueued(p: RefData, msg: Msg): void {
    if (p.pstate === FULFILLED && p.value instanceof Ref) {
      this.route(refData(p.value), msg);
    } else if (msg.answer !== null) {
      // req: SES-PRM-2
      this.resolvePromise(msg.answer, BROKEN, p.pstate === BROKEN ? p.value : err('not a reference'));
    }
  }

  // ---------- Routing (SES-RTE-1, SES-RTE-2) ----------

  route(target: RefData, msg: Msg): void {
    // req: SES-RTE-1
    const e = this.endOf(target);
    if (e.type === 'object' || e.type === 'resolver') {
      this.#enqueueDelivery(e, msg);
      return;
    }
    if (e.type === 'promise' && e.pstate === PENDING) {
      if (e.queue === null) e.queue = [];
      e.queue.push(msg);
      return;
    }
    if (e.pstate === BROKEN) {
      if (msg.answer !== null) this.resolvePromise(msg.answer, BROKEN, e.value);
      return;
    }
    if (e.pstate === FULFILLED) {
      if (msg.answer !== null) this.resolvePromise(msg.answer, BROKEN, err('not a reference'));
      return;
    }
    const T = e.session!;
    if (T.state === 'ended') {
      if (msg.answer !== null) this.resolvePromise(msg.answer, BROKEN, err(T.endReason ?? ''));
      return;
    }
    if (!this.isLive(e)) {
      if (msg.answer !== null) this.resolvePromise(msg.answer, BROKEN, err('released reference'));
      return;
    }
    const plan = this.prepare(msg.args, T);
    if (plan === null) {
      if (msg.answer !== null) this.resolvePromise(msg.answer, BROKEN, err('unpassable value'));
      return;
    }
    // req: SES-RTE-2, SES-RTE-3
    if (msg.answer === null) {
      const w = this.writeList(msg.args, T, plan);
      T.emit({ type: 'op:deliver', to: this.targetDesc(e), args: w, answerPos: false, resolveMe: false });
    } else {
      const q = this.createQuestion(T, e, msg.args, plan);
      this.resolvePromise(msg.answer, FULFILLED, q.ref);
    }
  }

  targetDesc(e: RefData): TargetDesc {
    // req: SES-EXP-2
    if (e.type === 'question') return answerDesc(e.answerPos);
    return exportDesc(e.entry!.pos);
  }

  /** SES-SND-2: a question on T for a message to its remote target e. */
  createQuestion(T: SessionImpl, e: RefData, args: ValueList, plan: readonly HandoffDesc[]): RefData {
    const n = T.nextAnswer++;
    const q = this.newRefData('question', T);
    q.answerPos = n;
    q.answerLive = true;
    T.endList.push(q);
    const res = this.newRefData('resolver', null);
    // req: SES-SND-3
    res.resolves = q;
    const w = this.writeList(args, T, plan);
    const rpos = this.exportLocal(T, res);
    const to = this.targetDesc(e);
    T.emit({ type: 'op:deliver', to, args: w, answerPos: n, resolveMe: importObjectDesc(rpos) });
    return q;
  }

  // ---------- Turns (SES-TURN-1, SES-TURN-2) ----------

  // req: SES-TURN-1
  #enqueueDelivery(e: RefData, msg: Msg): void {
    this.enqueueFn(() => {
      this.#runDelivery(e, msg);
    });
  }

  #runDelivery(e: RefData, msg: Msg): void {
    // req: SES-TURN-2
    if (msg.recv !== null && msg.recv.state === 'ended') return;
    if (e.type === 'resolver') {
      this.#resolverTurn(e, msg);
    } else if (e.bootstrapOf !== null) {
      this.#bootstrapTurn(e.bootstrapOf, msg);
    } else {
      this.#callHandler(e.handler!, msg);
    }
  }

  // req: SES-OBJ-1, SES-OBJ-2
  #callHandler(h: Handler, msg: Msg): void {
    let result: Value;
    try {
      result = h(msg.args);
    } catch {
      if (msg.answer !== null) this.resolvePromise(msg.answer, BROKEN, err('handler failed'));
      return;
    }
    if (msg.answer !== null) this.#fulfillChecked(msg.answer, result);
  }

  // req: SES-VAL-4
  #fulfillChecked(answer: RefData, v: Value): void {
    if (!this.#usable(v)) {
      this.resolvePromise(answer, BROKEN, err('unpassable value'));
      return;
    }
    this.resolvePromise(answer, FULFILLED, freezeCopy(v));
  }

  #bootstrapTurn(S: SessionImpl, msg: Msg): void {
    const args = msg.args;
    const answer = msg.answer;
    if (args.length >= 1 && args[0] === FETCH) {
      // req: SES-BOOT-1
      const swiss = args[1];
      if (args.length === 2 && swiss instanceof Uint8Array) {
        const f = S.options.fetch;
        let r: Ref | undefined;
        try {
          r = f === undefined ? undefined : f(swiss);
        } catch {
          if (answer !== null) this.resolvePromise(answer, BROKEN, err('handler failed'));
          return;
        }
        if (answer === null) return;
        if (r === undefined) this.resolvePromise(answer, BROKEN, err('unknown swiss number'));
        else this.#fulfillChecked(answer, r);
      } else if (answer !== null) {
        this.resolvePromise(answer, BROKEN, err('bad fetch arguments'));
      }
      return;
    }
    // req: SES-BOOT-2
    const bm = S.options.bootstrapMethods;
    if (bm !== undefined) this.#callHandler(bm, msg);
    else if (answer !== null) this.resolvePromise(answer, BROKEN, err('unknown bootstrap method'));
  }

  #resolverTurn(e: RefData, msg: Msg): void {
    // req: SES-RSV-1
    const args = msg.args;
    const head = args[0];
    if (args.length === 2 && (head === FULFILL || head === BREAK)) {
      this.resolvePromise(e.resolves!, head === FULFILL ? FULFILLED : BROKEN, args[1]!);
      if (msg.answer !== null) this.resolvePromise(msg.answer, FULFILLED, VOID);
    } else if (msg.answer !== null) {
      this.resolvePromise(msg.answer, BROKEN, err('bad resolver message'));
    }
  }

  // ---------- Settlement callbacks (SES-SET-1) ----------

  applySet(r: RefData, cb: (settlement: Settlement) => void): void {
    const e = this.endOf(r);
    if (isPromiseKind(e) && e.pstate === PENDING) {
      if (e.type === 'import-promise' && !e.listened) {
        const S = e.session!;
        if (S.state === 'established' && e.entry !== null && !e.entry.removed) {
          e.listened = true;
          const res = this.newRefData('resolver', null);
          res.resolves = e;
          const pos = this.exportLocal(S, res);
          S.emit({ type: 'op:listen', to: exportDesc(e.entry.pos), resolver: importObjectDesc(pos), wantsPartial: false });
        }
      }
      if (e.listeners === null) e.listeners = [];
      e.listeners.push({ kind: 'cb', cb });
      return;
    }
    const s = this.settlementOf(e);
    // req: SES-END-4
    this.enqueueFn(() => {
      cb(s);
    });
  }

  // ---------- Notification (SES-NOT-1) ----------

  notify(S: SessionImpl, entry: ImportEntry, r: RefData): void {
    // req: SES-NOT-1
    if (S.state === 'ended') return;
    const e = this.endOf(r);
    if (e.type === 'promise' && e.pstate === PENDING) {
      if (e.listeners === null) e.listeners = [];
      e.listeners.push({ kind: 'peer', session: S, entry });
      return;
    }
    let list: ValueList;
    if (e.pstate === BROKEN) list = Object.freeze([BREAK, e.value]);
    else if (e.pstate === FULFILLED) list = Object.freeze([FULFILL, e.value]);
    else list = Object.freeze([FULFILL, e.ref]);
    const plan = this.prepare(list, S);
    let w: SyrupList;
    if (plan === null) w = this.writeList([BREAK, err('unpassable value')], S, []);
    else w = this.writeList(list, S, plan);
    S.emit({ type: 'op:deliver', to: exportDesc(entry.pos), args: w, answerPos: false, resolveMe: false });
    if (entry.pos !== 0) {
      entry.obligations--;
      // req: SES-GC-2, SES-GC-3
      S.gcCheck(entry);
    }
  }

  // ---------- Writing Values on a session (SES-VAL-3, SES-EXP-1, SES-HOOK-1) ----------

  /** The hook descriptors for the Refs of other sessions in v, in walk order, or null when v is not passable on S. */
  prepare(v: Value, S: SessionImpl): HandoffDesc[] | null {
    // req: SES-EXP-3
    const refs: RefData[] = [];
    let ok = true;
    scan(v, (x) => {
      if (!(x instanceof Ref)) return false;
      const d = refData(x);
      if (d.session === null) return false;
      if (d.session !== S && d.session.state === 'ended') ok = false;
      else if (!this.isLive(d)) ok = false;
      else if (d.session !== S) refs.push(d);
      return !ok;
    });
    if (!ok) return null;
    // req: SES-HOOK-1
    const descs: HandoffDesc[] = [];
    const hook = this.options.exportHook;
    for (const d of refs) {
      const desc = hook === undefined ? undefined : hook(d.ref, d.session!, S);
      if (desc === undefined) return null;
      descs.push(desc);
    }
    return descs;
  }

  // req: SES-EXP-1
  exportLocal(S: SessionImpl, d: RefData): number {
    let ex = S.exportsByRef.get(d);
    if (ex === undefined) {
      ex = { pos: S.nextExport++, ref: d, count: 0 };
      S.exportsByRef.set(d, ex);
      S.exportsByPos.set(ex.pos, ex);
    }
    ex.count++;
    return ex.pos;
  }

  /** Writes a passable list on S; export positions are allocated in walk order (SES-VAL-3). */
  writeList(list: ValueList, S: SessionImpl, plan: readonly HandoffDesc[]): SyrupList {
    // req: SES-VAL-3
    let j = 0;
    const b: Builder<SyrupValue> = {
      leaf: (x) => {
        if (x instanceof Ref) {
          const d = refData(x);
          if (d.session === null) {
            if (d === S.bootObj) return descToSyrup(importObjectDesc(0));
            const pos = this.exportLocal(S, d);
            return descToSyrup({ type: d.type === 'promise' ? 'desc:import-promise' : 'desc:import-object', position: pos });
          }
          if (d.session === S) return descToSyrup(this.targetDesc(d));
          return descToSyrup(plan[j++]!);
        }
        if (isHandoffDesc(x)) return descToSyrup(x);
        if (isScalar(x)) return x;
        throw STOP;
      },
      list: (items) => Object.freeze(items),
      struct: (entries) => Object.freeze({ kind: 'struct', entries: Object.freeze(entries.map((e) => Object.freeze(e))) }),
      record: (label, fields) => Object.freeze({ kind: 'record', label, fields: Object.freeze(fields) }),
    };
    const out: SyrupValue[] = [];
    for (const x of list) out.push(walk(x, b));
    return Object.freeze(out);
  }
}
