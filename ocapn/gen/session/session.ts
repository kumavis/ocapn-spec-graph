// One session: the handshake, received operations, and its import, export and answer tables.
import { buildStartSession, collectDescriptors, mapDescriptors, verifyStartSession } from '../messages/index.ts';
import type {
  Descriptor, ImportDesc, Op, OpDeliver, OpFlush, OpGcAnswers, OpGcExports, OpListen,
  OpStartSession, TargetDesc,
} from '../messages/index.ts';
import { compareBytes, isRecord, isSymbol, record, symbol } from '../syrup/index.ts';
import type { SyrupList, SyrupValue } from '../syrup/index.ts';
import { comparePublicIds, publicId, sessionId } from '../crypto/index.ts';
import { samePeer } from '../locators/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import { SessionError } from './errors.ts';
import { Node } from './ref.ts';
import type { FlushRec, Ref } from './ref.ts';
import type { Session, SessionOptions, SessionState, Value, ValueList } from './types.ts';
import { MAX_VALUE_DEPTH, asList, broken, buildValue, copyValue, err, fulfilled, mapValue } from './value.ts';
import type { VatCore } from './vat.ts';

/** An import entry of a session (SES-IMP-1, SES-IMP-3). */
export interface ImportEntry {
  readonly pos: number;
  readonly kind: 'import-object' | 'import-promise';
  readonly node: Node;
  wire: number;
  held: boolean;
  obligations: number;
  removed: boolean;
}

interface ExportEntry {
  readonly node: Node;
  count: number;
}

type ImportKind = 'import-object' | 'import-promise';
const kindOf = (d: ImportDesc): ImportKind => (d.type === 'desc:import-object' ? 'import-object' : 'import-promise');

const MARK = symbol('session:marker');

export class SessionCore {
  readonly vat: VatCore;
  readonly options: SessionOptions;
  readonly facade: Session;
  readonly flush: boolean;
  state: SessionState = 'handshaking';
  sessionId: Uint8Array | undefined = undefined;
  peerPublicKey: Uint8Array | undefined = undefined;
  peerLocation: PeerLocator | undefined = undefined;
  endReason: string | undefined = undefined;
  /** The peer's bootstrap object, import position 0 (SES-IMP-1). */
  readonly bootstrapImport: Node;
  /** This side's bootstrap object for this session (SES-VAL-2). */
  readonly bootstrapObject: Node;
  readonly imports = new Map<number, ImportEntry>();
  readonly #exportsByPos = new Map<number, ExportEntry>();
  readonly #exportPosOf = new Map<Node, number>();
  #nextExport = 1;
  nextAnswer = 0;
  /** Answer promises at live answer positions (SES-DLV-2, SES-DLV-3). */
  readonly #answers = new Map<number, Node>();
  /** Questions, import-promises and flush-turn promises, in creation order (SES-END-3). */
  readonly endables: Node[] = [];

  constructor(vat: VatCore, options: SessionOptions) {
    this.vat = vat;
    this.options = options;
    this.flush = options.flush === true;
    this.facade = new SessionFacade(this);
    this.bootstrapImport = vat.newNode('import-object', this);
    const e0: ImportEntry = {
      pos: 0, kind: 'import-object', node: this.bootstrapImport, wire: 0, held: false, obligations: 0, removed: false,
    };
    this.bootstrapImport.entry = e0;
    this.imports.set(0, e0);
    this.bootstrapObject = vat.newNode('object');
    this.bootstrapObject.bootstrapOf = this;
  }

  // req: SES-API-1, SES-HS-1
  start(): void {
    this.emit(buildStartSession(this.options.keyPair.privateKey, this.options.location));
  }

  // req: SES-OUT-1
  emit(op: Op): void {
    this.options.output(op);
  }

  // ---------- Tables ----------

  // req: SES-EXP-1
  exportPosition(node: Node): number {
    let pos = this.#exportPosOf.get(node);
    let entry = pos === undefined ? undefined : this.#exportsByPos.get(pos);
    if (pos === undefined || entry === undefined) {
      pos = this.#nextExport++;
      entry = { node, count: 0 };
      this.#exportPosOf.set(node, pos);
      this.#exportsByPos.set(pos, entry);
    }
    entry.count++;
    return pos;
  }

