// The vat: Refs, routing, resolution, notifications, writing Values, and the Vat API.
import { descToSyrup } from '../messages/index.ts';
import type { SyrupValue, SyrupList } from '../syrup/index.ts';
import { isList } from '../syrup/index.ts';
import { SessionError } from './errors.ts';
import { Node, LinkedQueue, Ref, nodeOf } from './ref.ts';
import type { Msg, Waiter } from './ref.ts';
import { SessionCore } from './session.ts';
import type { ImportEntry } from './session.ts';
import type {
  Handler, HandoffDesc, RefType, SendOptions, Session, SessionOptions, Settlement,
  Value, ValueList, Vat, VatOptions,
} from './types.ts';
import {
  BREAK, FETCH, FULFILL, MAX_VALUE_DEPTH, VOID, broken, buildSyrup, copyList, copyValue,
  depthOf, err, forEachRef, fulfilled, mapValue,
} from './value.ts';
import type { Outcome } from './value.ts';

/** A Value checked passable on a session, with the export hook's descriptors (SES-HOOK-1). */
export interface Prepared {
  readonly value: Value;
  readonly hookDescs: readonly HandoffDesc[];
}

export function toSyrupList(v: SyrupValue): SyrupList {
  return isList(v) ? v : Object.freeze([]);
}

const isPromiseKind = (n: Node): boolean =>
  n.type === 'promise' || n.type === 'question' || n.type === 'import-promise';

export class VatCore {
  readonly options: VatOptions;
  readonly facade: Vat;
  /** Every session opened, in order (SES-API-8). */
  readonly allSessions: SessionCore[] = [];
  #nextId = 0;
  // req: SES-NQ-2 (work of a resolution cascade runs from this stack, not by recursion)
  readonly #tasks: (() => void)[] = [];
  #draining = false;

  constructor(options: VatOptions) {
    this.options = options;
    this.facade = new VatFacade(this);
  }

