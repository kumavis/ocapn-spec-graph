// A typed network of peers of this unit in one process (the node's "Message order" section and its
// vector harness): one FIFO queue per direction of each connection, each peer's turns run in the order
// queued, dials served by `opened` then the other peer's `accept`, and peers played by hand.
import type * as Unit from '../index.ts';
import type { Peer, Connection, Link } from '../index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { peerLocator } from '../../locators/index.ts';
import type { KeyPair, RandomSource } from '../../crypto/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import type { Op } from '../../messages/index.ts';
import { encodeOp, decodeOp, buildStartSession } from '../../messages/index.ts';
import type { Turn, Session } from '../../session/index.ts';
import { record, symbol } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { Rng } from './prng.ts';

export type UnitModule = typeof Unit;
export const CLOSE = 'close';
export type Item = Op | typeof CLOSE;

export const loc = (name: string): PeerLocator => peerLocator('tcp-testing-only', name);
export const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
export const toHex = (b: Uint8Array): string => Buffer.from(b).toString('hex');
export const sameBytes = (a: Uint8Array | undefined, b: Uint8Array | undefined): boolean =>
  a !== undefined && b !== undefined && toHex(a) === toHex(b);
export const err = (s: string): SyrupValue => record(symbol('desc:error'), [s]);

/** The bytes of the n-th draw (from 1) of the vector harness's random source of peer `name`. */
export function drawn(name: string, n: number): Uint8Array {
  const b = new Uint8Array(32);
  b[0] = name.charCodeAt(0);
  b[1] = n;
  return b;
}

/** A random source that records every call: the lengths asked and the bytes returned. */
export class RecordingRandom {
  readonly lengths: number[] = [];
  readonly draws: Uint8Array[] = [];
  readonly fn: RandomSource;
  constructor(next: (n: number) => Uint8Array) {
    this.fn = (length: number): Uint8Array => {
      this.lengths.push(length);
      const b = next(this.draws.length + 1);
      this.draws.push(Uint8Array.from(b));
      return b;
    };
  }
}

/** One direction of a connection: what one end sent, queued for the other end. */
export interface Half {
  readonly label: string;
  readonly from: string;
  readonly to: string;
  readonly raw: boolean;
  readonly q: Item[];
  target: Connection | undefined;
  /** Every operation passed to this end's Link.send, in order. */
  readonly sent: Op[];
  /** Number of Link.close calls. */
  closes: number;
  /** A send after close, or a second close: a violation of PEER-CONN-5 seen by the link. */
  violations: string[];
}

export interface DialRec { readonly from: string; readonly peer: PeerLocator; readonly conn: Connection; readonly seq: number }

export interface Emitted { readonly label: string; readonly item: Item }

export interface MkOptions {
  readonly flush?: boolean;
  readonly random?: RandomSource;
  readonly maxValueDepth?: number;
}

export class Net {
  readonly unit: UnitModule;
  readonly out: Emitted[] = [];
  readonly peers = new Map<string, Peer>();
  readonly turns = new Map<string, Turn[]>();
  /** Turns ever enqueued per peer. */
  readonly enqueued = new Map<string, number>();
  readonly ran = new Map<string, number>();
  /** Pending dials: given to `dial`, not yet served or refused. */
  readonly dials: DialRec[] = [];
  readonly allDials: DialRec[] = [];
  readonly wires: Half[] = [];
  /** Connections this harness knows: accepted ones and dialled ones. */
  readonly conns: { owner: string; conn: Connection; dialled: boolean }[] = [];
  /** Connections served by `connect`: the dialled end and the accepted end. */
  readonly pairs: { from: string; to: string; dialled: Connection; accepted: Connection }[] = [];
  private nwire = 0;
  private ndial = 0;

  constructor(unit: UnitModule) { this.unit = unit; }

  mk(name: string, o: MkOptions = {}): Peer {
    this.turns.set(name, []);
    this.enqueued.set(name, 0);
    this.ran.set(name, 0);
    let n = 0;
    const random: RandomSource = o.random ?? ((): Uint8Array => { n += 1; return drawn(name, n); });
    const p = this.unit.createPeer({
      location: loc(name),
      random,
      enqueue: (t: Turn): void => { this.turns.get(name)!.push(t); this.enqueued.set(name, this.enqueued.get(name)! + 1); },
      dial: (peer: PeerLocator, conn: Connection): void => {
        const d = { from: name, peer, conn, seq: this.ndial++ };
        this.dials.push(d);
        this.allDials.push(d);
        this.conns.push({ owner: name, conn, dialled: true });
      },
      ...(o.flush === undefined ? {} : { flush: o.flush }),
      ...(o.maxValueDepth === undefined ? {} : { maxValueDepth: o.maxValueDepth }),
    });
    this.peers.set(name, p);
    return p;
  }

  peer(name: string): Peer {
    const p = this.peers.get(name);
    if (p === undefined) throw new Error(`no peer ${name}`);
    return p;
  }