  /** The descriptor of a local Ref written on this session (SES-EXP-1). */
  localDesc(n: Node): ImportDesc {
    if (n === this.bootstrapObject) return Object.freeze({ type: 'desc:import-object' as const, position: 0 });
    const position = this.exportPosition(n);
    if (n.type === 'promise') return Object.freeze({ type: 'desc:import-promise' as const, position });
    return Object.freeze({ type: 'desc:import-object' as const, position });
  }

  // req: SES-EXP-2
  targetDesc(n: Node): TargetDesc {
    if (n.type === 'question') return Object.freeze({ type: 'desc:answer' as const, position: n.answerPos });
    return Object.freeze({ type: 'desc:export' as const, position: n.entry?.pos ?? 0 });
  }

  // req: SES-GC-1, SES-GC-2
  gcCheck(entry: ImportEntry): void {
    if (this.state === 'ended' || entry.removed || entry.pos === 0) return;
    if (entry.held || entry.obligations > 0) return;
    entry.removed = true;
    this.imports.delete(entry.pos);
    this.emit({ type: 'op:gc-exports', exportPositions: [entry.pos], wireDeltas: [entry.wire] });
  }

  // req: SES-IMP-3, SES-GC-2
  removeObligation(entry: ImportEntry): void {
    if (entry.pos === 0) return;
    entry.obligations--;
    this.gcCheck(entry);
  }

