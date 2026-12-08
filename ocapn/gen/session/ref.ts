/** References and the engine's per-reference state. */

import type { Value, ValueList, Handler } from './values.ts';

export type RefType = 'object' | 'promise' | 'resolver' | 'import-object' | 'import-promise' | 'question';

export type Settlement =
  | { readonly state: 'pending' }
  | { readonly state: 'fulfilled'; readonly value: Value }
  | { readonly state: 'broken'; readonly reason: Value };

/** A message routed inside the engine: its arguments and optional answer promise. */
export interface Message {
  readonly args: ValueList;
  readonly answer: RNode | undefined;
}

interface QItem {
  readonly msg: Message;
  next: QItem | undefined;
}

// req: SES-NQ-1
/** A FIFO of messages whose whole contents can be moved to another queue in O(1). */
export class MsgQueue {
  #head: QItem | undefined = undefined;
  #tail: QItem | undefined = undefined;

  get empty(): boolean {
    return this.#head === undefined;
  }

  push(msg: Message): void {
    const item: QItem = { msg, next: undefined };
    if (this.#tail === undefined) this.#head = item;
    else this.#tail.next = item;
    this.#tail = item;
  }

  shift(): Message | undefined {
    const item = this.#head;
    if (item === undefined) return undefined;
    this.#head = item.next;
    if (this.#head === undefined) this.#tail = undefined;
    return item.msg;
  }

  /** Moves every message of `other` to the end of this queue, in order. */
  takeAll(other: MsgQueue): void {
    if (other.#head === undefined) return;
    if (this.#tail === undefined) this.#head = other.#head;
    else this.#tail.next = other.#head;
    this.#tail = other.#tail;
    other.#head = undefined;
    other.#tail = undefined;
  }
}

/** An import entry (SES-IMP-1): one position, one kind, one Ref. */
export interface ImportEntry {
  readonly pos: number;
  readonly kind: 'import-object' | 'import-promise';
  readonly node: RNode;
  wireCount: number;
  held: boolean;
  obligations: number;
  live: boolean;
}

/** Something registered on a pending promise-kind Ref (SES-NOT-1, SES-SET-1). */
export type Waiter =
  | { readonly kind: 'listener'; readonly entry: ImportEntry }
  | { readonly kind: 'callback'; readonly fn: (settlement: Settlement) => void };

let construct: (type: RefType, node: RNode) => Ref;
let nodeOf: (ref: Ref) => RNode;

// req: SES-API-4
/** A reference. Created only by a Session; belongs to that Session. */
export class Ref {
  readonly type: RefType;
  readonly #node: RNode;
  private constructor(type: RefType, node: RNode) {
    this.type = type;
    this.#node = node;
  }
  static {
    construct = (type, node) => new Ref(type, node);
    nodeOf = (ref) => ref.#node;
  }
}

/** The node behind a Ref, or undefined for anything that is not a Ref. */
export function refNode(x: unknown): RNode | undefined {
  return x instanceof Ref ? nodeOf(x) : undefined;
}

export type Status = 'pending' | 'fulfilled' | 'broken';

/** Engine state of one Ref. Which fields matter depends on `type`. */
export class RNode {
  readonly ref: Ref;
  readonly owner: object;
  readonly type: RefType;
  /** promise kinds: resolution state (SES-PRM-1). */
  status: Status = 'pending';
  /** fulfilled with a non-Ref: the value; broken: the reason. */
  value: Value = false;
  /** fulfilled with a Ref: that Ref's node, shortened towards End (SES-PRM-4, SES-NQ-1). */
  next: RNode | undefined = undefined;
  /** 'promise' only: messages queued while pending. */
  queue = new MsgQueue();
  /** promise kinds: listeners and callbacks, in registration order. */
  waiters: Waiter[] = [];
  /** 'object': its behaviour. */
  handler: Handler | undefined = undefined;
  /** This session's bootstrap object. */
  bootstrap = false;
  /** 'resolver': the promise it resolves (SES-RSV-1). */
  target: RNode | undefined = undefined;
  /** Exported Refs: live export position and count (SES-EXP-1, SES-GC-5). */
  exportPos: number | undefined = undefined;
  exportCount = 0;
  /** Import Refs: their entry (SES-IMP-1). */
  entry: ImportEntry | undefined = undefined;
  /** Questions: answer position and whether it is live (SES-SND-2, SES-SND-3). */
  answerPos = -1;
  answerLive = false;
  /** Released by the application (SES-REL-1, SES-REL-2). */
  released = false;
  /** Import-promises: whether this session has sent `op:listen` on it (SES-SET-1). */
  listened = false;

  constructor(owner: object, type: RefType) {
    this.owner = owner;
    this.type = type;
    this.ref = construct(type, this);
  }

  get promiseKind(): boolean {
    return this.type === 'promise' || this.type === 'question' || this.type === 'import-promise';
  }
}
