// Helper, not a check: the vector harness extended with a trace of every call the peers make
// to the embedder (PEER-DET-1), a deterministic PRNG, and a scheduler that picks the next
// event of a network at random (PEER-ORD-1).
import assert from 'node:assert/strict';
import { sturdyRef } from '../../locators/index.ts';
import { encodeOp, decodeOp } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import { Ref as RefClass } from '../../session/index.ts';
import type { Ref, Settlement } from '../../session/index.ts';
import { createPeer } from '../index.ts';
import type { Peer, Link } from '../index.ts';
import { Scope, loc, bytes, drawn, toHex, CLOSE } from './vector-harness.ts';
import type { Wire } from './vector-harness.ts';

/** mulberry32: a small deterministic PRNG. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = (rnd: () => number, n: number): number => Math.floor(rnd() * n);

export class Net extends Scope {
  /** Every call a peer made to an embedder function, in order, as text. */
  readonly trace: string[] = [];
  /** The lengths each peer's random source was called with. */
  readonly randomCalls: Record<string, number[]> = {};
  /** Links on which close() was called, with the count of calls. */
  readonly closes = new Map<string, number>();
  /** Links on which send was called after close. */
  readonly sendAfterClose: string[] = [];

  constructor(factory: typeof createPeer = createPeer) {
    super();
    this.peerFactory = factory;
  }

  override mk(name: string, flush?: boolean): Peer {
    this.TURNS[name] = [];
    const turns = this.TURNS[name];
    const calls: number[] = [];
    this.randomCalls[name] = calls;
    let n = 0;
    this.P[name] = this.peerFactory({
      location: loc(name),
      random: (length) => {
        calls.push(length);
        n += 1;
        const b = drawn(name, n);
        this.trace.push(`${name} random ${length}`);
        this.NAMES.set(toHex(b), `#${name}${n}`);
        return b;
      },
      enqueue: (t) => { this.trace.push(`${name} enqueue`); turns.push(t); },
      dial: (peer, conn) => { this.trace.push(`${name} dial ${peer.designator}`); this.DIALS.push({ from: name, peer, conn }); },
      ...(flush === undefined ? {} : { flush }),
    });
    return this.P[name];
  }
  override linkOf(w: Wire): Link {
    return {
      send: (op: Op) => {
        this.trace.push(`${w.label} send ${this.show(op)}`);
        if (this.closes.has(w.label)) this.sendAfterClose.push(w.label);
        this.OUT.push([w.label, op]);
        if (!w.raw) w.q.push(decodeOp(encodeOp(op)));
      },
      close: () => {
        this.trace.push(`${w.label} close`);
        this.closes.set(w.label, (this.closes.get(w.label) ?? 0) + 1);
        this.OUT.push([w.label, CLOSE]);
        if (!w.closed && !w.raw) { w.closed = true; w.q.push(CLOSE); }
      },
    };
  }

  /** The import Ref `holder` gets by enlivening `owner`'s sturdyref `swiss`, after running everything. */
  presence(holder: string, owner: string, swiss: string): Ref {
    const p = this.P[holder]!.enliven(sturdyRef(loc(owner), bytes(swiss)));
    this.go();
    const s = this.P[holder]!.vat.settlement(p);
    assert.equal(s.state, 'fulfilled', `presence ${holder}->${owner}/${swiss}: ${this.show(s)}`);
    return fulfilledRef(s);
  }

  /** The events that can happen now (PEER-ORD-1's network), each as a thunk. */
  events(): (() => void)[] {
    const out: (() => void)[] = [];
    for (const name of Object.keys(this.P)) {
      const q = this.TURNS[name]!;
      if (q.length > 0) out.push(() => { q.shift()!(); });
    }
    for (const w of this.WIRES) if (!w.raw && w.q.length > 0) out.push(() => this.deliverOne(w));
    this.DIALS.forEach((d, i) => { if (this.P[d.peer.designator] !== undefined) out.push(() => this.connect(i)); });
    return out;
  }

  /** The settlement of `r` on peer `p`. */
  settle(p: string, r: Ref): Settlement { return this.P[p]!.vat.settlement(r); }
  /** The emitted items of wire `label`, shown. */
  wire(label: string): string[] { return this.OUT.filter(([l]) => l === label).map(([, op]) => (op === CLOSE ? 'close' : this.show(op))); }
}

export const isRef = (x: unknown): x is Ref => x instanceof RefClass;
export function fulfilledRef(s: Settlement): Ref {
  if (s.state === 'fulfilled' && isRef(s.value)) return s.value;
  throw new Error(`not fulfilled with a Ref: ${s.state}`);
}

/** A fixed 32-byte seed, as hex, for a hand-played peer named `name`. */
export function seedOf(name: string): string {
  return createHash('sha256').update(`seed:${name}`).digest('hex');
}
import { createHash } from 'node:crypto';