  newNode(type: RefType, session?: SessionCore): Node {
    return new Node(this, this.#nextId++, type, session);
  }

  // req: SES-TURN-1
  enqueueTurn(fn: () => void): void {
    let ran = false;
    this.options.enqueue(() => {
      if (ran) return;
      ran = true;
      fn();
    });
  }

  /**
   * Runs the steps in order, each with all the work it causes before the next. Called
   * inside a cascade, the steps run next, ahead of the rest of the cascade; every caller
   * inside a cascade calls it as its last action, so this is the order of a direct call.
   */
  runSeq(steps: readonly (() => void)[]): void {
    for (let i = steps.length - 1; i >= 0; i--) this.#tasks.push(steps[i]!);
    if (this.#draining) return;
    this.#draining = true;
    try {
      while (this.#tasks.length > 0) this.#tasks.pop()!();
    } finally {
      this.#draining = false;
      this.#tasks.length = 0;
    }
  }

  /** Processes the items of `q` one at a time, each after the work the previous one caused. */
  #iterate<T>(q: LinkedQueue<T>, fn: (item: T) => void): void {
    const step = (): void => {
      const item = q.shift();
      if (item === undefined) return;
      if (!q.isEmpty()) this.#tasks.push(step);
      fn(item);
    };
    this.#tasks.push(step);
  }

  // ---------- End, liveness ----------

  // req: SES-PRM-4, SES-NQ-1 (path compression: amortised, not linear in the chain)
  end(n: Node): Node {
    let e = n;
    while (e.fwd !== undefined) e = e.fwd;
    let c = n;
    while (c.fwd !== undefined && c.fwd !== e) {
      const next: Node = c.fwd;
      c.fwd = e;
      c = next;
    }
    return e;
  }

  // req: SES-RTE-1 (a remote target)
  isRemoteTarget(e: Node): boolean {
    return e.type === 'import-object' || ((e.type === 'question' || e.type === 'import-promise') && e.status === 'pending');
  }

  // req: SES-EXP-3
  isLive(n: Node): boolean {
    if (n.type === 'import-object' || n.type === 'import-promise') return n.entry !== undefined && !n.entry.removed;
    if (n.type === 'question') return n.answerLive;
    return true;
  }

  // ---------- Resolution ----------

  resolveNow(p: Node, o: Outcome): void {
    this.runSeq([() => { this.doResolve(p, o); }]);
  }

  /** Must run inside a cascade (runSeq). */
  doResolve(p: Node, o: Outcome): void {
    // req: SES-PRM-1
    if (p.status !== 'pending') return;
    let target: Node | undefined;
    if (o.ok) {
      const v = o.value;
      if (v instanceof Ref) {
        const e = this.end(nodeOf(v));
        if (e === p) {
          // req: SES-PRM-3
          p.status = 'broken';
          p.outcome = err('promise cycle');
        } else {
          p.status = 'fulfilled';
          p.fwd = e;
          target = e;
        }
      } else {
        p.status = 'fulfilled';
        p.outcome = v;
      }
    } else {
      p.status = 'broken';
      p.outcome = o.reason;
    }
    const queue = new LinkedQueue<Msg>();
    p.queue?.moveAllTo(queue);
    const waiters = new LinkedQueue<Waiter>();
    p.waiters.moveAllTo(waiters);
    if (target !== undefined && target.type === 'promise' && target.status === 'pending' && target.queue !== undefined) {
      // Routing each message to a pending promise appends it to its queue, and notifying
      // each waiter registers it there (SES-RTE-1, SES-NOT-1, SES-SET-1): done at once
      // so a long chain does not move its queue once per link (SES-NQ-1).
      queue.moveAllTo(target.queue);
      waiters.moveAllTo(target.waiters);
      return;
    }
    // The queue is routed first, then the waiters notified (SES-PRM-1, SES-RTE-3).
    this.#iterate(waiters, (w) => { this.#notifyWaiter(w, p); });
    this.#iterate(queue, (m) => { this.route(m, p); });
  }

  #notifyWaiter(w: Waiter, p: Node): void {
    if (w.kind === 'listener') this.notify(w.session, w.entry, p, false);
    // req: SES-SET-1 (applied again when e is resolved), SES-END-4
    else this.setApply(p, w.cb);
  }

  answerWith(msg: Msg, o: Outcome): void {
    if (msg.answer !== undefined) this.resolveNow(msg.answer, o);
  }

  // ---------- Routing ----------

  // req: SES-RTE-1
  route(msg: Msg, ref: Node): void {
    const e = this.end(ref);
    if (e.type === 'object' || e.type === 'resolver') {
      this.enqueueTurn(() => { this.#deliveryTurn(e, msg); });
      return;
    }
    if (e.type === 'promise' && e.status === 'pending') {
      e.queue?.push(msg);
      return;
    }
    if (e.status === 'broken') {
      // req: SES-PRM-2
      this.answerWith(msg, broken(e.outcome!));
      return;
    }
    if (e.status === 'fulfilled') {
      this.answerWith(msg, broken(err('not a reference')));
      return;
    }
    const t = e.session!;
    if (t.state === 'ended') {
      this.answerWith(msg, broken(err(t.endReason ?? '')));
      return;
    }
    if (!this.isLive(e)) {
      this.answerWith(msg, broken(err('released reference')));
      return;
    }
    const prep = this.prepare(msg.args, t);
    if (prep === undefined) {
      this.answerWith(msg, broken(err('unpassable value')));
      return;
    }
    if (msg.answer === undefined) {
      // req: SES-RTE-2, SES-RTE-3, SES-FL-2
      t.emit({ type: 'op:deliver', to: t.targetDesc(e), args: toSyrupList(this.commit(prep, t)), answerPos: false, resolveMe: false });
      return;
    }
    // req: SES-RTE-2
    const q = this.createQuestion(t, e, prep);
    this.resolveNow(msg.answer, fulfilled(q.ref));
  }

  // req: SES-SND-2
  createQuestion(t: SessionCore, e: Node, prep: Prepared): Node {
    const n = t.nextAnswer++;
    const q = this.newNode('question', t);
    q.answerPos = n;
    q.answerLive = true;
    t.endables.push(q);
    // req: SES-SND-3
    const resolver = this.newNode('resolver');
    resolver.promiseOf = q;
    const args = toSyrupList(this.commit(prep, t));
    const pos = t.exportPosition(resolver);
    t.emit({ type: 'op:deliver', to: t.targetDesc(e), args, answerPos: n, resolveMe: importObjectDesc(pos) });
    return q;
  }

  // ---------- Writing Values on a session ----------

  // req: SES-EXP-3, SES-HOOK-1
  prepare(value: Value, s: SessionCore): Prepared | undefined {
    let others = 0;
    const basic = forEachRef(value, (r) => {
      const n = nodeOf(r);
      const ns = n.session;
      if (ns === undefined) return true;
      if (ns === s) return this.isLive(n);
      if (ns.state === 'ended' || !this.isLive(n)) return false;
      others++;
      return true;
    });
    if (!basic) return undefined;
    const hookDescs: HandoffDesc[] = [];
    if (others > 0) {
      const hook = this.options.exportHook;
      if (hook === undefined) return undefined;
      const all = forEachRef(value, (r) => {
        const ns = nodeOf(r).session;
        if (ns === undefined || ns === s) return true;
        // req: SES-HOOK-3 (called before anything is allocated or emitted for this Value,
        // so what the hook sends on another session precedes the operation carrying it)
        const d = hook(r, ns.facade, s.facade);
        if (d === undefined) return false;
        hookDescs.push(d);
        return true;
      });
      if (!all) return undefined;
    }
    return { value, hookDescs };
  }

  // req: SES-VAL-3, SES-EXP-1, SES-EXP-2
  commit(p: Prepared, s: SessionCore): SyrupValue {
    let h = 0;
    return mapValue<SyrupValue>(p.value, (c) => {
      switch (c.k) {
        case 'ref': {
          const n = nodeOf(c.v);
          if (n.session === undefined) return descToSyrup(s.localDesc(n));
          if (n.session === s) return descToSyrup(s.targetDesc(n));
          return descToSyrup(p.hookDescs[h++]!);
        }
        case 'desc':
          return descToSyrup(c.v);
        case 'prim':
          return c.v;
        default:
          return false;
      }
    }, buildSyrup);
  }

  // ---------- Notifications and flushes ----------

  // req: SES-NOT-1
  notify(s: SessionCore, entry: ImportEntry, about: Node, response: boolean): void {
    if (s.state === 'ended') return;
    const e = this.end(about);
    let list: ValueList;
    if (e.type === 'promise' && e.status === 'pending') {
      if (!response) {
        e.waiters.push({ kind: 'listener', session: s, entry });
        return;
      }
      // req: SES-FL-5 (a pending promise of this vat is passed, not waited on)
      list = [FULFILL, e.ref];
    } else if (!response && s.flush && entry.pos >= 1 && this.isRemoteTarget(e)) {
      // req: SES-FL-1
      this.#sendFlush(s, entry, e);
      s.removeObligation(entry);
      return;
    } else if (e.status === 'broken') {
      list = [BREAK, e.outcome!];
    } else if (e.status === 'fulfilled') {
      list = [FULFILL, e.outcome!];
    } else {
      list = [FULFILL, e.ref];
    }
    let prep = this.prepare(list, s);
    if (prep === undefined) prep = { value: [BREAK, err('unpassable value')], hookDescs: [] };
    s.emit({ type: 'op:deliver', to: exportDesc(entry.pos), args: toSyrupList(this.commit(prep, s)), answerPos: false, resolveMe: false });
    // req: SES-GC-2, SES-GC-3
    s.removeObligation(entry);
  }

  // req: SES-FL-1
  #sendFlush(s: SessionCore, entry: ImportEntry, target: Node): void {
    const c = this.newNode('resolver');
    c.flush = { session: s, target, outstanding: true };
    const pos = s.exportPosition(c);
    s.emit({ type: 'op:flush', to: exportDesc(entry.pos), confirm: importObjectDesc(pos) });
  }

  // ---------- Settlement ----------

  // req: SES-SET-1
  setApply(r: Node, cb: (s: Settlement) => void): void {
    const e = this.end(r);
    if (isPromiseKind(e) && e.status === 'pending') {
      const t = e.session;
      if (e.type === 'import-promise' && !e.listened && t !== undefined && this.isLive(e) && t.state === 'established') {
        e.listened = true;
        const res = this.newNode('resolver');
        res.promiseOf = e;
        const pos = t.exportPosition(res);
        t.emit({ type: 'op:listen', to: t.targetDesc(e), resolver: importObjectDesc(pos), wantsPartial: false });
      }
      e.waiters.push({ kind: 'callback', cb });
      return;
    }
    const snapshot = this.settlementOf(r);
    this.enqueueTurn(() => { cb(snapshot); });
  }

  // req: SES-SET-2
  settlementOf(r: Node): Settlement {
    const e = this.end(r);
    if (e.status === 'broken') return Object.freeze({ state: 'broken' as const, reason: e.outcome! });
    if (e.status === 'fulfilled') return Object.freeze({ state: 'fulfilled' as const, value: e.outcome! });
    if (e.type === 'object' || e.type === 'resolver' || e.type === 'import-object') {
      return Object.freeze({ state: 'fulfilled' as const, value: e.ref });
    }
    return Object.freeze({ state: 'pending' as const });
  }

  // ---------- Delivery turns ----------

  #deliveryTurn(e: Node, msg: Msg): void {
    // req: SES-TURN-2
    if (msg.receivedOn !== undefined && msg.receivedOn.state === 'ended') return;
    if (e.type === 'object') {
      if (e.bootstrapOf !== undefined) this.#bootstrapDelivery(e.bootstrapOf, msg);
      else if (e.handler !== undefined) this.#callHandler(e.handler, msg);
      return;
    }
    const flush = e.flush;
    if (flush !== undefined) {
      const entry = msg.flushResponse;
      if (entry === undefined) {
        // req: SES-FL-5 (any other message to a confirmation resolver)
        this.answerWith(msg, broken(err('bad resolver message')));
        return;
      }
      // req: SES-FL-5
      this.runSeq([
        () => { this.notify(flush.session, entry, flush.target, true); },
        () => { this.answerWith(msg, fulfilled(VOID)); },
      ]);
      return;
    }
    // req: SES-RSV-1
    const a = msg.args;
    const p = e.promiseOf;
    const kind = a[0];
    if (p !== undefined && a.length === 2 && (kind === FULFILL || kind === BREAK)) {
      const x = a[1]!;
      this.runSeq([
        () => { this.doResolve(p, kind === FULFILL ? fulfilled(x) : broken(x)); },
        () => { this.answerWith(msg, fulfilled(VOID)); },
      ]);
      return;
    }
    this.answerWith(msg, broken(err('bad resolver message')));
  }

  // req: SES-OBJ-1, SES-OBJ-2
  #callHandler(h: Handler, msg: Msg): void {
    let result: Value;
    try {
      result = h(msg.args);
    } catch {
      this.answerWith(msg, broken(err('handler failed')));
      return;
    }
    if (msg.answer === undefined) return;
    this.answerWith(msg, this.#acceptResult(result));
  }

  // req: SES-VAL-4
  #acceptResult(v: Value): Outcome {
    const own = forEachRef(v, (r) => nodeOf(r).vat === this);
    if (!own || depthOf(v) > MAX_VALUE_DEPTH) return broken(err('unpassable value'));
    return fulfilled(copyValue(v));
  }

