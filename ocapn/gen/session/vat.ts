// The vat: local objects and promises, routing, turns, notifications,
// writing Values on a session, and promise shortening.

import type { DescAnswer, DescExport, DescImportObject, DescImportPromise } from '../messages/index.ts';
import { buildStartSession, descToSyrup } from '../messages/index.ts';
import type { SyrupValue } from '../syrup/index.ts';
import type { ExportHook, ImportHook, Session, SendOptions, SessionOptions, Turn, Vat, VatOptions } from './api.ts';
import { SessionError } from './errors.ts';
import type { SessionErrorCode } from './errors.ts';
import { LinkedQ } from './lists.ts';
import {
  Ref, RefSt, st, end, isPromiseKind, isRemoteTarget, isLive, isLocal, MAX_VALUE_DEPTH, PENDING, FULFILLED, BROKEN,
} from './model.ts';
import type { Handler, HandoffDesc, ImportEntry, Msg, Settlement, Value, ValueList, Waiter } from './model.ts';
import { SessionImpl } from './session.ts';
import {
  transform, valueKids, buildValue, buildSyrupFromValue, asHandoff, isValueList, err, VOID, SYM_FULFILL, SYM_BREAK,
  SYM_FETCH, thrownText, frozenLeaf,
} from './values.ts';

const EMPTY: ValueList = Object.freeze([]);

const exportDesc = (position: number): DescExport => ({ type: 'desc:export', position });
const answerDesc = (position: number): DescAnswer => ({ type: 'desc:answer', position });
const importObjectDesc = (position: number): DescImportObject => ({ type: 'desc:import-object', position });
const importPromiseDesc = (position: number): DescImportPromise => ({ type: 'desc:import-promise', position });

function asSyrupList(x: SyrupValue): readonly SyrupValue[] {
  return Array.isArray(x) ? x : [x];
}

/** A Value known to be passable on a session, with the descriptors the export hook gave (SES-HOOK-1). */
interface Plan {
  readonly value: Value;
  readonly descs: readonly HandoffDesc[];
}

/** One promise being resolved (SES-PRM-1): its queue, then its waiters. */
interface Frame {
  readonly p: RefSt;
  phase: number;
  msgs: LinkedQ<Msg> | undefined;
  ws: LinkedQ<Waiter> | undefined;
}

function nullLeaf(): null {
  return null;
}

export class VatImpl implements Vat {
  readonly enqueueFn: (turn: Turn) => void;
  readonly exportHook: ExportHook | undefined;
  readonly importHook: ImportHook | undefined;
  readonly depthLimit: number;
  /** Sessions not ended, in the order opened (SES-API-8). */
  readonly open = new Set<SessionImpl>();
  /** peerKey of an established session's peer -> number of such sessions (SES-HS-6). */
  readonly established = new Map<string, number>();
  /** peerKey of expectedPeer -> handshaking dialled sessions, in the order opened (SES-HS-6). */
  readonly dialling = new Map<string, Set<SessionImpl>>();
  private readonly frames: Frame[] = [];
  private driving = false;

  // req: SES-API-1, SES-VAL-1
  constructor(options: VatOptions) {
    this.enqueueFn = options.enqueue;
    this.exportHook = options.exportHook;
    this.importHook = options.importHook;
    this.depthLimit = options.maxValueDepth ?? MAX_VALUE_DEPTH;
  }

  // ---------- Sessions ----------

  // req: SES-API-8
  get sessions(): readonly Session[] {
    return Object.freeze([...this.open]);
  }

  // req: SES-API-1, SES-HS-1
  openSession(options: SessionOptions): Session {
    const s = new SessionImpl(this, options);
    this.open.add(s);
    if (s.dialKey !== undefined) {
      let set = this.dialling.get(s.dialKey);
      if (set === undefined) {
        set = new Set();
        this.dialling.set(s.dialKey, set);
      }
      set.add(s);
    }
    if (options.accepted !== true) s.emit(buildStartSession(options.keyPair.privateKey, options.location));
    return s;
  }

  undial(s: SessionImpl, key: string): void {
    const set = this.dialling.get(key);
    if (set === undefined) return;
    set.delete(s);
    if (set.size === 0) this.dialling.delete(key);
  }

  // ---------- Local objects and promises ----------

  // req: SES-API-6
  makeObject(handler: Handler): Ref {
    const s = new RefSt(this, 'object');
    s.handler = handler;
    return s.ref;
  }

