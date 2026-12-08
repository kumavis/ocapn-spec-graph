// One session: the handshake and the operations received from the peer.

import type {
  Op, OpStartSession, OpDeliver, OpListen, OpGet, OpIndex, OpUntag, OpGcExports, OpGcAnswers, OpFlush,
  Descriptor, ImportDesc, TargetDesc,
} from '../messages/index.ts';
import { buildStartSession, verifyStartSession, collectDescriptors } from '../messages/index.ts';
import { publicId, sessionId as computeSessionId, comparePublicIds } from '../crypto/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import { samePeer, peerKey } from '../locators/index.ts';
import type { SyrupValue } from '../syrup/index.ts';
import { compareBytes } from '../syrup/index.ts';
import type { Session, SessionOptions, SessionState } from './api.ts';
import { SessionError } from './errors.ts';
import { ImportEntry, RefSt, PENDING } from './model.ts';
import type { ImportKind, Ref, Value, ValueList } from './model.ts';
import {
  transform, syrupKids, buildValueFromSyrup, isValueList, isDescriptorRecord, err, SYM_FULFILL,
  valueKids, buildValue, frozenLeaf,
} from './values.ts';
import type { VatImpl } from './vat.ts';

/** An export of a session: the local Ref and its count (SES-EXP-1). */
export interface ExportEntry {
  readonly ref: RefSt;
  count: number;
}

const EMPTY: ValueList = Object.freeze([]);

const IMPORT_OBJECT_LABEL = Symbol.for('desc:import-object');
const IMPORT_PROMISE_LABEL = Symbol.for('desc:import-promise');

function kindOf(d: ImportDesc): ImportKind {
  return d.type === 'desc:import-object' ? 'import-object' : 'import-promise';
}

function isImportDesc(d: Descriptor): d is ImportDesc {
  return d.type === 'desc:import-object' || d.type === 'desc:import-promise';
}

export class SessionImpl implements Session {
  readonly vat: VatImpl;
  readonly opts: SessionOptions;
  /** peerKey of expectedPeer when the session is dialled (SES-HS-6), else undefined. */
  readonly dialKey: string | undefined;

  st: SessionState = 'handshaking';
  sid: Uint8Array | undefined = undefined;
  ppk: Uint8Array | undefined = undefined;
  ploc: PeerLocator | undefined = undefined;
  reason: string | undefined = undefined;
  estKey: string | undefined = undefined;

  readonly exports = new Map<number, ExportEntry>();
  readonly exportPos = new Map<RefSt, number>();
  nextExport = 1;
  readonly imports = new Map<number, ImportEntry>();
  readonly answers = new Map<number, RefSt>();
  nextAnswer = 0;
  /** Questions, import-promises and flush-turn promises of this session, in creation order (SES-END-3). */
  readonly breakable: RefSt[] = [];
  bootObj: RefSt | undefined = undefined;
  bootImport: RefSt | undefined = undefined;

  constructor(vat: VatImpl, opts: SessionOptions) {
    this.vat = vat;
    this.opts = opts;
    // req: SES-HS-6
    this.dialKey = opts.expectedPeer !== undefined && opts.accepted !== true ? peerKey(opts.expectedPeer) : undefined;
  }

  // ---------- Properties (SES-API-2) ----------

  // req: SES-API-2
  get state(): SessionState { return this.st; }
  get sessionId(): Uint8Array | undefined { return this.sid; }
  get peerPublicKey(): Uint8Array | undefined { return this.ppk; }
  get peerLocation(): PeerLocator | undefined { return this.ploc; }
  get endReason(): string | undefined { return this.reason; }

  // ---------- Output ----------

  // req: SES-OUT-1, SES-END-5
  emit(op: Op): void {
    if (this.st === 'ended') return;
    this.opts.output(op);
  }

  // ---------- Methods ----------

  // req: SES-API-3, SES-IMP-1
  bootstrap(): Ref {
    if (this.st === 'handshaking') throw new SessionError('NOT_ESTABLISHED', 'the session is not established');
    if (this.st === 'ended' || this.bootImport === undefined) throw new SessionError('ENDED', 'the session has ended');
    return this.bootImport.ref;
  }

  // req: SES-END-2
  abort(reason: string): void {
    if (this.st === 'ended') return;
    this.emit({ type: 'op:abort', reason });
    this.endSession(reason);
  }

  // req: SES-END-1
  disconnected(): void {
    this.endSession('disconnected');
  }

  // req: SES-ERR-1
  receiveInvalid(_error: unknown): void {
    if (this.st === 'ended') return;
    this.fault('INVALID_MESSAGE');
  }