  // req: SES-BOOT-1, SES-BOOT-2
  #bootstrapDelivery(s: SessionCore, msg: Msg): void {
    const a = msg.args;
    if (a.length >= 1 && a[0] === FETCH) {
      const swiss = a[1];
      if (a.length !== 2 || !(swiss instanceof Uint8Array)) {
        this.answerWith(msg, broken(err('bad fetch arguments')));
        return;
      }
      let found: Ref | undefined;
      try {
        const f = s.options.fetch;
        found = f === undefined ? undefined : f(swiss);
      } catch {
        this.answerWith(msg, broken(err('handler failed')));
        return;
      }
      if (msg.answer === undefined) return;
      if (found === undefined) this.answerWith(msg, broken(err('unknown swiss number')));
      else this.answerWith(msg, this.#acceptResult(found));
      return;
    }
    const methods = s.options.bootstrapMethods;
    if (methods === undefined) {
      this.answerWith(msg, broken(err('unknown bootstrap method')));
      return;
    }
    this.#callHandler(methods, msg);
  }

  // ---------- The Vat API ----------

  // req: SES-API-4, SES-API-7
  checkRef(ref: Ref): Node {
    const n = nodeOf(ref);
    if (n.vat !== this) throw new SessionError('FOREIGN_REF', 'reference of another vat');
    if (n.appReleased) throw new SessionError('RELEASED', 'reference released');
    return n;
  }