  newPromise(): RefSt {
    return new RefSt(this, 'promise');
  }

  // req: SES-API-6, SES-RSV-1
  makePromise(): { readonly promise: Ref; readonly resolver: Ref } {
    const p = this.newPromise();
    const r = new RefSt(this, 'resolver');
    r.resolves = p;
    return Object.freeze({ promise: p.ref, resolver: r.ref });
  }

  // req: SES-RSV-1, SES-API-7
  resolve(resolver: Ref, value: Value): void {
    this.settleResolver(resolver, true, value);
  }

  // req: SES-RSV-1, SES-API-7
  breakPromise(resolver: Ref, reason: Value): void {
    this.settleResolver(resolver, false, reason);
  }

  // req: SES-FL-5
  private settleResolver(resolver: Ref, fulfilled: boolean, v: Value): void {
    const r = this.checkRef(resolver);
    if (r.type !== 'resolver') throw new SessionError('NOT_RESOLVER', 'not a resolver');
    const copy = this.checkValue(v);
    if (r.resolves === undefined) return; // a confirmation resolver
    this.resolveP(r.resolves, fulfilled, copy);
  }

  // ---------- Argument checks (SES-API-4, SES-API-7) ----------

  // req: SES-API-4, SES-API-7, SES-REL-1
  private checkRef(ref: Ref): RefSt {
    const s = st(ref);
    if (s.vat !== this) throw new SessionError('FOREIGN_REF', 'a Ref of another vat');
    if (s.released && (s.type === 'import-object' || s.type === 'import-promise' || s.type === 'question')) {
      throw new SessionError('RELEASED', 'a released Ref');
    }
    return s;
  }

  /** Walks a Value argument (SES-API-7) and returns a deeply frozen copy. */
  // req: SES-API-7, SES-VAL-1, SES-NQ-2
  private checkValue(value: Value): Value {
    let code: SessionErrorCode | undefined;
    const { out, depth } = transform<Value, Value>(value, valueKids, (x) => {
      if (code === undefined && x instanceof Ref) {
        const s = st(x);
        if (s.vat !== this) code = 'FOREIGN_REF';
        else if (s.released && (s.type === 'import-object' || s.type === 'import-promise' || s.type === 'question')) {
          code = 'RELEASED';
        }
      }
      return frozenLeaf(x);
    }, buildValue);
    if (code !== undefined) throw new SessionError(code, code === 'FOREIGN_REF' ? 'a Ref of another vat' : 'a released Ref');
    if (depth > this.depthLimit) throw new SessionError('TOO_DEEP', 'the value is too deep');
    return out;
  }

  /** A Value a Handler or `fetch` returned: a frozen copy, or undefined when unpassable (SES-VAL-4). */
  // req: SES-VAL-4
  private checkReturn(value: Value): Value | undefined {
    let foreign = false;
    const { out, depth } = transform<Value, Value>(value, valueKids, (x) => {
      if (x instanceof Ref && st(x).vat !== this) foreign = true;
      return frozenLeaf(x);
    }, buildValue);
    if (foreign || depth > this.depthLimit) return undefined;
    return out;
  }

  // ---------- Sending (SES-SND-1, SES-SND-2) ----------

  // req: SES-SND-1, SES-SND-2, SES-API-7
  send(target: Ref, args: ValueList, options?: SendOptions): Ref | undefined {
    const t = this.checkRef(target);
    const copy = this.checkValue(args);
    const list = isValueList(copy) ? copy : EMPTY;
    if (options?.answer !== true) {
      this.route(t, { args: list, answer: undefined, from: undefined, flushResp: undefined });
      return undefined;
    }
    const e = end(t);
    const T = e.session;
    if (isRemoteTarget(e) && isLive(e) && T !== undefined && T.st !== 'ended') {
      const plan = this.prepareWrite(T, list);
      if (plan === undefined) {
        const p = this.newPromise();
        this.resolveP(p, false, err('unpassable value'));
        return p.ref;
      }
      return this.createQuestion(T, e, plan).ref;
    }
    const p = this.newPromise();
    this.route(t, { args: list, answer: p, from: undefined, flushResp: undefined });
    return p.ref;
  }

