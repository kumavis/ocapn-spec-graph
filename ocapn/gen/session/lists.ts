// A singly linked FIFO with O(1) push, shift and concatenation. Promise
// queues and waiter lists use it so that passing a whole queue on to another
// pending promise costs O(1), whatever its length (SES-NQ-1).

interface LNode<T> {
  readonly item: T;
  next: LNode<T> | undefined;
}

export class LinkedQ<T> {
  private head: LNode<T> | undefined = undefined;
  private tail: LNode<T> | undefined = undefined;

  get empty(): boolean {
    return this.head === undefined;
  }

  push(item: T): void {
    const node: LNode<T> = { item, next: undefined };
    if (this.tail === undefined) this.head = node;
    else this.tail.next = node;
    this.tail = node;
  }

  /** Removes and returns the first item; `undefined` when empty. */
  shift(): T | undefined {
    const h = this.head;
    if (h === undefined) return undefined;
    this.head = h.next;
    if (this.head === undefined) this.tail = undefined;
    return h.item;
  }

  /** Moves every item of `other`, in order, to the end of this queue; `other` becomes empty. */
  appendAll(other: LinkedQ<T>): void {
    if (other.head === undefined || other === this) return;
    if (this.tail === undefined) this.head = other.head;
    else this.tail.next = other.head;
    this.tail = other.tail;
    other.head = undefined;
    other.tail = undefined;
  }

  /** Moves every item to a new queue and returns it; this queue becomes empty. */
  takeAll(): LinkedQ<T> {
    const q = new LinkedQ<T>();
    q.appendAll(this);
    return q;
  }
}