  half(from: string, to: string, raw = false): Half {
    const w: Half = { label: `${++this.nwire}:${from}>${to}`, from, to, raw, q: [], target: undefined, sent: [], closes: 0, violations: [] };
    this.wires.push(w);
    return w;
  }

  linkOf(w: Half): Link {
    return {
      send: (op: Op): void => {
        if (w.closes > 0) w.violations.push('send after close');
        w.sent.push(op);
        this.out.push({ label: w.label, item: op });
        if (!w.raw) w.q.push(decodeOp(encodeOp(op)));
      },
      close: (): void => {
        if (w.closes > 0) w.violations.push('second close');
        w.closes += 1;
        this.out.push({ label: w.label, item: CLOSE });
        if (w.closes === 1 && !w.raw) w.q.push(CLOSE);
      },
    };
  }

  /** Serves the i-th pending dial: its `opened`, then the other peer's `accept`. */
  connect(i: number, to?: string): void {
    const d = this.dials.splice(i, 1)[0];
    if (d === undefined) throw new Error(`no dial ${i}`);
    const dest = to ?? d.peer.designator;
    const outw = this.half(d.from, dest);
    const back = this.half(dest, d.from);
    d.conn.opened(this.linkOf(outw));
    back.target = d.conn;
    const c = this.peer(dest).accept(this.linkOf(back));
    this.conns.push({ owner: dest, conn: c, dialled: false });
    this.pairs.push({ from: d.from, to: dest, dialled: d.conn, accepted: c });
    outw.target = c;
  }

  refuse(i: number, reason = 'refused'): void {
    const d = this.dials.splice(i, 1)[0];
    if (d === undefined) throw new Error(`no dial ${i}`);
    d.conn.failed(reason);
  }

  deliver(w: Half): void {
    const x = w.q.shift();
    if (x === undefined || w.target === undefined) throw new Error('nothing to deliver');
    if (x === CLOSE) w.target.closed(); else w.target.receive(x);
  }

  runTurn(name: string): void {
    const t = this.turns.get(name)!.shift();
    if (t === undefined) throw new Error(`no turn for ${name}`);
    this.ran.set(name, this.ran.get(name)! + 1);
    t();
  }

  tn(name: string): void { while (this.turns.get(name)!.length > 0) this.runTurn(name); }

  /** The vector harness's go(): turns first (peers in creation order), then dials, then one item. */
  go(): void {
    for (;;) {
      const n = [...this.turns.keys()].find((k) => this.turns.get(k)!.length > 0);
      if (n !== undefined) { this.runTurn(n); continue; }
      const d = this.dials.findIndex((x) => this.peers.has(x.peer.designator));
      if (d >= 0) { this.connect(d); continue; }
      const w = this.wires.find((x) => x.q.length > 0 && x.target !== undefined);
      if (w !== undefined) { this.deliver(w); continue; }
      return;
    }
  }

  /** The events that can happen now (the node's "Message order"), app sends excluded. */
  events(): Ev[] {
    const evs: Ev[] = [];
    for (const [name, q] of this.turns) if (q.length > 0) evs.push({ kind: 'turn', name });
    this.dials.forEach((d, i) => { if (this.peers.has(d.peer.designator)) evs.push({ kind: 'serve', index: i }); });
    for (const w of this.wires) if (w.q.length > 0 && w.target !== undefined) evs.push({ kind: 'deliver', wire: w });
    return evs;
  }

  apply(e: Ev): void {
    if (e.kind === 'turn') this.runTurn(e.name);
    else if (e.kind === 'serve') this.connect(e.index);
    else this.deliver(e.wire);
  }

  /** Runs events chosen by `rng` among those that can happen (plus `app` while it has sends left). */
  runRandom(rng: Rng, app?: () => boolean, after?: () => void, limit = 100000): number {
    let steps = 0;
    for (; steps < limit; steps++) {
      const evs = this.events();
      const appCount = app !== undefined ? 1 : 0;
      if (evs.length + appCount === 0) break;
      const i = rng.int(evs.length + appCount);
      if (i === evs.length) { if (app!() === false) app = undefined; }
      else this.apply(evs[i]!);
      if (after !== undefined) after();
    }
    if (steps >= limit) throw new Error('run did not end');
    return steps;
  }

  violations(): string[] { return this.wires.flatMap((w) => w.violations.map((v) => `${w.label}: ${v}`)); }

  /** Every session this harness has seen on a Connection. */
  sessions(): Session[] {
    const s: Session[] = [];
    for (const c of this.conns) if (c.conn.session !== undefined) s.push(c.conn.session);
    return s;
  }