  /** Creates a question on T and emits its `op:deliver` (SES-SND-2, SES-RTE-2). */
  // req: SES-SND-2, SES-SND-3, SES-RTE-2
  private createQuestion(T: SessionImpl, e: RefSt, plan: Plan): RefSt {
    const n = T.nextAnswer++;
    const q = new RefSt(this, 'question');
    q.session = T;
    q.pos = n;
    q.answerLive = true;
    T.breakable.push(q);
    const r = new RefSt(this, 'resolver');
    r.resolves = q;
    const to = this.targetDescOf(e);
    const args = asSyrupList(this.commitWrite(T, plan));
    const ec = this.exportLocal(T, r);
    T.emit({ type: 'op:deliver', to, args, answerPos: n, resolveMe: importObjectDesc(ec) });
    return q;
  }

  /** The typed descriptor of a remote target written on its own session (SES-EXP-2). */
  // req: SES-EXP-2
  private targetDescOf(e: RefSt): DescExport | DescAnswer {
    if (e.type === 'question') return answerDesc(e.pos);
    return exportDesc(e.entry === undefined ? -1 : e.entry.pos);
  }

  // ---------- Routing (SES-RTE-1) ----------

  // req: SES-RTE-1, SES-PRM-2, SES-RTE-3, SES-FL-2
  route(target: RefSt, m: Msg): void {
    const e = end(target);
    if (e.type === 'object' || e.type === 'resolver') {
      this.enqueueFn(() => { this.deliveryTurn(e, m); });
      return;
    }
    if (e.type === 'import-object' || e.state === PENDING) {
      if (e.type === 'promise') {
        e.queue?.push(m);
        return;
      }
      this.sendRemote(e, m);
      return;
    }
    if (e.state === BROKEN) this.breakAnswer(m, e.value);
    else this.breakAnswer(m, err('not a reference'));
  }

  // req: SES-RTE-1, SES-RTE-2, SES-RTE-3
  private sendRemote(e: RefSt, m: Msg): void {
    const T = e.session;
    if (T === undefined) return;
    if (T.st === 'ended') { this.breakAnswer(m, err(T.reason ?? '')); return; }
    if (!isLive(e)) { this.breakAnswer(m, err('released reference')); return; }
    const plan = this.prepareWrite(T, m.args);
    if (plan === undefined) { this.breakAnswer(m, err('unpassable value')); return; }
    if (m.answer !== undefined) {
      const q = this.createQuestion(T, e, plan);
      this.resolveP(m.answer, true, q.ref);
      return;
    }
    T.emit({
      type: 'op:deliver', to: this.targetDescOf(e), args: asSyrupList(this.commitWrite(T, plan)),
      answerPos: false, resolveMe: false,
    });
  }

  private breakAnswer(m: Msg, reason: Value): void {
    if (m.answer !== undefined) this.resolveP(m.answer, false, reason);
  }

  enqueueTurn(turn: Turn): void {
    this.enqueueFn(turn);
  }

  // ---------- Delivery turns ----------

  // req: SES-TURN-1, SES-TURN-2
  private deliveryTurn(e: RefSt, m: Msg): void {
    if (m.from !== undefined && m.from.st === 'ended') return;
    if (e.type === 'resolver') { this.resolverDelivery(e, m); return; }
    if (e.bootOf !== undefined) { this.bootstrapDelivery(e.bootOf, m); return; }
    if (e.handler !== undefined) this.callHandler(e.handler, m);
  }

  // req: SES-OBJ-1, SES-OBJ-2, SES-VAL-4
  private callHandler(h: Handler, m: Msg): void {
    let result: Value;
    try {
      result = h(m.args);
    } catch (x) {
      this.breakAnswer(m, err(thrownText(x)));
      return;
    }
    if (m.answer === undefined) return;
    const c = this.checkReturn(result);
    if (c === undefined) this.breakAnswer(m, err('unpassable value'));
    else this.resolveP(m.answer, true, c);
  }

  // req: SES-BOOT-1, SES-BOOT-2
  private bootstrapDelivery(S: SessionImpl, m: Msg): void {
    const a = m.args;
    if (a.length >= 1 && a[0] === SYM_FETCH) {
      const swiss = a[1];
      if (a.length !== 2 || !(swiss instanceof Uint8Array)) { this.breakAnswer(m, err('bad fetch arguments')); return; }
      let r: Ref | undefined;
      try {
        r = S.opts.fetch === undefined ? undefined : S.opts.fetch(swiss);
      } catch (x) {
        this.breakAnswer(m, err(thrownText(x)));
        return;
      }
      if (r === undefined) { this.breakAnswer(m, err('unknown swiss number')); return; }
      if (m.answer === undefined) return;
      if (st(r).vat !== this) { this.breakAnswer(m, err('unpassable value')); return; }
      this.resolveP(m.answer, true, r);
      return;
    }
    const methods = S.opts.bootstrapMethods;
    if (methods === undefined) { this.breakAnswer(m, err('unknown bootstrap method')); return; }
    this.callHandler(methods, m);
  }