  // req: SES-IMP-1
  #checkImport(d: ImportDesc, seen: Map<number, ImportKind>): string | undefined {
    const kind = kindOf(d);
    const k = d.position;
    if (k === 0) return kind === 'import-object' ? undefined : 'IMPORT_KIND';
    const live = this.imports.get(k);
    if (live !== undefined && live.kind !== kind) return 'IMPORT_KIND';
    const earlier = seen.get(k);
    if (earlier !== undefined && earlier !== kind) return 'IMPORT_KIND';
    seen.set(k, kind);
    return undefined;
  }

  // req: SES-IMP-1, SES-IMP-2
  #importEntry(d: ImportDesc): ImportEntry {
    const live = this.imports.get(d.position);
    if (live !== undefined) return live;
    const kind = kindOf(d);
    const node = this.vat.newNode(kind, this);
    const entry: ImportEntry = { pos: d.position, kind, node, wire: 0, held: false, obligations: 0, removed: false };
    node.entry = entry;
    this.imports.set(d.position, entry);
    if (kind === 'import-promise') this.endables.push(node);
    return entry;
  }

  // req: SES-IMP-3, SES-GC-4
  #countObligation(entry: ImportEntry): void {
    if (entry.pos === 0) return;
    entry.wire++;
    entry.obligations++;
  }

  /** The Ref a `to` descriptor names, or the fault (SES-DLV-1). */
  #target(d: Descriptor): Node | string {
    if (d.type === 'desc:export') {
      if (d.position === 0) return this.bootstrapObject;
      const x = this.#exportsByPos.get(d.position);
      return x === undefined ? 'UNKNOWN_EXPORT' : x.node;
    }
    if (d.type === 'desc:answer') return this.#answers.get(d.position) ?? 'UNKNOWN_ANSWER';
    return 'INVALID_MESSAGE';
  }

  // ---------- Receiving ----------

  receive(op: Op): void {
    // req: SES-END-5
    if (this.state === 'ended') return;
    if (this.state === 'handshaking') {
      // req: SES-HS-4
      if (op.type === 'op:start-session') this.#onStart(op);
      else if (op.type === 'op:abort') this.endSession(op.reason);
      else this.fault('NOT_STARTED');
      return;
    }
    switch (op.type) {
      case 'op:start-session':
        // req: SES-HS-5
        this.fault('UNEXPECTED_START');
        return;
      case 'op:abort':
        this.endSession(op.reason);
        return;
      case 'op:deliver':
        this.#onDeliver(op);
        return;
      case 'op:listen':
        this.#onListen(op);
        return;
      case 'op:get':
      case 'op:index':
      case 'op:untag':
        this.#onUnsupported(op.receiver, op.newAnswerPos);
        return;
      case 'op:gc-exports':
        this.#onGcExports(op);
        return;
      case 'op:gc-answers':
        this.#onGcAnswers(op);
        return;
      case 'op:flush':
        this.#onFlush(op);
        return;
    }
  }

  // req: SES-HS-2, SES-HS-3, SES-HS-6
  #onStart(op: OpStartSession): void {
    if (!verifyStartSession(op)) return this.fault('BAD_SIGNATURE');
    if (compareBytes(op.sessionPubkey, this.options.keyPair.publicKey) === 0) return this.fault('SAME_KEY');
    const expected = this.options.expectedPeer;
    if (expected !== undefined && !samePeer(op.acceptableLocation, expected)) return this.fault('WRONG_PEER');
    const where = op.acceptableLocation;
    const others = this.vat.allSessions.filter((o) => o !== this && o.state !== 'ended');
    for (const o of others) {
      if (o.state === 'established' && o.peerLocation !== undefined && samePeer(o.peerLocation, where)) {
        return this.fault('DUPLICATE_SESSION');
      }
    }
    const theirs = publicId(op.sessionPubkey);
    for (const o of others) {
      const dialed = o.options.expectedPeer;
      if (o.state !== 'handshaking' || dialed === undefined || !samePeer(dialed, where)) continue;
      if (comparePublicIds(publicId(o.options.keyPair.publicKey), theirs) === -1) o.abort('CROSSED_HELLOS');
      else return this.fault('CROSSED_HELLOS');
    }
    // req: SES-API-2
    this.state = 'established';
    this.peerPublicKey = op.sessionPubkey;
    this.peerLocation = op.acceptableLocation;
    this.sessionId = sessionId(publicId(this.options.keyPair.publicKey), publicId(op.sessionPubkey));
    this.options.onEstablished?.();
  }

  // req: SES-DLV-1, SES-DLV-2, SES-ERR-3
  #onDeliver(op: OpDeliver): void {
    const to = this.#target(op.to);
    if (typeof to === 'string') return this.fault(to);
    let descs: readonly Descriptor[];
    try {
      descs = collectDescriptors(op.args, { maxDepth: MAX_VALUE_DEPTH });
    } catch {
      return this.fault('INVALID_MESSAGE');
    }
    const seen = new Map<number, ImportKind>();
    for (const d of descs) {
      if (d.type === 'desc:export' || d.type === 'desc:answer') {
        const r = this.#target(d);
        if (typeof r === 'string') return this.fault(r);
      } else if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') {
        const f = this.#checkImport(d, seen);
        if (f !== undefined) return this.fault(f);
      }
    }
    if (op.answerPos !== false && this.#answers.has(op.answerPos)) return this.fault('ANSWER_IN_USE');
    if (op.resolveMe !== false) {
      const f = this.#checkImport(op.resolveMe, seen);
      if (f !== undefined) return this.fault(f);
    }
    // req: SES-FL-5
    let flush: FlushRec | undefined;
    if (to.flush !== undefined && to.flush.session === this) {
      if (!to.flush.outstanding) return this.fault('FLUSH_ANSWERED');
      if (!isFlushResponse(op.args, descs)) return this.fault('BAD_FLUSH_RESPONSE');
      flush = to.flush;
    }
    // Effects, in the order SES-DLV-2 gives.
    if (flush !== undefined) flush.outstanding = false;
    let responseEntry: ImportEntry | undefined;
    for (const d of descs) {
      if (d.type !== 'desc:import-object' && d.type !== 'desc:import-promise') continue;
      const entry = this.#importEntry(d);
      if (flush !== undefined) {
        // req: SES-FL-5 (counted with one obligation, no hold)
        this.#countObligation(entry);
        responseEntry = entry;
      } else if (entry.pos !== 0) {
        // req: SES-IMP-3
        entry.wire++;
        entry.held = true;
        entry.node.appReleased = false;
      }
    }
    let listener: ImportEntry | undefined;
    if (op.resolveMe !== false) {
      listener = this.#importEntry(op.resolveMe);
      this.#countObligation(listener);
    }
    const args = this.#incoming(op.args);
    let answer: Node | undefined;
    if (op.answerPos !== false || listener !== undefined) {
      answer = this.vat.newNode('promise');
      if (op.answerPos !== false) this.#answers.set(op.answerPos, answer);
      if (listener !== undefined) answer.waiters.push({ kind: 'listener', session: this, entry: listener });
    }
    this.vat.route({ args, answer, receivedOn: this, flushResponse: responseEntry }, to);
  }

  // req: SES-VAL-2, SES-HOOK-2
  #incoming(args: SyrupList): ValueList {
    const markers = new Map<object, Descriptor>();
    const mapped = mapDescriptors(args, (d) => {
      const m = record(MARK, []);
      markers.set(m, d);
      return m;
    }, { maxDepth: MAX_VALUE_DEPTH });
    const out = mapValue<Value>(mapped, (c) => c.v, buildValue, (x) => {
      if (typeof x !== 'object') return undefined;
      const d = markers.get(x);
      return d === undefined ? undefined : this.#fromDesc(d);
    });
    return asList(out);
  }

  #fromDesc(d: Descriptor): Value {
    switch (d.type) {
      case 'desc:import-object':
      case 'desc:import-promise':
        return this.#importEntry(d).node.ref;
      case 'desc:export': {
        if (d.position === 0) return this.bootstrapObject.ref;
        const x = this.#exportsByPos.get(d.position);
        return x === undefined ? this.bootstrapObject.ref : x.node.ref;
      }
      case 'desc:answer': {
        const a = this.#answers.get(d.position);
        return a === undefined ? this.bootstrapObject.ref : a.ref;
      }
      default: {
        const hook = this.vat.options.importHook;
        const v = hook === undefined ? undefined : hook(d, this.facade);
        return v === undefined ? d : copyValue(v);
      }
    }
  }

  // req: SES-LSN-1, SES-LSN-2
  #onListen(op: OpListen): void {
    const to = this.#target(op.to);
    if (typeof to === 'string') return this.fault(to);
    const f = this.#checkImport(op.resolver, new Map());
    if (f !== undefined) return this.fault(f);
    const entry = this.#importEntry(op.resolver);
    this.#countObligation(entry);
    this.vat.notify(this, entry, to, false);
  }

  // req: SES-ERR-4
  #onUnsupported(receiver: TargetDesc, n: number): void {
    const to = this.#target(receiver);
    if (typeof to === 'string') return this.fault(to);
    if (this.#answers.has(n)) return this.fault('ANSWER_IN_USE');
    const p = this.vat.newNode('promise');
    p.status = 'broken';
    p.outcome = err('unsupported operation');
    this.#answers.set(n, p);
  }

  // req: SES-GC-5, SES-GC-6
  #onGcExports(op: OpGcExports): void {
    const remaining = new Map<number, number>();
    const n = op.exportPositions.length;
    for (let i = 0; i < n; i++) {
      const k = op.exportPositions[i]!;
      const delta = op.wireDeltas[i] ?? 0;
      if (k === 0) continue;
      const ex = this.#exportsByPos.get(k);
      if (ex === undefined) return this.fault('GC_UNKNOWN_EXPORT');
      const rem = remaining.get(k) ?? ex.count;
      if (delta > rem) return this.fault('GC_DELTA');
      remaining.set(k, rem - delta);
    }
    for (let i = 0; i < n; i++) {
      const k = op.exportPositions[i]!;
      if (k === 0) continue;
      const ex = this.#exportsByPos.get(k);
      if (ex === undefined) continue;
      ex.count -= op.wireDeltas[i] ?? 0;
      if (ex.count <= 0) {
        this.#exportsByPos.delete(k);
        this.#exportPosOf.delete(ex.node);
      }
    }
  }

  // req: SES-GC-7, SES-DLV-3
  #onGcAnswers(op: OpGcAnswers): void {
    const seen = new Set<number>();
    for (const n of op.answerPositions) {
      if (!this.#answers.has(n) || seen.has(n)) return this.fault('GC_UNKNOWN_ANSWER');
      seen.add(n);
    }
    for (const n of op.answerPositions) this.#answers.delete(n);
  }

  // req: SES-FL-3
  #onFlush(op: OpFlush): void {
    const to = this.#target(op.to);
    if (typeof to === 'string') return this.fault(to);
    const p = to.promiseOf;
    if (to.type !== 'resolver' || p === undefined) return this.fault('FLUSH_NOT_RESOLVER');
    const f = this.#checkImport(op.confirm, new Map());
    if (f !== undefined) return this.fault(f);
    const entry = this.#importEntry(op.confirm);
    this.#countObligation(entry);
    this.vat.enqueueTurn(() => { this.#flushTurn(p, entry); });
  }

  // req: SES-FL-3, SES-FL-4, SES-FL-6
  #flushTurn(p: Node, confirm: ImportEntry): void {
    // req: SES-TURN-2
    if (this.state === 'ended') return;
    const f = this.vat.newNode('promise');
    f.flushOf = this;
    this.endables.push(f);
    const r2 = this.vat.newNode('resolver');
    r2.promiseOf = f;
    this.vat.runSeq([
      () => { this.vat.doResolve(p, fulfilled(f.ref)); },
      () => { this.vat.notify(this, confirm, r2, false); },
    ]);
  }

  // ---------- Ending ----------

  // req: SES-ERR-2
  fault(code: string): void {
    this.emit({ type: 'op:abort', reason: code });
    this.endSession(code);
  }

  // req: SES-END-2
  abort(reason: string): void {
    if (this.state === 'ended') return;
    this.emit({ type: 'op:abort', reason });
    this.endSession(reason);
  }

  // req: SES-END-1, SES-END-3, SES-END-4
  endSession(reason: string): void {
    if (this.state === 'ended') return;
    this.state = 'ended';
    this.endReason = reason;
    const why = err(reason);
    const steps: (() => void)[] = [];
    for (const n of this.endables) {
      steps.push(() => {
        if (n.status !== 'pending' || (n.type === 'question' && n.appReleased)) return;
        this.vat.doResolve(n, broken(why));
      });
    }
    steps.push(() => { this.options.onEnd?.(reason); });
    this.vat.runSeq(steps);
  }

  // req: SES-API-3
  bootstrap(): Ref {
    if (this.state === 'handshaking') throw new SessionError('NOT_ESTABLISHED', 'session not established');
    if (this.state === 'ended') throw new SessionError('ENDED', 'session ended');
    return this.bootstrapImport.ref;
  }
}

