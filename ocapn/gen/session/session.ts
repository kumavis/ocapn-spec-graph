// One session: the handshake, the session's tables, and the received operations.

import {
  buildStartSession, verifyStartSession, collectDescriptors,
} from '../messages/index.ts';
import type {
  Op, OpStartSession, OpDeliver, OpListen, OpGcExports, OpGcAnswers, TargetDesc, ImportDesc, Descriptor,
} from '../messages/index.ts';
import { publicId, sessionId, comparePublicIds } from '../crypto/index.ts';
import { samePeer } from '../locators/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import { RefData, BROKEN } from './ref.ts';
import type { ImportEntry } from './ref.ts';
import type { Ref } from './ref.ts';
import { SessionError } from './types.ts';
import type { Session, SessionOptions, SessionState, Value, ValueList, ValueRecord } from './types.ts';
import { walk, FREEZE_COPY, freezeCopy } from './values.ts';
import type { Builder } from './values.ts';
import type { VatImpl, ExportEntry } from './vat.ts';
import { err } from './wire.ts';

type Fault =
  | 'BAD_SIGNATURE' | 'SAME_KEY' | 'WRONG_PEER' | 'NOT_STARTED' | 'UNEXPECTED_START' | 'DUPLICATE_SESSION'
  | 'CROSSED_HELLOS' | 'UNKNOWN_EXPORT' | 'UNKNOWN_ANSWER' | 'ANSWER_IN_USE' | 'IMPORT_KIND' | 'INVALID_MESSAGE'
  | 'GC_UNKNOWN_EXPORT' | 'GC_DELTA' | 'GC_UNKNOWN_ANSWER' | 'UNSUPPORTED_FLUSH';

const DESC_LABELS: ReadonlySet<string> = new Set([
  'desc:import-object', 'desc:import-promise', 'desc:export', 'desc:answer',
  'desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive',
]);

function isDescRecord(x: ValueRecord): boolean {
  const l = x.label;
  if (typeof l !== 'symbol') return false;
  const name = Symbol.keyFor(l);
  return name !== undefined && DESC_LABELS.has(name);
}

function kindOf(t: 'desc:import-object' | 'desc:import-promise'): 'import-object' | 'import-promise' {
  return t === 'desc:import-object' ? 'import-object' : 'import-promise';
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}

export class SessionImpl implements Session {
  readonly vat: VatImpl;
  readonly options: SessionOptions;
  #state: SessionState = 'handshaking';
  #sessionId: Uint8Array | undefined = undefined;
  #peerPublicKey: Uint8Array | undefined = undefined;
  #peerLocation: PeerLocator | undefined = undefined;
  #endReason: string | undefined = undefined;

  /** This session's bootstrap object: a local 'object' Ref (SES-VAL-2). */
  readonly bootObj: RefData;
  /** Import position 0: the peer's bootstrap object (SES-IMP-1). */
  readonly import0: ImportEntry;
  /** Live import entries k >= 1. */
  readonly imports = new Map<number, ImportEntry>();
  readonly exportsByPos = new Map<number, ExportEntry>();
  readonly exportsByRef = new Map<RefData, ExportEntry>();
  nextExport = 1;
  /** Live answers: the peer's questions (SES-DLV-3). */
  readonly answers = new Map<number, RefData>();
  nextAnswer = 0;
  /** Questions and import-promises, in creation order (SES-END-3). */
  readonly endList: RefData[] = [];

  constructor(vat: VatImpl, options: SessionOptions) {
    this.vat = vat;
    this.options = options;
    this.bootObj = vat.newRefData('object', null);
    this.bootObj.bootstrapOf = this;
    const r0 = vat.newRefData('import-object', this);
    this.import0 = { pos: 0, kind: 'import-object', ref: r0, wire: 0, held: false, obligations: 0, removed: false };
    r0.entry = this.import0;
  }

  // req: SES-API-1
  start(): void {
    this.options.output(buildStartSession(this.options.keyPair.privateKey, this.options.location));
  }

  // ---------- Surface (SES-API-2, SES-API-3) ----------