  // req: SES-RSV-1, SES-FL-5
  private resolverDelivery(r: RefSt, m: Msg): void {
    const conf = r.conf;
    if (conf !== undefined && m.flushResp !== undefined) {
      this.notify(conf.session, m.flushResp, conf.target, true);
      if (m.answer !== undefined) this.resolveP(m.answer, true, VOID);
      return;
    }
    const a = m.args;
    const target = r.resolves;
    const first = a[0];
    if (target !== undefined && a.length === 2 && (first === SYM_FULFILL || first === SYM_BREAK)) {
      this.resolveP(target, first === SYM_FULFILL, a[1]!);
      if (m.answer !== undefined) this.resolveP(m.answer, true, VOID);
      return;
    }
    this.breakAnswer(m, err('bad resolver message'));
  }

  // ---------- Resolution (SES-PRM-1) ----------

  /**
   * Resolves a pending promise-kind Ref. The work (routing its queue, then
   * notifying its waiters) runs on an explicit stack of frames, depth first,
   * so that a chain of resolutions does not recurse (SES-NQ-2).
   */
  // req: SES-PRM-1, SES-PRM-3, SES-NQ-2
  resolveP(p: RefSt, fulfilled: boolean, value: Value): void {
    if (p.state !== PENDING) return;
    let ok = fulfilled;
    let v = value;
    if (ok && v instanceof Ref && end(st(v)) === p) {
      ok = false;
      v = err('promise cycle');
    }
    p.state = ok ? FULFILLED : BROKEN;
    p.value = v;
    if (ok && v instanceof Ref) p.link = st(v);
    this.frames.push({ p, phase: 0, msgs: undefined, ws: undefined });
    if (this.driving) return;
    this.driving = true;
    try {
      while (this.frames.length > 0) this.step();
    } finally {
      this.driving = false;
      this.frames.length = 0;
    }
  }

  // req: SES-PRM-1, SES-PRM-2, SES-RTE-3, SES-NQ-1
  private step(): void {
    const f = this.frames[this.frames.length - 1]!;
    const p = f.p;
    switch (f.phase) {
      case 0: {
        f.phase = 2;
        const q = p.queue;
        if (q === undefined || q.empty) return;
        if (p.state === FULFILLED && p.link !== undefined) {
          const e = end(p);
          if (e.type === 'promise' && e.state === PENDING && e.queue !== undefined) {
            // Each message would be appended to e's queue in order: move them at once.
            e.queue.appendAll(q);
            return;
          }
        }
        f.msgs = q.takeAll();
        f.phase = 1;
        return;
      }
      case 1: {
        const m = f.msgs?.shift();
        if (m === undefined) { f.phase = 2; return; }
        if (p.state === BROKEN) this.breakAnswer(m, p.value);
        else if (p.link !== undefined) this.route(p, m);
        else this.breakAnswer(m, err('not a reference'));
        return;
      }
      case 2: {
        const ws = p.waiters;
        if (ws === undefined || ws.empty) { this.frames.pop(); return; }
        const e = end(p);
        if (e.type === 'promise' && e.state === PENDING && e.waiters !== undefined) {
          // Each waiter would be registered on e in order: move them at once.
          e.waiters.appendAll(ws);
          this.frames.pop();
          return;
        }
        f.ws = ws.takeAll();
        f.phase = 3;
        return;
      }
      default: {
        const w = f.ws?.shift();
        if (w === undefined) { this.frames.pop(); return; }
        if (w.kind === 'peer') this.notify(w.session, w.entry, p, false);
        else this.applyWhenSettled(p, w.cb);
      }
    }
  }

  // ---------- Notification (SES-NOT-1) ----------

