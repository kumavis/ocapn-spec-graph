// References and the engine's internal record behind each one.
import type { RefType, Value, ValueList, Handler, Settlement } from './types.ts';
import type { VatCore } from './vat.ts';
import type { SessionCore, ImportEntry } from './session.ts';

let makeRef!: (type: RefType, node: Node) => Ref;
let readNode!: (ref: Ref) => Node;

/** A reference; created only by a vat or its sessions (SES-API-4). */
export class Ref {
  readonly type: RefType;
  readonly #node: Node;
  private constructor(type: RefType, node: Node) {
    this.type = type;
    this.#node = node;
    Object.freeze(this);
  }
  static {
    makeRef = (type: RefType, node: Node): Ref => new Ref(type, node);
    readNode = (ref: Ref): Node => ref.#node;
  }
}

export function nodeOf(ref: Ref): Node {
  return readNode(ref);
}

/** A FIFO with O(1) push, shift and wholesale transfer to another queue. */
interface Cell<T> {
  readonly item: T;
  next: Cell<T> | undefined;
}
export class LinkedQueue<T> {
  #head: Cell<T> | undefined = undefined;
  #tail: Cell<T> | undefined = undefined;
  isEmpty(): boolean {
    return this.#head === undefined;
  }
  push(item: T): void {
    const cell: Cell<T> = { item, next: undefined };
    if (this.#tail === undefined) this.#head = cell;
    else this.#tail.next = cell;
    this.#tail = cell;
  }
  shift(): T | undefined {
    const cell = this.#head;
    if (cell === undefined) return undefined;
    this.#head = cell.next;
    if (this.#head === undefined) this.#tail = undefined;
    return cell.item;
  }
  /** Appends every item of this queue to `dst`, in order, and empties this one. O(1). */
  moveAllTo(dst: LinkedQueue<T>): void {
    if (this.#head === undefined || this.#tail === undefined) return;
    if (dst.#tail === undefined) dst.#head = this.#head;
    else dst.#tail.next = this.#head;
    dst.#tail = this.#tail;
    this.#head = undefined;
    this.#tail = undefined;
  }
}

export type Status = 'pending' | 'fulfilled' | 'broken';

/** A message: a frozen ValueList and an optional answer promise (SES-RTE-1). */
export interface Msg {
  readonly args: ValueList;
  readonly answer: Node | undefined;
  /** The session the message was received on, if any (SES-TURN-2). */
  readonly receivedOn: SessionCore | undefined;
  /** Set on a valid flush response (SES-FL-5): the Holder's new resolver entry. */
  readonly flushResponse: ImportEntry | undefined;
}

export type Waiter =
  | { readonly kind: 'listener'; readonly session: SessionCore; readonly entry: ImportEntry }
  | { readonly kind: 'callback'; readonly cb: (settlement: Settlement) => void };

/** A flush this vat sent, held by its confirmation resolver (SES-FL-1). */
export interface FlushRec {
  readonly session: SessionCore;
  readonly target: Node;
  outstanding: boolean;
}

export class Node {
  readonly id: number;
  readonly type: RefType;
  readonly vat: VatCore;
  /** The session of an import or question Ref (SES-API-4). */
  readonly session: SessionCore | undefined;
  readonly ref: Ref;
  // Promise-kind state ('promise', 'question', 'import-promise').
  status: Status = 'pending';
  /** The non-Ref fulfilment value, or the break reason. */
  outcome: Value | undefined = undefined;
  /** Fulfilled with a Ref: a Ref on the way to End (compressed, SES-NQ-1). */
  fwd: Node | undefined = undefined;
  readonly queue: LinkedQueue<Msg> | undefined;
  readonly waiters: LinkedQueue<Waiter> = new LinkedQueue();
  // 'object'
  handler: Handler | undefined = undefined;
  bootstrapOf: SessionCore | undefined = undefined;
  // 'resolver'
  promiseOf: Node | undefined = undefined;
  flush: FlushRec | undefined = undefined;
  // imports and questions
  entry: ImportEntry | undefined = undefined;
  appReleased = false;
  listened = false;
  answerPos = -1;
  answerLive = false;
  /** A 'promise' created by a flush turn of this session (SES-END-3). */
  flushOf: SessionCore | undefined = undefined;

  constructor(vat: VatCore, id: number, type: RefType, session: SessionCore | undefined) {
    this.id = id;
    this.type = type;
    this.vat = vat;
    this.session = session;
    this.queue = type === 'promise' ? new LinkedQueue<Msg>() : undefined;
    this.ref = makeRef(type, this);
  }
}