  // req: SES-HS-4, SES-HS-5, SES-END-5
  receive(op: Op): void {
    if (this.st === 'ended') return;
    if (this.st === 'handshaking') {
      if (op.type === 'op:start-session') this.rxStart(op);
      else if (op.type === 'op:abort') this.endSession(op.reason);
      else this.fault('NOT_STARTED');
      return;
    }
    switch (op.type) {
      case 'op:start-session': this.fault('UNEXPECTED_START'); return;
      case 'op:abort': this.endSession(op.reason); return;
      case 'op:deliver': this.rxDeliver(op); return;
      case 'op:listen': this.rxListen(op); return;
      case 'op:get':
      case 'op:index':
      case 'op:untag': this.rxPipelineOp(op); return;
      case 'op:gc-exports': this.rxGcExports(op); return;
      case 'op:gc-answers': this.rxGcAnswers(op); return;
      case 'op:flush': this.rxFlush(op); return;
    }
  }

  // ---------- Faults and ending ----------

  /** Aborts for a peer fault (SES-ERR-2): emits `op:abort(code)` and ends with no other effect. */
  // req: SES-ERR-2, SES-ERR-3
  fault(code: string): void {
    this.emit({ type: 'op:abort', reason: code });
    this.endSession(code);
  }

  // req: SES-END-1, SES-END-3, SES-END-4, SES-API-8
  endSession(reason: string): void {
    if (this.st === 'ended') return;
    const vat = this.vat;
    if (this.st === 'handshaking' && this.dialKey !== undefined) vat.undial(this, this.dialKey);
    if (this.st === 'established' && this.estKey !== undefined) {
      const n = (vat.established.get(this.estKey) ?? 1) - 1;
      if (n > 0) vat.established.set(this.estKey, n);
      else vat.established.delete(this.estKey);
    }
    this.st = 'ended';
    this.reason = reason;
    vat.open.delete(this);
    const why = err(reason);
    for (const r of this.breakable) {
      if (r.state === PENDING && !(r.type === 'question' && r.released)) vat.resolveP(r, false, why);
    }
    const onEnd = this.opts.onEnd;
    if (onEnd !== undefined) onEnd(reason);
  }

  // ---------- Handshake ----------

  // req: SES-HS-2, SES-HS-3, SES-HS-6, SES-HS-1
  private rxStart(op: OpStartSession): void {
    let ok = false;
    try {
      ok = verifyStartSession(op);
    } catch {
      ok = false;
    }
    if (!ok) { this.fault('BAD_SIGNATURE'); return; }
    if (compareBytes(op.sessionPubkey, this.opts.keyPair.publicKey) === 0) { this.fault('SAME_KEY'); return; }
    const expected = this.opts.expectedPeer;
    if (expected !== undefined && !samePeer(op.acceptableLocation, expected)) { this.fault('WRONG_PEER'); return; }
    const vat = this.vat;
    const key = peerKey(op.acceptableLocation);
    // First pass: an established session with the same peer.
    if ((vat.established.get(key) ?? 0) > 0) { this.fault('DUPLICATE_SESSION'); return; }
    // Second pass: crossed hellos, unless this session is dialled.
    if (this.dialKey === undefined) {
      const dialled = vat.dialling.get(key);
      if (dialled !== undefined) {
        const theirs = publicId(op.sessionPubkey);
        for (const o of dialled) {
          if (comparePublicIds(publicId(o.opts.keyPair.publicKey), theirs) === -1) {
            o.abort('CROSSED_HELLOS');
          } else {
            this.fault('CROSSED_HELLOS');
            return;
          }
        }
      }
    }
    // req: SES-API-1
    if (this.opts.accepted === true) this.emit(buildStartSession(this.opts.keyPair.privateKey, this.opts.location));
    if (this.dialKey !== undefined) vat.undial(this, this.dialKey);
    this.st = 'established';
    this.ppk = op.sessionPubkey;
    this.ploc = op.acceptableLocation;
    this.sid = computeSessionId(publicId(this.opts.keyPair.publicKey), publicId(op.sessionPubkey));
    this.estKey = key;
    vat.established.set(key, (vat.established.get(key) ?? 0) + 1);
    // req: SES-EXP-1, SES-GC-4
    const boot = new RefSt(vat, 'object');
    boot.bootOf = this;
    this.bootObj = boot;
    this.exports.set(0, { ref: boot, count: 1 });
    // req: SES-IMP-1, SES-IMP-3
    const imp = new RefSt(vat, 'import-object');
    imp.session = this;
    const entry = new ImportEntry(0, 'import-object', imp);
    entry.wire = 1;
    entry.held = true;
    imp.entry = entry;
    this.imports.set(0, entry);
    this.bootImport = imp;
    const up = this.opts.onEstablished;
    if (up !== undefined) up();
  }

