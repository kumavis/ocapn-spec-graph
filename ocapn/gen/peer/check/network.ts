// A seeded scheduler over the network of a Harness (spec/nodes/peer.md, "Message order"): at each
// step one event is drawn at random among those that can happen — a peer running the first of its
// queued turns, one half-connection delivering its next item, a pending dial being served (its
// `opened`, then the other peer's `accept`), the application sending its next message — until none
// can. Every peer's turns run in the order queued; every half-connection is FIFO.
import type { Harness } from './harness.ts';
import type { Session } from '../../session/index.ts';
import type { Connection } from '../index.ts';

/** mulberry32: a deterministic PRNG with values in [0, 1). */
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

export type Rand = () => number;
export const below = (r: Rand, n: number): number => Math.floor(r() * n);
export function choose<T>(r: Rand, xs: readonly T[]): T {
  const x = xs[below(r, xs.length)];
  if (x === undefined) throw new Error('choose: empty');
  return x;
}

/** One application's sends, made in order, one per event. */
export type AppQueue = (() => void)[];

/** The events that can happen now, as thunks. */
export function enabled(h: Harness, apps: readonly AppQueue[]): (() => void)[] {
  const ev: (() => void)[] = [];
  for (const name of Object.keys(h.P)) {
    const q = h.TURNS[name];
    if (q !== undefined && q.length > 0) ev.push(() => { q.shift()!(); });
  }
  for (const w of h.WIRES) {
    if (w.q.length > 0 && w.target !== undefined) ev.push(() => { h.deliverOne(w); });
  }
  for (const d of h.DIALS) {
    if (h.P[d.peer.designator] !== undefined) ev.push(() => { h.connect(h.DIALS.indexOf(d)); });
  }
  for (const a of apps) {
    if (a.length > 0) ev.push(() => { a.shift()!(); });
  }
  return ev;
}

/** Runs random events until none can happen; calls `after` after each. Returns the number of events.
 *  Throws when more than `max` events happen (a run that does not end). */
export function runRandom(h: Harness, r: Rand, apps: readonly AppQueue[], after?: () => void, max = 20000): number {
  let n = 0;
  for (;;) {
    const ev = enabled(h, apps);
    if (ev.length === 0) return n;
    choose(r, ev)();
    after?.();
    n += 1;
    if (n > max) throw new Error('runRandom: the run does not end');
  }
}

/** Every Connection the harness knows of: the dialled ones and the accepted ones. */
export function connections(h: Harness): Connection[] {
  const cs: Connection[] = h.DIALLED.map((d) => d.conn);
  for (const s of h.SERVED) cs.push(s.accepted);
  return cs;
}

/** Tracks every session seen on the harness's connections and whether it was ever established. */
export class SessionWatch {
  readonly everEstablished = new Set<Session>();
  readonly seen = new Set<Session>();
  readonly h: Harness;
  constructor(h: Harness) { this.h = h; }
  look(): void {
    for (const c of connections(this.h)) {
      const s = c.session;
      if (s === undefined) continue;
      this.seen.add(s);
      if (s.state === 'established') this.everEstablished.add(s);
    }
  }
}

/** PEER-CONN-5 on a whole transcript: per link, at most one close() and no send after it. */
export function linkDiscipline(h: Harness): string | undefined {
  const closed = new Set<string>();
  for (const [label, item] of h.OUT) {
    if (closed.has(label)) return `${label}: ${item === 'close' ? 'a second close()' : 'a send after close()'}`;
    if (item === 'close') closed.add(label);
  }
  return undefined;
}