  // req: SES-API-7
  checkValue(v: Value): void {
    forEachRef(v, (r) => {
      const n = nodeOf(r);
      if (n.vat !== this) throw new SessionError('FOREIGN_REF', 'reference of another vat');
      if (n.appReleased) throw new SessionError('RELEASED', 'reference released');
      return true;
    });
    if (depthOf(v) > MAX_VALUE_DEPTH) throw new SessionError('TOO_DEEP', 'value too deep');
  }

  openSession(options: SessionOptions): Session {
    // req: SES-API-1
    const s = new SessionCore(this, options);
    this.allSessions.push(s);
    s.start();
    return s.facade;
  }

  // req: SES-API-8
  liveSessions(): readonly Session[] {
    const out: Session[] = [];
    for (const s of this.allSessions) if (s.state !== 'ended') out.push(s.facade);
    return Object.freeze(out);
  }

  // req: SES-API-6
  makeObject(handler: Handler): Ref {
    const n = this.newNode('object');
    n.handler = handler;
    return n.ref;
  }

  // req: SES-API-6
  makePromise(): { readonly promise: Ref; readonly resolver: Ref } {
    const p = this.newNode('promise');
    const r = this.newNode('resolver');
    r.promiseOf = p;
    return Object.freeze({ promise: p.ref, resolver: r.ref });
  }