  // ---------- Checks shared by the operations ----------

  /** The Ref a received `to` names, or the fault code (SES-DLV-1). */
  // req: SES-DLV-1, SES-GC-4
  lookupTarget(d: TargetDesc): RefSt | 'UNKNOWN_EXPORT' | 'UNKNOWN_ANSWER' {
    if (d.type === 'desc:export') {
      const x = this.exports.get(d.position);
      return x === undefined ? 'UNKNOWN_EXPORT' : x.ref;
    }
    const a = this.answers.get(d.position);
    return a === undefined ? 'UNKNOWN_ANSWER' : a;
  }

  /** The import-kind check of SES-IMP-1 for one occurrence; `kinds` holds the operation's earlier occurrences. */
  // req: SES-IMP-1
  private kindOk(kinds: Map<number, ImportKind>, d: ImportDesc): boolean {
    const live = this.imports.get(d.position);
    const expected = live !== undefined ? live.kind : kinds.get(d.position);
    const kind = kindOf(d);
    if (expected !== undefined && expected !== kind) return false;
    kinds.set(d.position, kind);
    return true;
  }

  /** Counts one received occurrence of an import (SES-IMP-3), creating the entry if needed (SES-IMP-1, SES-IMP-2). */
  // req: SES-IMP-1, SES-IMP-2, SES-IMP-3
  private countImport(d: ImportDesc, held: boolean): ImportEntry {
    let entry = this.imports.get(d.position);
    if (entry === undefined) {
      const kind = kindOf(d);
      const ref = new RefSt(this.vat, kind);
      ref.session = this;
      entry = new ImportEntry(d.position, kind, ref);
      ref.entry = entry;
      this.imports.set(d.position, entry);
      if (kind === 'import-promise') this.breakable.push(ref);
    }
    entry.wire++;
    if (held) {
      entry.held = true;
      entry.ref.released = false;
    } else {
      entry.obligations++;
    }
    return entry;
  }

  /** The Value made from a received `args` list (SES-VAL-2, SES-HOOK-2). */
  // req: SES-VAL-2, SES-HOOK-2
  private convertArgs(args: readonly SyrupValue[], descs: readonly Descriptor[]): ValueList {
    let i = 0;
    const { out } = transform<SyrupValue, Value>(args, syrupKids, (x) => {
      if (typeof x !== 'object' || x instanceof Uint8Array) return x;
      const d = descs[i++];
      return d === undefined ? false : this.descValue(d);
    }, buildValueFromSyrup);
    return isValueList(out) ? out : EMPTY;
  }

  private descValue(d: Descriptor): Value {
    switch (d.type) {
      case 'desc:import-object':
      case 'desc:import-promise': {
        const e = this.imports.get(d.position);
        return e === undefined ? false : e.ref.ref;
      }
      case 'desc:export': {
        const x = this.exports.get(d.position);
        return x === undefined ? false : x.ref.ref;
      }
      case 'desc:answer': {
        const a = this.answers.get(d.position);
        return a === undefined ? false : a.ref;
      }
      default: {
        const hook = this.vat.importHook;
        const v = hook === undefined ? undefined : hook(d, this);
        return v === undefined ? d : transform<Value, Value>(v, valueKids, frozenLeaf, buildValue).out;
      }
    }
  }

  // ---------- op:deliver ----------