  /**
   * Notifies listener `entry` of session S about r (SES-NOT-1). With
   * `response`, as the flush response does (SES-FL-5): a pending promise is
   * passed as itself and nothing is flushed.
   */
  // req: SES-NOT-1, SES-GC-2, SES-GC-3, SES-FL-5
  notify(S: SessionImpl, entry: ImportEntry, r: RefSt, response: boolean): void {
    if (S.st === 'ended') return;
    const e = end(r);
    if (!response && e.type === 'promise' && e.state === PENDING && e.waiters !== undefined) {
      e.waiters.push({ kind: 'peer', session: S, entry });
      return;
    }
    // req: SES-FL-1
    if (!response && S.opts.flush === true && entry.pos >= 1 && isRemoteTarget(e)) {
      this.sendFlush(S, entry, e);
      this.dropObligation(entry);
      return;
    }
    let list: Value;
    if (isPromiseKind(e) && e.state === BROKEN) list = [SYM_BREAK, e.value];
    else if (isPromiseKind(e) && e.state === FULFILLED) list = [SYM_FULFILL, e.value];
    else list = [SYM_FULFILL, e.ref];
    const plan = this.prepareWrite(S, list) ?? { value: [SYM_BREAK, err('unpassable value')], descs: [] };
    S.emit({
      type: 'op:deliver', to: exportDesc(entry.pos), args: asSyrupList(this.commitWrite(S, plan)),
      answerPos: false, resolveMe: false,
    });
    this.dropObligation(entry);
  }

  // req: SES-FL-1
  private sendFlush(S: SessionImpl, entry: ImportEntry, e: RefSt): void {
    const c = new RefSt(this, 'resolver');
    c.conf = { session: S, target: e, outstanding: true };
    const ec = this.exportLocal(S, c);
    S.emit({ type: 'op:flush', to: exportDesc(entry.pos), confirm: importObjectDesc(ec) });
  }

  /** The flush turn (SES-FL-3, SES-FL-4, SES-FL-6). */
  // req: SES-FL-3, SES-FL-4, SES-FL-6, SES-TURN-2
  flushTurn(S: SessionImpl, r: RefSt, entry: ImportEntry): void {
    if (S.st === 'ended') return;
    const f = this.newPromise();
    S.breakable.push(f);
    const r2 = new RefSt(this, 'resolver');
    r2.resolves = f;
    if (r.resolves !== undefined) this.resolveP(r.resolves, true, f.ref);
    this.notify(S, entry, r2, false);
  }

  // ---------- Import entries and GC (SES-GC-1 to SES-GC-3) ----------

  private dropObligation(entry: ImportEntry): void {
    entry.obligations--;
    this.gcCheck(entry);
  }

  // req: SES-GC-1, SES-GC-2
  private gcCheck(entry: ImportEntry): void {
    const S = entry.ref.session;
    if (S === undefined || S.st !== 'established') return;
    if (entry.removed || entry.held || entry.obligations > 0) return;
    entry.removed = true;
    if (S.imports.get(entry.pos) === entry) S.imports.delete(entry.pos);
    entry.ref.entry = undefined;
    S.emit({ type: 'op:gc-exports', exportPositions: [entry.pos], wireDeltas: [entry.wire] });
  }

  // req: SES-REL-1, SES-REL-2, SES-API-4
  release(ref: Ref): void {
    const s = st(ref);
    if (s.vat !== this) throw new SessionError('FOREIGN_REF', 'a Ref of another vat');
    if (s.type === 'import-object' || s.type === 'import-promise') {
      if (s.released) return;
      s.released = true;
      const entry = s.entry;
      if (entry !== undefined) {
        entry.held = false;
        this.gcCheck(entry);
      }
      return;
    }
    if (s.type === 'question') {
      if (s.released) return;
      s.released = true;
      const T = s.session;
      if (s.answerLive && T !== undefined && T.st === 'established') {
        s.answerLive = false;
        T.emit({ type: 'op:gc-answers', answerPositions: [s.pos] });
      }
    }
  }

  // ---------- Writing a Value on a session (SES-VAL-3, SES-EXP-1 to SES-EXP-3, SES-HOOK-1) ----------