  // req: SES-RSV-1, SES-API-7
  resolveApi(resolver: Ref, v: Value, ok: boolean): void {
    const r = this.checkRef(resolver);
    if (r.type !== 'resolver') throw new SessionError('NOT_RESOLVER', 'not a resolver');
    this.checkValue(v);
    const copy = copyValue(v);
    // A confirmation resolver has no promise: nothing (SES-FL-5).
    if (r.promiseOf === undefined) return;
    this.resolveNow(r.promiseOf, ok ? fulfilled(copy) : broken(copy));
  }

  // req: SES-SND-1, SES-SND-2
  send(target: Ref, args: ValueList, options: SendOptions | undefined): Ref | undefined {
    const t = this.checkRef(target);
    this.checkValue(args);
    const list = copyList(args);
    if (options?.answer !== true) {
      this.route({ args: list, answer: undefined, receivedOn: undefined, flushResponse: undefined }, t);
      return undefined;
    }
    const e = this.end(t);
    const ts = e.session;
    if (this.isRemoteTarget(e) && ts !== undefined && ts.state !== 'ended' && this.isLive(e)) {
      const prep = this.prepare(list, ts);
      if (prep === undefined) {
        const p = this.newNode('promise');
        p.status = 'broken';
        p.outcome = err('unpassable value');
        return p.ref;
      }
      return this.createQuestion(ts, e, prep).ref;
    }
    const p = this.newNode('promise');
    this.route({ args: list, answer: p, receivedOn: undefined, flushResponse: undefined }, t);
    return p.ref;
  }

  whenSettled(ref: Ref, cb: (s: Settlement) => void): void {
    const n = this.checkRef(ref);
    this.setApply(n, cb);
  }

  settlement(ref: Ref): Settlement {
    return this.settlementOf(this.checkRef(ref));
  }

  // req: SES-REL-1, SES-REL-2
  release(ref: Ref): void {
    const n = nodeOf(ref);
    if (n.vat !== this) throw new SessionError('FOREIGN_REF', 'reference of another vat');
    if (n.appReleased) return;
    const s = n.session;
    if (s === undefined) return;
    if (n.type === 'question') {
      n.appReleased = true;
      if (n.answerLive && s.state === 'established') {
        n.answerLive = false;
        s.emit({ type: 'op:gc-answers', answerPositions: [n.answerPos] });
      }
      return;
    }
    const entry = n.entry;
    // req: SES-GC-4
    if (entry === undefined || entry.pos === 0) return;
    n.appReleased = true;
    if (!entry.removed) {
      entry.held = false;
      s.gcCheck(entry);
    }
  }
}

export const exportDesc = (position: number): { readonly type: 'desc:export'; readonly position: number } =>
  Object.freeze({ type: 'desc:export' as const, position });
export const importObjectDesc = (position: number): { readonly type: 'desc:import-object'; readonly position: number } =>
  Object.freeze({ type: 'desc:import-object' as const, position });

class VatFacade implements Vat {
  readonly #c: VatCore;
  constructor(core: VatCore) {
    this.#c = core;
  }
  get sessions(): readonly Session[] {
    return this.#c.liveSessions();
  }
  openSession(options: SessionOptions): Session {
    return this.#c.openSession(options);
  }
  makeObject(handler: Handler): Ref {
    return this.#c.makeObject(handler);
  }
  makePromise(): { readonly promise: Ref; readonly resolver: Ref } {
    return this.#c.makePromise();
  }
  resolve(resolver: Ref, value: Value): void {
    this.#c.resolveApi(resolver, value, true);
  }
  breakPromise(resolver: Ref, reason: Value): void {
    this.#c.resolveApi(resolver, reason, false);
  }
  send(target: Ref, args: ValueList, options?: SendOptions): Ref | undefined {
    return this.#c.send(target, args, options);
  }
  whenSettled(ref: Ref, callback: (settlement: Settlement) => void): void {
    this.#c.whenSettled(ref, callback);
  }
  settlement(ref: Ref): Settlement {
    return this.#c.settlement(ref);
  }
  release(ref: Ref): void {
    this.#c.release(ref);
  }
}