  /** A peer played by hand, connected to peer `to`: inbound when `dial` is undefined, else on that pending dial. */
  raw(name: string, kp: KeyPair, to: string, dial?: number, location: PeerLocator = loc(name)): RawPeer {
    const outw = this.half(to, name, true);
    let conn: Connection;
    if (dial === undefined) {
      conn = this.peer(to).accept(this.linkOf(outw));
      this.conns.push({ owner: to, conn, dialled: false });
    } else {
      const d = this.dials.splice(dial, 1)[0];
      if (d === undefined) throw new Error(`no dial ${dial}`);
      conn = d.conn;
      conn.opened(this.linkOf(outw));
    }
    return new RawPeer(name, kp, conn, outw, location);
  }
}

export class RawPeer {
  readonly name: string;
  readonly kp: KeyPair;
  readonly conn: Connection;
  /** What the unit's peer sent to this hand-played peer. */
  readonly wire: Half;
  readonly location: PeerLocator;
  constructor(name: string, kp: KeyPair, conn: Connection, wire: Half, location: PeerLocator) {
    this.name = name; this.kp = kp; this.conn = conn; this.wire = wire; this.location = location;
  }
  send(op: Op): void { this.conn.receive(decodeOp(encodeOp(op))); }
  start(location: PeerLocator = this.location): void { this.send(buildStartSession(this.kp.privateKey, location)); }
  abort(reason: string): void { this.send({ type: 'op:abort', reason }); }
}

export type Ev =
  | { readonly kind: 'turn'; readonly name: string }
  | { readonly kind: 'serve'; readonly index: number }
  | { readonly kind: 'deliver'; readonly wire: Half };

/** A key pair from a seed made of `tag` and `n`. */
export function rawKey(tag: number, n: number): KeyPair {
  const s = new Uint8Array(32);
  s[0] = 0xee; s[1] = tag & 0xff; s[2] = (tag >> 8) & 0xff; s[3] = n & 0xff; s[4] = (n >> 8) & 0xff; s[5] = (n >> 16) & 0xff;
  return keyPairFromSeed(s);
}

// ---------- building operations a hand-played peer sends ----------

export const E = (position: number): SyrupValue => record(symbol('desc:export'), [BigInt(position)]);
export const A = (position: number): SyrupValue => record(symbol('desc:answer'), [BigInt(position)]);
export const IO = (position: number): SyrupValue => record(symbol('desc:import-object'), [BigInt(position)]);
export const IP = (position: number): SyrupValue => record(symbol('desc:import-promise'), [BigInt(position)]);

export function deliverOp(
  to: { type: 'desc:export' | 'desc:answer'; position: number },
  args: readonly SyrupValue[],
  answerPos: number | false,
  resolveMe: number | false,
): Op {
  return {
    type: 'op:deliver', to, args,
    answerPos,
    resolveMe: resolveMe === false ? false : { type: 'desc:import-object', position: resolveMe },
  };
}
export const toE = (position: number): { type: 'desc:export'; position: number } => ({ type: 'desc:export', position });
export const toA = (position: number): { type: 'desc:answer'; position: number } => ({ type: 'desc:answer', position });

/** The settlement messages a peer sends a hand-played peer's resolver: `deliver E<k> ['fulfill x]` / `['break r]`. */
export interface Answer { readonly resolveMe: number; readonly kind: 'fulfill' | 'break'; readonly value: unknown }
export function answersIn(ops: readonly Op[]): Answer[] {
  const res: Answer[] = [];
  for (const op of ops) {
    if (op.type !== 'op:deliver' || op.to.type !== 'desc:export') continue;
    const m = op.args[0];
    if (m === symbol('fulfill') || m === symbol('break')) {
      res.push({ resolveMe: op.to.position, kind: m === symbol('fulfill') ? 'fulfill' : 'break', value: op.args[1] });
    }
  }
  return res;
}

/** The text of `err(s)` when `v` is that record, else undefined. */
export function errText(v: unknown): string | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v) || v instanceof Uint8Array) return undefined;
  if (Reflect.get(v, 'kind') !== 'record' || Reflect.get(v, 'label') !== symbol('desc:error')) return undefined;
  const f: unknown = Reflect.get(v, 'fields');
  if (!Array.isArray(f) || f.length !== 1 || typeof f[0] !== 'string') return undefined;
  return f[0];
}

/** The position of a `desc:import-object` record, else undefined. */
export function importObjectPos(v: unknown): number | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v) || v instanceof Uint8Array) return undefined;
  if (Reflect.get(v, 'kind') !== 'record' || Reflect.get(v, 'label') !== symbol('desc:import-object')) return undefined;
  const f: unknown = Reflect.get(v, 'fields');
  if (!Array.isArray(f) || (typeof f[0] !== 'bigint' && typeof f[0] !== 'number')) return undefined;
  return Number(f[0]);
}

export function isVoid(v: unknown): boolean {
  if (typeof v !== 'object' || v === null || Array.isArray(v) || v instanceof Uint8Array) return false;
  const f: unknown = Reflect.get(v, 'fields');
  return Reflect.get(v, 'kind') === 'record' && Reflect.get(v, 'label') === symbol('void') && Array.isArray(f) && f.length === 0;
}
