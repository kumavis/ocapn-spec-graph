/** The CapTP session engine: one connection, from handshake to abort. */

import {
  buildStartSession, verifyStartSession, collectDescriptors, mapDescriptors, descToSyrup,
} from '../messages/index.ts';
import type {
  Op, OpStartSession, OpDeliver, OpListen, OpGcExports, OpGcAnswers, Descriptor, TargetDesc, ImportDesc,
} from '../messages/index.ts';
import type { KeyPair } from '../crypto/index.ts';
import { publicId, sessionId as computeSessionId } from '../crypto/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import { samePeer } from '../locators/index.ts';
import { symbol, record, struct } from '../syrup/index.ts';
import type { SyrupValue } from '../syrup/index.ts';
import { SessionError } from './errors.ts';
import { Ref, RNode, MsgQueue, refNode } from './ref.ts';
import type { ImportEntry, Message, Settlement } from './ref.ts';
import { MAX_VALUE_DEPTH, walk, freezer, isHandoff, isList, isRecord } from './values.ts';
import type { Value, ValueList, Handler } from './values.ts';

/** A unit of work the engine hands to `enqueue`; the embedder calls it later (SES-TURN-1). */
export type Turn = () => void;

export interface SessionOptions {
  readonly keyPair: KeyPair;
  readonly location: PeerLocator;
  readonly output: (op: Op) => void;
  readonly enqueue: (turn: Turn) => void;
  readonly expectedPeer?: PeerLocator;
  readonly fetch?: (swissNum: Uint8Array) => Ref | undefined;
  readonly bootstrapMethods?: Handler;
  readonly onEnd?: (reason: string) => void;
}

export interface SendOptions {
  readonly answer?: boolean;
}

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
  makeObject(handler: Handler): Ref;
  makePromise(): { readonly promise: Ref; readonly resolver: Ref };
  resolve(resolver: Ref, value: Value): void;
  breakPromise(resolver: Ref, reason: Value): void;
  send(target: Ref, args: ValueList, options?: SendOptions): Ref | undefined;
  whenSettled(ref: Ref, callback: (settlement: Settlement) => void): void;
  settlement(ref: Ref): Settlement;
  release(ref: Ref): void;
}

// req: SES-OUT-2
const err = (s: string): Value => record(symbol('desc:error'), [s]);
// req: SES-OUT-2
const voidValue = (): Value => record(symbol('void'), []);

const FULFILL = symbol('fulfill');
const BREAK = symbol('break');
const FETCH = symbol('fetch');

/** Label of the placeholders that stand for received descriptors while they are converted. */
const MARK = Symbol('session descriptor placeholder');

type Outcome =
  | { readonly fulfilled: true; readonly value: Value }
  | { readonly fulfilled: false; readonly reason: Value };

/** A resolution being propagated: its queue, then its waiters (SES-PRM-1). */
interface Frame {
  readonly node: RNode;
  readonly queue: MsgQueue;
  readonly waiters: RNode['waiters'];
  wi: number;
}

/** A fault found while checking a received operation (SES-ERR-2). */
class Fault {
  readonly code: string;
  constructor(code: string) {
    this.code = code;
  }
}