  // req: SES-API-2
  get state(): SessionState { return this.#state; }
  get sessionId(): Uint8Array | undefined { return this.#sessionId; }
  get peerPublicKey(): Uint8Array | undefined { return this.#peerPublicKey; }
  get peerLocation(): PeerLocator | undefined { return this.#peerLocation; }
  get endReason(): string | undefined { return this.#endReason; }

  // req: SES-API-3
  bootstrap(): Ref {
    if (this.#state === 'handshaking') throw new SessionError('NOT_ESTABLISHED', 'the session is not established');
    if (this.#state === 'ended') throw new SessionError('ENDED', 'the session has ended');
    return this.import0.ref.ref;
  }

  // req: SES-OUT-1
  emit(op: Op): void {
    this.options.output(op);
  }

  // ---------- Ending (SES-END-1 to SES-END-5) ----------

  // req: SES-END-2
  abort(reason: string): void {
    if (this.#state === 'ended') return;
    this.#end(reason, true);
  }

  disconnected(): void {
    if (this.#state === 'ended') return;
    this.#end('disconnected', false);
  }

  // req: SES-ERR-1
  receiveInvalid(_error: unknown): void {
    if (this.#state === 'ended') return;
    this.#fault('INVALID_MESSAGE');
  }

  // req: SES-ERR-2
  #fault(code: Fault): void {
    this.#end(code, true);
  }

  // req: SES-END-1
  #end(reason: string, send: boolean): void {
    if (this.#state === 'ended') return;
    if (send) this.emit({ type: 'op:abort', reason });
    this.#state = 'ended';
    this.#endReason = reason;
    // req: SES-END-3
    for (const d of this.endList) {
      if (d.pstate !== 0) continue;
      if (d.type === 'question' && d.appReleased) continue;
      this.vat.resolvePromise(d, BROKEN, err(reason));
    }
    const onEnd = this.options.onEnd;
    if (onEnd !== undefined) onEnd(reason);
  }

  // ---------- Import entries (SES-IMP-1 to SES-IMP-3, SES-GC-1) ----------

  #entry(pos: number, kind: 'import-object' | 'import-promise'): ImportEntry {
    if (pos === 0) return this.import0;
    const live = this.imports.get(pos);
    if (live !== undefined) return live;
    // req: SES-IMP-2
    const d = this.vat.newRefData(kind, this);
    const entry: ImportEntry = { pos, kind, ref: d, wire: 0, held: false, obligations: 0, removed: false };
    d.entry = entry;
    this.imports.set(pos, entry);
    if (kind === 'import-promise') this.endList.push(d);
    return entry;
  }

  // req: SES-IMP-3
  #countArg(pos: number, kind: 'import-object' | 'import-promise'): void {
    if (pos === 0) return; // req: SES-GC-4
    const e = this.#entry(pos, kind);
    e.wire++;
    e.held = true;
    e.ref.appReleased = false;
  }

  #countResolver(d: ImportDesc): ImportEntry {
    const e = this.#entry(d.position, kindOf(d.type));
    if (d.position === 0) return e;
    e.wire++;
    e.obligations++;
    return e;
  }

  // req: SES-GC-1, SES-GC-2
  gcCheck(entry: ImportEntry): void {
    if (this.#state === 'ended' || entry.pos === 0) return;
    if (entry.removed || entry.held || entry.obligations > 0) return;
    entry.removed = true;
    this.imports.delete(entry.pos);
    this.emit({ type: 'op:gc-exports', exportPositions: Object.freeze([entry.pos]), wireDeltas: Object.freeze([entry.wire]) });
  }

  // ---------- Checks ----------

  // req: SES-IMP-1
  #checkImport(d: ImportDesc, seen: Map<number, string>): Fault | null {
    const kind = kindOf(d.type);
    if (d.position === 0) return kind === 'import-object' ? null : 'IMPORT_KIND';
    const live = this.imports.get(d.position);
    if (live !== undefined) return live.kind === kind ? null : 'IMPORT_KIND';
    const earlier = seen.get(d.position);
    if (earlier !== undefined && earlier !== kind) return 'IMPORT_KIND';
    seen.set(d.position, kind);
    return null;
  }

  #checkTarget(to: TargetDesc): Fault | null {
    if (to.type === 'desc:export') {
      return to.position === 0 || this.exportsByPos.has(to.position) ? null : 'UNKNOWN_EXPORT';
    }
    return this.answers.has(to.position) ? null : 'UNKNOWN_ANSWER';
  }

  #targetRef(to: TargetDesc): RefData {
    if (to.type === 'desc:export') {
      return to.position === 0 ? this.bootObj : this.exportsByPos.get(to.position)!.ref;
    }
    return this.answers.get(to.position)!;
  }

  // ---------- Receiving ----------

  receive(op: Op): void {
    const st = this.#state;
    if (st === 'ended') return; // req: SES-END-5
    if (st === 'handshaking') {
      // req: SES-HS-4, SES-HS-1
      if (op.type === 'op:start-session') this.#onStart(op);
      else if (op.type === 'op:abort') this.#end(op.reason, false);
      else this.#fault('NOT_STARTED');
      return;
    }
    switch (op.type) {
      case 'op:start-session': this.#fault('UNEXPECTED_START'); return; // req: SES-HS-5
      case 'op:abort': this.#end(op.reason, false); return;
      case 'op:deliver': this.#onDeliver(op); return;
      case 'op:listen': this.#onListen(op); return;
      case 'op:gc-exports': this.#onGcExports(op); return;
      case 'op:gc-answers': this.#onGcAnswers(op); return;
      case 'op:flush': this.#fault('UNSUPPORTED_FLUSH'); return; // req: SES-ERR-4
      case 'op:get':
      case 'op:index':
      case 'op:untag': this.#onPipelineOp(op.receiver, op.newAnswerPos); return;
    }
  }

  #onStart(op: OpStartSession): void {
    // req: SES-HS-2
    if (!verifyStartSession(op)) return this.#fault('BAD_SIGNATURE');
    if (bytesEqual(op.sessionPubkey, this.options.keyPair.publicKey)) return this.#fault('SAME_KEY');
    const expected = this.options.expectedPeer;
    if (expected !== undefined && !samePeer(op.acceptableLocation, expected)) return this.#fault('WRONG_PEER');
    // req: SES-HS-6
    const L = op.acceptableLocation;
    const others = this.vat.all.filter((o) => o !== this && o.state !== 'ended');
    for (const o of others) {
      if (o.state === 'established' && o.peerLocation !== undefined && samePeer(o.peerLocation, L)) {
        return this.#fault('DUPLICATE_SESSION');
      }
    }
    const peerId = publicId(op.sessionPubkey);
    for (const o of others) {
      if (o.state !== 'handshaking') continue;
      const ep = o.options.expectedPeer;
      if (ep === undefined || !samePeer(ep, L)) continue;
      if (comparePublicIds(publicId(o.options.keyPair.publicKey), peerId) === -1) {
        o.abort('CROSSED_HELLOS');
      } else {
        return this.#fault('CROSSED_HELLOS');
      }
    }
    // req: SES-HS-3
    this.#state = 'established';
    this.#peerPublicKey = op.sessionPubkey;
    this.#peerLocation = op.acceptableLocation;
    this.#sessionId = sessionId(publicId(this.options.keyPair.publicKey), peerId);
    const up = this.options.onEstablished;
    if (up !== undefined) up();
  }

  // req: SES-DLV-1, SES-ERR-3
  #onDeliver(op: OpDeliver): void {
    const t = this.#checkTarget(op.to);
    if (t !== null) return this.#fault(t);
    let descs: readonly Descriptor[];
    try {
      descs = collectDescriptors(op.args, { maxDepth: 1000 });
    } catch {
      return this.#fault('INVALID_MESSAGE');
    }
    const seen = new Map<number, string>();
    for (const d of descs) {
      let f: Fault | null = null;
      if (d.type === 'desc:export' || d.type === 'desc:answer') f = this.#checkTarget(d);
      else if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') f = this.#checkImport(d, seen);
      if (f !== null) return this.#fault(f);
    }
    if (op.answerPos !== false && this.answers.has(op.answerPos)) return this.#fault('ANSWER_IN_USE');
    if (op.resolveMe !== false) {
      const f = this.#checkImport(op.resolveMe, seen);
      if (f !== null) return this.#fault(f);
    }
    // req: SES-DLV-2
    for (const d of descs) {
      if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') this.#countArg(d.position, kindOf(d.type));
    }
    const listener = op.resolveMe === false ? null : this.#countResolver(op.resolveMe);
    const args = this.#importArgs(op.args, descs);
    let answer: RefData | null = null;
    if (op.answerPos !== false || listener !== null) {
      answer = this.vat.newRefData('promise', null);
      if (op.answerPos !== false) this.answers.set(op.answerPos, answer);
      if (listener !== null) answer.listeners = [{ kind: 'peer', session: this, entry: listener }];
    }
    this.vat.route(this.#targetRef(op.to), { args, answer, recv: this });
  }

  // req: SES-VAL-2
  /** SES-VAL-2: the received args as a frozen ValueList, descriptor occurrences replaced in walk order. */
  #importArgs(args: readonly Value[], descs: readonly Descriptor[]): ValueList {
    let i = 0;
    const hook = this.vat.options.importHook;
    const b: Builder<Value> = {
      ...FREEZE_COPY,
      intercept: (x) => {
        if (!isDescRecord(x)) return undefined;
        const d = descs[i++]!;
        switch (d.type) {
          case 'desc:import-object':
          case 'desc:import-promise':
            return this.#entry(d.position, kindOf(d.type)).ref.ref;
          case 'desc:export':
            return d.position === 0 ? this.bootObj.ref : this.exportsByPos.get(d.position)!.ref.ref;
          case 'desc:answer':
            return this.answers.get(d.position)!.ref;
          default: {
            // req: SES-HOOK-2
            const v = hook === undefined ? undefined : hook(d, this);
            return v === undefined ? d : freezeCopy(v);
          }
        }
      },
    };
    const out: Value[] = [];
    for (const x of args) out.push(walk(x, b));
    return Object.freeze(out);
  }

  // req: SES-LSN-1, SES-LSN-2
  #onListen(op: OpListen): void {
    const t = this.#checkTarget(op.to);
    if (t !== null) return this.#fault(t);
    const f = this.#checkImport(op.resolver, new Map());
    if (f !== null) return this.#fault(f);
    const entry = this.#countResolver(op.resolver);
    this.vat.notify(this, entry, this.#targetRef(op.to));
  }

  // req: SES-ERR-4
  #onPipelineOp(receiver: TargetDesc, newAnswerPos: number): void {
    const t = this.#checkTarget(receiver);
    if (t !== null) return this.#fault(t);
    if (this.answers.has(newAnswerPos)) return this.#fault('ANSWER_IN_USE');
    const p = this.vat.newRefData('promise', null);
    this.answers.set(newAnswerPos, p);
    this.vat.resolvePromise(p, BROKEN, err('unsupported operation'));
  }

  // req: SES-GC-5, SES-GC-6
  #onGcExports(op: OpGcExports): void {
    const ps = op.exportPositions;
    const ds = op.wireDeltas;
    const remaining = new Map<number, number>();
    for (let i = 0; i < ps.length; i++) {
      const k = ps[i]!;
      if (k === 0) continue;
      const ex = this.exportsByPos.get(k);
      if (ex === undefined) return this.#fault('GC_UNKNOWN_EXPORT');
      const rem = remaining.get(k) ?? ex.count;
      const delta = ds[i] ?? 0;
      if (delta > rem) return this.#fault('GC_DELTA');
      remaining.set(k, rem - delta);
    }
    for (let i = 0; i < ps.length; i++) {
      const k = ps[i]!;
      if (k === 0) continue;
      const ex = this.exportsByPos.get(k);
      if (ex === undefined) continue;
      ex.count -= ds[i] ?? 0;
      if (ex.count <= 0) {
        this.exportsByPos.delete(k);
        this.exportsByRef.delete(ex.ref);
      }
    }
  }

  // req: SES-GC-7, SES-DLV-3
  #onGcAnswers(op: OpGcAnswers): void {
    const seen = new Set<number>();
    for (const n of op.answerPositions) {
      if (!this.answers.has(n) || seen.has(n)) return this.#fault('GC_UNKNOWN_ANSWER');
      seen.add(n);
    }
    for (const n of op.answerPositions) this.answers.delete(n);
  }
}