/** Exactly `symbol('fulfill')` and one import descriptor (SES-FL-5). */
function isFlushResponse(args: SyrupList, descs: readonly Descriptor[]): boolean {
  if (args.length !== 2 || descs.length !== 1) return false;
  const first = args[0];
  const second: SyrupValue | undefined = args[1];
  const d = descs[0];
  if (first === undefined || second === undefined || d === undefined) return false;
  if (!isSymbol(first, 'fulfill') || !isRecord(second)) return false;
  if (!isSymbol(second.label, 'desc:import-object') && !isSymbol(second.label, 'desc:import-promise')) return false;
  return d.type === 'desc:import-object' || d.type === 'desc:import-promise';
}

class SessionFacade implements Session {
  readonly #c: SessionCore;
  constructor(core: SessionCore) {
    this.#c = core;
  }
  get state(): SessionState {
    return this.#c.state;
  }
  get sessionId(): Uint8Array | undefined {
    return this.#c.sessionId;
  }
  get peerPublicKey(): Uint8Array | undefined {
    return this.#c.peerPublicKey;
  }
  get peerLocation(): PeerLocator | undefined {
    return this.#c.peerLocation;
  }
  get endReason(): string | undefined {
    return this.#c.endReason;
  }
  receive(op: Op): void {
    this.#c.receive(op);
  }
  // req: SES-ERR-1
  receiveInvalid(_error: unknown): void {
    if (this.#c.state === 'ended') return;
    this.#c.fault('INVALID_MESSAGE');
  }
  abort(reason: string): void {
    this.#c.abort(reason);
  }
  disconnected(): void {
    this.#c.endSession('disconnected');
  }
  bootstrap(): Ref {
    return this.#c.bootstrap();
  }
}