  /** Checks that a Value is passable on S, calling the export hook; undefined when it is not. */
  // req: SES-EXP-3, SES-HOOK-1, SES-HOOK-3
  private prepareWrite(S: SessionImpl, value: Value): Plan | undefined {
    const refs: Ref[] = [];
    transform<Value, null>(value, valueKids, (x) => {
      if (x instanceof Ref) refs.push(x);
      return null;
    }, nullLeaf);
    let needHook = false;
    for (const r of refs) {
      const s = st(r);
      if (isLocal(s)) continue;
      const T = s.session;
      if (T === S) {
        if (!isLive(s)) return undefined;
        continue;
      }
      if (T === undefined || T.st === 'ended' || !isLive(s)) return undefined;
      needHook = true;
    }
    const descs: HandoffDesc[] = [];
    if (needHook) {
      const hook = this.exportHook;
      if (hook === undefined) return undefined;
      for (const r of refs) {
        const s = st(r);
        const T = s.session;
        if (isLocal(s) || T === S || T === undefined) continue;
        const d = hook(r, T, S);
        if (d === undefined) return undefined;
        descs.push(d);
      }
    }
    return { value, descs };
  }

  /** Writes a passable Value on S, allocating exports in walk order (SES-VAL-3). */
  // req: SES-VAL-3, SES-EXP-1, SES-EXP-2
  private commitWrite(S: SessionImpl, plan: Plan): SyrupValue {
    let i = 0;
    return transform<Value, SyrupValue>(plan.value, valueKids, (x) => {
      if (typeof x !== 'object' || x instanceof Uint8Array) return x;
      if (x instanceof Ref) {
        const s = st(x);
        if (isLocal(s)) {
          const pos = this.exportLocal(S, s);
          return descToSyrup(s.type === 'promise' ? importPromiseDesc(pos) : importObjectDesc(pos));
        }
        if (s.session === S) return descToSyrup(this.targetDescOf(s));
        const d = plan.descs[i++];
        return d === undefined ? false : descToSyrup(d);
      }
      const h = asHandoff(x);
      return h === undefined ? false : descToSyrup(h);
    }, buildSyrupFromValue).out;
  }

  /** The export position of a local Ref on S, allocated or counted (SES-EXP-1). */
  // req: SES-EXP-1, SES-GC-4, SES-GC-5
  private exportLocal(S: SessionImpl, s: RefSt): number {
    if (s.bootOf === S) {
      const x = S.exports.get(0);
      if (x !== undefined) x.count++;
      else S.exports.set(0, { ref: s, count: 1 });
      return 0;
    }
    const pos = S.exportPos.get(s);
    if (pos !== undefined) {
      const x = S.exports.get(pos);
      if (x !== undefined) {
        x.count++;
        return pos;
      }
    }
    const np = S.nextExport++;
    S.exports.set(np, { ref: s, count: 1 });
    S.exportPos.set(s, np);
    return np;
  }

  // ---------- Settlement (SES-SET-1, SES-SET-2) ----------

  // req: SES-SET-1
  whenSettled(ref: Ref, callback: (settlement: Settlement) => void): void {
    this.applyWhenSettled(this.checkRef(ref), callback);
  }

  // req: SES-SET-1, SES-END-4
  private applyWhenSettled(r: RefSt, cb: (s: Settlement) => void): void {
    const e = end(r);
    if (isPromiseKind(e) && e.state === PENDING && e.waiters !== undefined) {
      const T = e.session;
      if (e.type === 'import-promise' && !e.listened && e.entry !== undefined && T !== undefined && T.st === 'established') {
        e.listened = true;
        const res = new RefSt(this, 'resolver');
        res.resolves = e;
        const pos = this.exportLocal(T, res);
        T.emit({ type: 'op:listen', to: exportDesc(e.entry.pos), resolver: importObjectDesc(pos), wantsPartial: false });
      }
      e.waiters.push({ kind: 'cb', cb });
      return;
    }
    const s = this.settlementOf(r);
    this.enqueueFn(() => { cb(s); });
  }

  // req: SES-SET-2
  settlement(ref: Ref): Settlement {
    return this.settlementOf(this.checkRef(ref));
  }

  private settlementOf(r: RefSt): Settlement {
    const e = end(r);
    if (isPromiseKind(e)) {
      if (e.state === BROKEN) return Object.freeze({ state: 'broken', reason: e.value } as const);
      if (e.state === FULFILLED) return Object.freeze({ state: 'fulfilled', value: e.value } as const);
      return Object.freeze({ state: 'pending' } as const);
    }
    return Object.freeze({ state: 'fulfilled', value: e.ref } as const);
  }

}

// req: SES-API-1
export function createVat(options: VatOptions): Vat {
  return new VatImpl(options);
}