  // req: SES-DLV-1, SES-DLV-2, SES-FL-5, SES-ERR-3
  private rxDeliver(op: OpDeliver): void {
    const to = this.lookupTarget(op.to);
    if (typeof to === 'string') { this.fault(to); return; }
    let descs: readonly Descriptor[];
    try {
      descs = collectDescriptors(op.args, { maxDepth: this.vat.depthLimit });
    } catch {
      this.fault('INVALID_MESSAGE');
      return;
    }
    const kinds = new Map<number, ImportKind>();
    for (const d of descs) {
      if (d.type === 'desc:export' || d.type === 'desc:answer') {
        const t = this.lookupTarget(d);
        if (typeof t === 'string') { this.fault(t); return; }
      } else if (isImportDesc(d)) {
        if (!this.kindOk(kinds, d)) { this.fault('IMPORT_KIND'); return; }
      }
    }
    if (op.answerPos !== false && this.answers.has(op.answerPos)) { this.fault('ANSWER_IN_USE'); return; }
    if (op.resolveMe !== false && !this.kindOk(kinds, op.resolveMe)) { this.fault('IMPORT_KIND'); return; }
    // The response to a flush this side sent (SES-FL-5).
    const conf = to.conf;
    let isResponse = false;
    if (conf !== undefined && conf.session === this) {
      if (!conf.outstanding) { this.fault('FLUSH_ANSWERED'); return; }
      const a1 = op.args[1];
      const good = op.args.length === 2 && op.args[0] === SYM_FULFILL && a1 !== undefined && isDescriptorRecord(a1)
        && (a1.label === IMPORT_OBJECT_LABEL || a1.label === IMPORT_PROMISE_LABEL);
      if (!good) { this.fault('BAD_FLUSH_RESPONSE'); return; }
      isResponse = true;
    }
    // Effects (SES-DLV-2).
    let respEntry: ImportEntry | undefined;
    for (const d of descs) {
      if (isImportDesc(d)) {
        const e = this.countImport(d, !isResponse);
        if (isResponse) respEntry = e;
      }
    }
    const rmEntry = op.resolveMe === false ? undefined : this.countImport(op.resolveMe, false);
    if (conf !== undefined && isResponse) conf.outstanding = false;
    const args = isResponse ? EMPTY : this.convertArgs(op.args, descs);
    let answer: RefSt | undefined;
    if (op.answerPos !== false || rmEntry !== undefined) {
      answer = this.vat.newPromise();
      if (op.answerPos !== false) this.answers.set(op.answerPos, answer);
      if (rmEntry !== undefined) answer.waiters?.push({ kind: 'peer', session: this, entry: rmEntry });
    }
    this.vat.route(to, { args, answer, from: this, flushResp: respEntry });
  }

  // ---------- op:listen ----------

  // req: SES-LSN-1, SES-LSN-2
  private rxListen(op: OpListen): void {
    const to = this.lookupTarget(op.to);
    if (typeof to === 'string') { this.fault(to); return; }
    if (!this.kindOk(new Map(), op.resolver)) { this.fault('IMPORT_KIND'); return; }
    const entry = this.countImport(op.resolver, false);
    this.vat.notify(this, entry, to, false);
  }

  // ---------- op:get, op:index, op:untag ----------

  // req: SES-ERR-4
  private rxPipelineOp(op: OpGet | OpIndex | OpUntag): void {
    const to = this.lookupTarget(op.receiver);
    if (typeof to === 'string') { this.fault(to); return; }
    if (this.answers.has(op.newAnswerPos)) { this.fault('ANSWER_IN_USE'); return; }
    const p = this.vat.newPromise();
    this.answers.set(op.newAnswerPos, p);
    this.vat.resolveP(p, false, err('unsupported operation'));
  }

  // ---------- GC ----------

  // req: SES-GC-5, SES-GC-6
  private rxGcExports(op: OpGcExports): void {
    const left = new Map<number, number>();
    const n = Math.min(op.exportPositions.length, op.wireDeltas.length);
    for (let i = 0; i < n; i++) {
      const pos = op.exportPositions[i]!;
      const delta = op.wireDeltas[i]!;
      const x = this.exports.get(pos);
      if (x === undefined) { this.fault('GC_UNKNOWN_EXPORT'); return; }
      const cur = left.get(pos) ?? x.count;
      if (delta > cur) { this.fault('GC_DELTA'); return; }
      left.set(pos, cur - delta);
    }
    for (const [pos, count] of left) {
      const x = this.exports.get(pos);
      if (x === undefined) continue;
      if (count === 0) {
        this.exports.delete(pos);
        if (this.exportPos.get(x.ref) === pos) this.exportPos.delete(x.ref);
      } else {
        x.count = count;
      }
    }
  }

  // req: SES-GC-7, SES-DLV-3
  private rxGcAnswers(op: OpGcAnswers): void {
    const seen = new Set<number>();
    for (const pos of op.answerPositions) {
      if (!this.answers.has(pos) || seen.has(pos)) { this.fault('GC_UNKNOWN_ANSWER'); return; }
      seen.add(pos);
    }
    for (const pos of seen) this.answers.delete(pos);
  }

  // ---------- op:flush (the Holder) ----------

  // req: SES-FL-3
  private rxFlush(op: OpFlush): void {
    const x = this.exports.get(op.to.position);
    if (x === undefined) { this.fault('UNKNOWN_EXPORT'); return; }
    const r = x.ref;
    if (r.type !== 'resolver' || r.resolves === undefined) { this.fault('FLUSH_NOT_RESOLVER'); return; }
    if (!this.kindOk(new Map(), op.confirm)) { this.fault('IMPORT_KIND'); return; }
    const entry = this.countImport(op.confirm, false);
    this.vat.enqueueTurn(() => { this.vat.flushTurn(this, r, entry); });
  }
}