function importKind(d: ImportDesc): 'import-object' | 'import-promise' {
  return d.type === 'desc:import-object' ? 'import-object' : 'import-promise';
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

class Engine implements Session {
  readonly #opts: SessionOptions;
  #state: SessionState = 'handshaking';
  #sessionId: Uint8Array | undefined = undefined;
  #peerPublicKey: Uint8Array | undefined = undefined;
  #peerLocation: PeerLocator | undefined = undefined;
  #endReason: string | undefined = undefined;

  /** Next export position (SES-EXP-1). */
  #exportCounter = 1;
  readonly #exports = new Map<number, RNode>();
  readonly #imports = new Map<number, ImportEntry>();
  /** Answers created by received operations, by live position (SES-DLV-3). */
  readonly #answers = new Map<number, RNode>();
  /** Next answer position of a question (SES-SND-2). */
  #questionCounter = 0;
  /** Questions and import-promises, in creation order (SES-END-3). */
  readonly #remotePromises: RNode[] = [];
  readonly #bootObject: RNode;
  readonly #import0: ImportEntry;

  readonly #stack: Frame[] = [];
  #driving = false;

  constructor(opts: SessionOptions) {
    this.#opts = opts;
    this.#bootObject = new RNode(this, 'object');
    this.#bootObject.bootstrap = true;
    const node0 = new RNode(this, 'import-object');
    // req: SES-IMP-1
    this.#import0 = { pos: 0, kind: 'import-object', node: node0, wireCount: 0, held: false, obligations: 0, live: true };
    node0.entry = this.#import0;
    this.#imports.set(0, this.#import0);
    // req: SES-API-1, SES-HS-1
    this.#emit(buildStartSession(opts.keyPair.privateKey, opts.location));
  }

  // ---------- Surface ----------

  // req: SES-API-2
  get state(): SessionState { return this.#state; }
  get sessionId(): Uint8Array | undefined { return this.#sessionId; }
  get peerPublicKey(): Uint8Array | undefined { return this.#peerPublicKey; }
  get peerLocation(): PeerLocator | undefined { return this.#peerLocation; }
  get endReason(): string | undefined { return this.#endReason; }

  // ---------- Output ----------

  // req: SES-OUT-1
  #emit(op: Op): void {
    this.#opts.output(op);
  }

  // req: SES-TURN-1
  #enqueue(fn: () => void): void {
    let ran = false;
    this.#opts.enqueue(() => {
      if (ran) return;
      ran = true;
      fn();
    });
  }

  // ---------- Receiving ----------

  receive(op: Op): void {
    // req: SES-END-5
    if (this.#state === 'ended') return;
    try {
      if (this.#state === 'handshaking') this.#receiveHandshaking(op);
      else this.#receiveEstablished(op);
    } catch (e) {
      if (e instanceof Fault) {
        this.#fault(e.code);
        return;
      }
      throw e;
    }
  }

  // req: SES-ERR-1
  receiveInvalid(_error: unknown): void {
    if (this.#state === 'ended') return;
    this.#fault('INVALID_MESSAGE');
  }

  // req: SES-ERR-2
  #fault(code: string): void {
    this.#emit({ type: 'op:abort', reason: code });
    this.#end(code);
  }

  // req: SES-HS-4
  #receiveHandshaking(op: Op): void {
    if (op.type === 'op:start-session') this.#handshake(op);
    else if (op.type === 'op:abort') this.#end(op.reason);
    else throw new Fault('NOT_STARTED');
  }

  // req: SES-HS-2
  #handshake(op: OpStartSession): void {
    let verified = false;
    try {
      verified = verifyStartSession(op);
    } catch {
      verified = false;
    }
    if (!verified) throw new Fault('BAD_SIGNATURE');
    const own = this.#opts.keyPair.publicKey;
    if (bytesEqual(op.sessionPubkey, own)) throw new Fault('SAME_KEY');
    const expected = this.#opts.expectedPeer;
    if (expected !== undefined) {
      let same = false;
      try {
        same = samePeer(op.acceptableLocation, expected);
      } catch {
        same = false;
      }
      if (!same) throw new Fault('WRONG_PEER');
    }
    // req: SES-HS-3
    this.#state = 'established';
    this.#peerPublicKey = op.sessionPubkey;
    this.#peerLocation = op.acceptableLocation;
    this.#sessionId = computeSessionId(publicId(own), publicId(op.sessionPubkey));
  }

  #receiveEstablished(op: Op): void {
    switch (op.type) {
      case 'op:start-session':
        // req: SES-HS-5
        throw new Fault('UNEXPECTED_START');
      case 'op:abort':
        // req: SES-END-1
        this.#end(op.reason);
        return;
      case 'op:deliver':
        this.#receiveDeliver(op);
        return;
      case 'op:listen':
        this.#receiveListen(op);
        return;
      case 'op:gc-exports':
        this.#receiveGcExports(op);
        return;
      case 'op:gc-answers':
        this.#receiveGcAnswers(op);
        return;
      case 'op:flush':
        // req: SES-ERR-4
        throw new Fault('UNSUPPORTED_FLUSH');
      case 'op:get':
      case 'op:index':
      case 'op:untag': {
        // req: SES-ERR-4
        this.#checkTarget(op.receiver);
        if (this.#answers.has(op.newAnswerPos)) throw new Fault('ANSWER_IN_USE');
        const p = new RNode(this, 'promise');
        this.#answers.set(op.newAnswerPos, p);
        this.#settle(p, { fulfilled: false, reason: err('unsupported operation') });
        return;
      }
    }
  }

  // req: SES-DLV-1
  /** The Ref a received target descriptor names, or a fault. */
  #checkTarget(d: TargetDesc): RNode {
    if (d.type === 'desc:export') {
      if (d.position === 0) return this.#bootObject;
      const n = this.#exports.get(d.position);
      if (n === undefined) throw new Fault('UNKNOWN_EXPORT');
      return n;
    }
    const a = this.#answers.get(d.position);
    if (a === undefined) throw new Fault('UNKNOWN_ANSWER');
    return a;
  }

  // req: SES-IMP-1
  #checkImport(d: ImportDesc, seen: Map<number, string>): void {
    const kind = importKind(d);
    const live = this.#imports.get(d.position);
    const expected = live !== undefined ? live.kind : seen.get(d.position);
    if (expected !== undefined && expected !== kind) throw new Fault('IMPORT_KIND');
    seen.set(d.position, kind);
  }

  // req: SES-IMP-1, SES-IMP-3
  /** Uses or creates the entry for an occurrence and counts it. */
  #countImport(d: ImportDesc, held: boolean): ImportEntry {
    let entry = this.#imports.get(d.position);
    if (entry === undefined) {
      // req: SES-IMP-2
      const kind = importKind(d);
      const node = new RNode(this, kind);
      const created: ImportEntry = { pos: d.position, kind, node, wireCount: 0, held: false, obligations: 0, live: true };
      node.entry = created;
      this.#imports.set(d.position, created);
      if (kind === 'import-promise') this.#remotePromises.push(node);
      entry = created;
    }
    // req: SES-GC-4
    if (entry.pos >= 1) {
      entry.wireCount += 1;
      if (held) entry.held = true;
      else entry.obligations += 1;
    }
    return entry;
  }

  #receiveDeliver(op: OpDeliver): void {
    // req: SES-DLV-1, SES-ERR-3
    const to = this.#checkTarget(op.to);
    let descs: readonly Descriptor[];
    try {
      descs = collectDescriptors(op.args, { maxDepth: MAX_VALUE_DEPTH });
    } catch {
      throw new Fault('INVALID_MESSAGE');
    }
    const seen = new Map<number, string>();
    for (const d of descs) {
      if (d.type === 'desc:export' || d.type === 'desc:answer') this.#checkTarget(d);
      else if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') this.#checkImport(d, seen);
    }
    if (op.answerPos !== false && this.#answers.has(op.answerPos)) throw new Fault('ANSWER_IN_USE');
    if (op.resolveMe !== false) this.#checkImport(op.resolveMe, seen);

    // req: SES-DLV-2
    for (const d of descs) {
      if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') this.#countImport(d, true);
    }
    const listener = op.resolveMe !== false ? this.#countImport(op.resolveMe, false) : undefined;
    const args = this.#incoming(op.args);
    let answer: RNode | undefined;
    if (op.answerPos !== false || listener !== undefined) {
      answer = new RNode(this, 'promise');
      // req: SES-DLV-3
      if (op.answerPos !== false) this.#answers.set(op.answerPos, answer);
      if (listener !== undefined) answer.waiters.push({ kind: 'listener', entry: listener });
    }
    this.#route(to, { args, answer });
  }

  // req: SES-VAL-2
  /** The ValueList made from received `args`, descriptors replaced by Refs. */
  #incoming(args: readonly SyrupValue[]): ValueList {
    const found: Descriptor[] = [];
    const mapped = mapDescriptors(args, (d, i) => {
      found[i] = d;
      return record(MARK, [BigInt(i)]);
    }, { maxDepth: MAX_VALUE_DEPTH });
    const b = freezer((x) => {
      if (isRecord(x) && x.label === MARK) {
        const idx = x.fields[0];
        const d = typeof idx === 'bigint' ? found[Number(idx)] : undefined;
        return d === undefined ? x : this.#descToValue(d);
      }
      return x;
    });
    b.special = (x) => isRecord(x) && x.label === MARK;
    const out = walk(mapped, b).value;
    return isList(out) ? out : Object.freeze([]);
  }

  #descToValue(d: Descriptor): Value {
    switch (d.type) {
      case 'desc:import-object':
      case 'desc:import-promise':
        return this.#imports.get(d.position)!.node.ref;
      case 'desc:export':
        return d.position === 0 ? this.#bootObject.ref : this.#exports.get(d.position)!.ref;
      case 'desc:answer':
        return this.#answers.get(d.position)!.ref;
      default:
        return d;
    }
  }

  // req: SES-LSN-1
  #receiveListen(op: OpListen): void {
    const to = this.#checkTarget(op.to);
    this.#checkImport(op.resolver, new Map());
    const entry = this.#countImport(op.resolver, false);
    // req: SES-LSN-2
    this.#notify(entry, to);
  }

  #receiveGcExports(op: OpGcExports): void {
    // req: SES-GC-6
    const remaining = new Map<number, number>();
    const n = Math.min(op.exportPositions.length, op.wireDeltas.length);
    for (let i = 0; i < n; i += 1) {
      const k = op.exportPositions[i]!;
      const delta = op.wireDeltas[i]!;
      if (k === 0) continue;
      const node = this.#exports.get(k);
      if (node === undefined) throw new Fault('GC_UNKNOWN_EXPORT');
      const left = remaining.get(k) ?? node.exportCount;
      if (delta > left) throw new Fault('GC_DELTA');
      remaining.set(k, left - delta);
    }
    // req: SES-GC-5
    for (let i = 0; i < n; i += 1) {
      const k = op.exportPositions[i]!;
      if (k === 0) continue;
      const node = this.#exports.get(k)!;
      node.exportCount -= op.wireDeltas[i]!;
      if (node.exportCount === 0) {
        this.#exports.delete(k);
        node.exportPos = undefined;
      }
    }
  }

  // req: SES-GC-7
  #receiveGcAnswers(op: OpGcAnswers): void {
    const seen = new Set<number>();
    for (const n of op.answerPositions) {
      if (!this.#answers.has(n) || seen.has(n)) throw new Fault('GC_UNKNOWN_ANSWER');
      seen.add(n);
    }
    for (const n of op.answerPositions) this.#answers.delete(n);
  }

  // ---------- Promises ----------

  // req: SES-PRM-4, SES-NQ-1
  /** End(r), shortening the chain it follows. */
  #endOf(n: RNode): RNode {
    let cur = n;
    while (cur.status === 'fulfilled' && cur.next !== undefined) cur = cur.next;
    let x = n;
    while (x !== cur && x.next !== undefined) {
      const nx = x.next;
      x.next = cur;
      x = nx;
    }
    return cur;
  }

  // req: SES-PRM-1, SES-PRM-3
  #settle(p: RNode, outcome: Outcome): void {
    if (p.status !== 'pending') return;
    if (outcome.fulfilled) {
      const target = refNode(outcome.value);
      if (target !== undefined) {
        if (this.#endOf(target) === p) {
          p.status = 'broken';
          p.value = err('promise cycle');
        } else {
          p.status = 'fulfilled';
          p.next = target;
        }
      } else {
        p.status = 'fulfilled';
        p.value = outcome.value;
      }
    } else {
      p.status = 'broken';
      p.value = outcome.reason;
    }
    const frame: Frame = { node: p, queue: p.queue, waiters: p.waiters, wi: 0 };
    p.queue = new MsgQueue();
    p.waiters = [];
    this.#stack.push(frame);
    if (!this.#driving) this.#drive();
  }

  // req: SES-NQ-2
  /** Propagates resolutions depth-first with an explicit stack. */
  #drive(): void {
    this.#driving = true;
    try {
      while (this.#stack.length > 0) {
        const f = this.#stack[this.#stack.length - 1]!;
        const p = f.node;
        if (!f.queue.empty) {
          // req: SES-PRM-1, SES-PRM-2
          if (p.status === 'fulfilled' && p.next !== undefined) {
            const e = this.#endOf(p.next);
            if (e.type === 'promise' && e.status === 'pending') {
              // req: SES-NQ-1
              // Routing to a pending promise only queues, so the rest of the
              // queue goes there at once, in order.
              e.queue.takeAll(f.queue);
            } else {
              this.#route(e, f.queue.shift()!);
            }
          } else {
            const msg = f.queue.shift()!;
            if (p.status === 'fulfilled') this.#breakAnswer(msg.answer, err('not a reference'));
            else this.#breakAnswer(msg.answer, p.value);
          }
        } else if (f.wi < f.waiters.length) {
          const w = f.waiters[f.wi]!;
          f.wi += 1;
          if (w.kind === 'listener') this.#notify(w.entry, p);
          else this.#applySettled(p, w.fn);
        } else {
          this.#stack.pop();
        }
      }
    } finally {
      this.#driving = false;
    }
  }

  #breakAnswer(answer: RNode | undefined, reason: Value): void {
    if (answer !== undefined) this.#settle(answer, { fulfilled: false, reason });
  }

  /** A remote target: an import-object, or a pending question or import-promise (SES-RTE-1). */
  #isRemote(e: RNode): boolean {
    if (e.type === 'import-object') return true;
    return (e.type === 'question' || e.type === 'import-promise') && e.status === 'pending';
  }

  // req: SES-RTE-1
  #route(r: RNode, msg: Message): void {
    const e = this.#endOf(r);
    if (e.type === 'object' || e.type === 'resolver') {
      this.#enqueue(() => this.#deliverTurn(e, msg));
      return;
    }
    if (e.type === 'promise' && e.status === 'pending') {
      e.queue.push(msg);
      return;
    }
    if (e.promiseKind && e.status === 'broken') {
      // req: SES-PRM-2
      this.#breakAnswer(msg.answer, e.value);
      return;
    }
    if (e.promiseKind && e.status === 'fulfilled') {
      this.#breakAnswer(msg.answer, err('not a reference'));
      return;
    }
    if (this.#state === 'ended') {
      this.#breakAnswer(msg.answer, err(this.#endReason ?? ''));
      return;
    }
    if (!this.#refPassable(e)) {
      this.#breakAnswer(msg.answer, err('released reference'));
      return;
    }
    if (!this.#passable(msg.args)) {
      this.#breakAnswer(msg.answer, err('unpassable value'));
      return;
    }
    // req: SES-RTE-2
    if (msg.answer === undefined) {
      this.#emit({ type: 'op:deliver', to: this.#targetDesc(e), args: this.#outgoingList(msg.args), answerPos: false, resolveMe: false });
      return;
    }
    const q = this.#question(e, msg.args);
    this.#settle(msg.answer, { fulfilled: true, value: q.ref });
  }

  // req: SES-SND-2, SES-SND-3
  /** Creates a question on the remote target e and emits its `op:deliver`. */
  #question(e: RNode, args: ValueList): RNode {
    const n = this.#questionCounter;
    this.#questionCounter += 1;
    const q = new RNode(this, 'question');
    q.answerPos = n;
    q.answerLive = true;
    this.#remotePromises.push(q);
    const resolver = new RNode(this, 'resolver');
    resolver.target = q;
    const to = this.#targetDesc(e);
    const sargs = this.#outgoingList(args);
    const pos = this.#exportOf(resolver);
    this.#emit({ type: 'op:deliver', to, args: sargs, answerPos: n, resolveMe: { type: 'desc:import-object', position: pos } });
    return q;
  }

  // ---------- Turns ----------

  // req: SES-TURN-2
  #deliverTurn(e: RNode, msg: Message): void {
    if (this.#state === 'ended') return;
    if (e.bootstrap) this.#bootstrapTurn(msg);
    else if (e.type === 'resolver') this.#resolverTurn(e, msg);
    else if (e.handler !== undefined) this.#callHandler(e.handler, msg);
  }

  // req: SES-OBJ-1, SES-OBJ-2
  #callHandler(handler: Handler, msg: Message): void {
    let result: Value;
    try {
      result = handler(msg.args);
    } catch {
      this.#breakAnswer(msg.answer, err('handler failed'));
      return;
    }
    if (msg.answer === undefined) return;
    this.#fulfillWithResult(msg.answer, result);
  }

  // req: SES-VAL-4
  #fulfillWithResult(answer: RNode, result: Value): void {
    let foreign = false;
    const { value, depth } = walk(result, freezer((x) => {
      const n = refNode(x);
      if (n !== undefined && n.owner !== this) foreign = true;
      return x;
    }));
    if (foreign || depth > MAX_VALUE_DEPTH) this.#breakAnswer(answer, err('unpassable value'));
    else this.#settle(answer, { fulfilled: true, value });
  }

  // req: SES-BOOT-1, SES-BOOT-2
  #bootstrapTurn(msg: Message): void {
    const a = msg.args;
    if (a.length >= 1 && a[0] === FETCH) {
      const swiss = a[1];
      if (a.length !== 2 || !(swiss instanceof Uint8Array)) {
        this.#breakAnswer(msg.answer, err('bad fetch arguments'));
        return;
      }
      let found: Ref | undefined;
      try {
        const fetch = this.#opts.fetch;
        found = fetch === undefined ? undefined : fetch(swiss);
      } catch {
        // req: SES-OBJ-2
        this.#breakAnswer(msg.answer, err('handler failed'));
        return;
      }
      if (!(found instanceof Ref)) {
        this.#breakAnswer(msg.answer, err('unknown swiss number'));
        return;
      }
      if (msg.answer !== undefined) this.#fulfillWithResult(msg.answer, found);
      return;
    }
    const methods = this.#opts.bootstrapMethods;
    if (methods !== undefined) this.#callHandler(methods, msg);
    else this.#breakAnswer(msg.answer, err('unknown bootstrap method'));
  }

  // req: SES-RSV-1
  #resolverTurn(e: RNode, msg: Message): void {
    const a = msg.args;
    if (a.length === 2 && (a[0] === FULFILL || a[0] === BREAK)) {
      const x = a[1]!;
      if (e.target !== undefined) {
        this.#settle(e.target, a[0] === FULFILL ? { fulfilled: true, value: x } : { fulfilled: false, reason: x });
      }
      if (msg.answer !== undefined) this.#settle(msg.answer, { fulfilled: true, value: voidValue() });
      return;
    }
    this.#breakAnswer(msg.answer, err('bad resolver message'));
  }

  // ---------- Notification and settlement ----------

  // req: SES-NOT-1
  #notify(entry: ImportEntry, r: RNode): void {
    if (this.#state !== 'established') return;
    const e = this.#endOf(r);
    if (e.type === 'promise' && e.status === 'pending') {
      e.waiters.push({ kind: 'listener', entry });
      return;
    }
    let v: ValueList;
    if (e.promiseKind && e.status === 'broken') v = Object.freeze([BREAK, e.value]);
    else if (e.promiseKind && e.status === 'fulfilled') v = Object.freeze([FULFILL, e.value]);
    else v = Object.freeze([FULFILL, e.ref]);
    if (!this.#passable(v)) v = Object.freeze([BREAK, err('unpassable value')]);
    this.#emit({
      type: 'op:deliver',
      to: { type: 'desc:export', position: entry.pos },
      args: this.#outgoingList(v),
      answerPos: false,
      resolveMe: false,
    });
    if (entry.pos >= 1) {
      entry.obligations -= 1;
      // req: SES-GC-2
      this.#collect(entry);
    }
  }

  // req: SES-SET-1
  #applySettled(r: RNode, fn: (settlement: Settlement) => void): void {
    const e = this.#endOf(r);
    if (e.promiseKind && e.status === 'pending') {
      if (e.type === 'import-promise' && !e.listened && this.#state === 'established'
        && e.entry !== undefined && e.entry.live) {
        e.listened = true;
        const resolver = new RNode(this, 'resolver');
        resolver.target = e;
        const pos = this.#exportOf(resolver);
        this.#emit({
          type: 'op:listen',
          to: { type: 'desc:export', position: e.entry.pos },
          resolver: { type: 'desc:import-object', position: pos },
          wantsPartial: false,
        });
      }
      e.waiters.push({ kind: 'callback', fn });
      return;
    }
    // req: SES-END-4
    this.#enqueue(() => fn(this.#settlementOf(r)));
  }

  // req: SES-SET-2
  #settlementOf(r: RNode): Settlement {
    const e = this.#endOf(r);
    if (e.promiseKind) {
      if (e.status === 'broken') return Object.freeze({ state: 'broken', reason: e.value });
      if (e.status === 'fulfilled') return Object.freeze({ state: 'fulfilled', value: e.value });
      return Object.freeze({ state: 'pending' });
    }
    return Object.freeze({ state: 'fulfilled', value: e.ref });
  }

  // ---------- Garbage collection ----------

  // req: SES-GC-1, SES-GC-3
  #collect(entry: ImportEntry): void {
    if (this.#state === 'ended') return;
    if (entry.pos < 1 || !entry.live || entry.held || entry.obligations > 0) return;
    entry.live = false;
    this.#imports.delete(entry.pos);
    this.#emit({ type: 'op:gc-exports', exportPositions: [entry.pos], wireDeltas: [entry.wireCount] });
  }

  // ---------- Outgoing values ----------

  // req: SES-EXP-3
  #refPassable(n: RNode): boolean {
    if (n.entry !== undefined) return n.entry.live;
    if (n.type === 'question') return n.answerLive;
    return true;
  }

  // req: SES-EXP-3
  #passable(v: Value): boolean {
    let ok = true;
    walk(v, {
      leaf: (x) => {
        const n = refNode(x);
        if (n !== undefined && !this.#refPassable(n)) ok = false;
        return 0;
      },
      list: () => 0,
      struct: () => 0,
      record: () => 0,
    });
    return ok;
  }

  // req: SES-EXP-1
  #exportOf(n: RNode): number {
    if (n.bootstrap) return 0;
    let pos = n.exportPos;
    if (pos === undefined) {
      pos = this.#exportCounter;
      this.#exportCounter += 1;
      n.exportPos = pos;
      this.#exports.set(pos, n);
    }
    n.exportCount += 1;
    return pos;
  }

  // req: SES-EXP-2
  #targetDesc(e: RNode): TargetDesc {
    if (e.type === 'question') return { type: 'desc:answer', position: e.answerPos };
    return { type: 'desc:export', position: e.entry!.pos };
  }

  // req: SES-EXP-1, SES-EXP-2
  #refDesc(n: RNode): Descriptor {
    switch (n.type) {
      case 'object':
      case 'resolver':
        return { type: 'desc:import-object', position: this.#exportOf(n) };
      case 'promise':
        return { type: 'desc:import-promise', position: this.#exportOf(n) };
      default:
        return this.#targetDesc(n);
    }
  }

  // req: SES-VAL-3
  /** The Syrup list emitted for a passable ValueList. */
  #outgoingList(v: ValueList): readonly SyrupValue[] {
    const out = walk<SyrupValue>(v, {
      leaf: (x) => {
        const n = refNode(x);
        if (n !== undefined) return descToSyrup(this.#refDesc(n));
        if (isHandoff(x)) return descToSyrup(x);
        if (typeof x === 'object' && !(x instanceof Uint8Array)) return false;
        return x;
      },
      list: (items) => Object.freeze(items),
      struct: (entries) => struct(entries),
      record: (label, fields) => record(label, fields),
    }).value;
    return Array.isArray(out) ? out : [];
  }

  // ---------- Application side ----------

  // req: SES-API-3
  #checkState(): void {
    if (this.#state === 'handshaking') throw new SessionError('NOT_ESTABLISHED', 'the session is not established');
    if (this.#state === 'ended') throw new SessionError('ENDED', 'the session has ended');
  }

  // req: SES-API-4, SES-API-7
  #ownNode(r: Ref): RNode {
    const n = refNode(r);
    if (n === undefined || n.owner !== this) throw new SessionError('FOREIGN_REF', 'a Ref of another session');
    return n;
  }

  // req: SES-API-7
  #checkRef(r: Ref): RNode {
    const n = this.#ownNode(r);
    if (n.released) throw new SessionError('RELEASED', 'a released Ref');
    return n;
  }

  // req: SES-API-7
  /** Checks a Value argument and returns a deeply frozen copy of it. */
  #checkValue(v: Value): Value {
    const { value, depth } = walk(v, freezer((x) => {
      const n = refNode(x);
      if (n !== undefined) {
        if (n.owner !== this) throw new SessionError('FOREIGN_REF', 'a Ref of another session in a value');
        if (n.released) throw new SessionError('RELEASED', 'a released Ref in a value');
      }
      return x;
    }));
    if (depth > MAX_VALUE_DEPTH) throw new SessionError('TOO_DEEP', 'the value is nested too deeply');
    return value;
  }

  bootstrap(): Ref {
    this.#checkState();
    return this.#import0.node.ref;
  }

  // req: SES-API-6
  makeObject(handler: Handler): Ref {
    const n = new RNode(this, 'object');
    n.handler = handler;
    return n.ref;
  }

  // req: SES-API-6
  makePromise(): { readonly promise: Ref; readonly resolver: Ref } {
    const p = new RNode(this, 'promise');
    const r = new RNode(this, 'resolver');
    r.target = p;
    return Object.freeze({ promise: p.ref, resolver: r.ref });
  }

  // req: SES-RSV-1
  #resolverOf(resolver: Ref): RNode {
    const n = this.#checkRef(resolver);
    if (n.type !== 'resolver') throw new SessionError('NOT_RESOLVER', 'not a resolver');
    return n;
  }

  resolve(resolver: Ref, value: Value): void {
    const n = this.#resolverOf(resolver);
    const v = this.#checkValue(value);
    if (n.target !== undefined) this.#settle(n.target, { fulfilled: true, value: v });
  }

  breakPromise(resolver: Ref, reason: Value): void {
    const n = this.#resolverOf(resolver);
    const v = this.#checkValue(reason);
    if (n.target !== undefined) this.#settle(n.target, { fulfilled: false, reason: v });
  }

  // req: SES-SND-1, SES-SND-2
  send(target: Ref, args: ValueList, options?: SendOptions): Ref | undefined {
    this.#checkState();
    const t = this.#checkRef(target);
    const copy = this.#checkValue(args);
    const list: ValueList = isList(copy) ? copy : Object.freeze([]);
    if (options?.answer !== true) {
      this.#route(t, { args: list, answer: undefined });
      return undefined;
    }
    const e = this.#endOf(t);
    if (this.#isRemote(e) && this.#refPassable(e) && this.#passable(list)) return this.#question(e, list).ref;
    const p = new RNode(this, 'promise');
    this.#route(t, { args: list, answer: p });
    return p.ref;
  }

  whenSettled(ref: Ref, callback: (settlement: Settlement) => void): void {
    const n = this.#checkRef(ref);
    this.#applySettled(n, callback);
  }

  settlement(ref: Ref): Settlement {
    return this.#settlementOf(this.#checkRef(ref));
  }

  release(ref: Ref): void {
    const n = this.#ownNode(ref);
    if (n.released) return;
    if (n.type === 'import-object' || n.type === 'import-promise') {
      // req: SES-REL-1, SES-GC-4
      const entry = n.entry;
      if (entry === undefined || entry.pos === 0) return;
      n.released = true;
      if (entry.live && entry.node === n) {
        entry.held = false;
        this.#collect(entry);
      }
      return;
    }
    if (n.type === 'question') {
      // req: SES-REL-2
      n.released = true;
      if (n.answerLive) {
        n.answerLive = false;
        if (this.#state === 'established') this.#emit({ type: 'op:gc-answers', answerPositions: [n.answerPos] });
      }
    }
  }

  // ---------- Ending ----------

  // req: SES-END-2
  abort(reason: string): void {
    if (this.#state === 'ended') return;
    this.#emit({ type: 'op:abort', reason });
    this.#end(reason);
  }

  // req: SES-END-1
  disconnected(): void {
    if (this.#state === 'ended') return;
    this.#end('disconnected');
  }

  // req: SES-END-1, SES-END-3
  #end(reason: string): void {
    if (this.#state === 'ended') return;
    this.#state = 'ended';
    this.#endReason = reason;
    for (const n of this.#remotePromises) {
      if (n.status === 'pending' && (n.type === 'import-promise' || !n.released)) {
        this.#settle(n, { fulfilled: false, reason: err(reason) });
      }
    }
    const onEnd = this.#opts.onEnd;
    if (onEnd !== undefined) onEnd(reason);
  }
}

// req: SES-API-1
export function createSession(options: SessionOptions): Session {
  return new Engine(options);
}
