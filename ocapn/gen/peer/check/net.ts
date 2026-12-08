// Test network for the property checks: a typed transcription of the node's vector harness
// (peers in one process, half-connections whose queues the test drains, hand-played raw peers),
// plus recording fakes for every embedder function. Not a check file.
import { symbol, record, encode, isRecord, isSymbol, isList } from '../../syrup/index.ts';
import type { SyrupValue, SyrupList, SyrupRecord } from '../../syrup/index.ts';
import { peerLocator } from '../../locators/index.ts';
import type { PeerLocator, Hints } from '../../locators/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import { encodeOp, decodeOp, descFromSyrup, buildStartSession, signEnvelope } from '../../messages/index.ts';
import type {
  Op, OpDeliver, TargetDesc, ImportDesc, Descriptor, DescHandoffGive, DescHandoffReceive, DescSigEnvelope,
} from '../../messages/index.ts';
import type { Turn, Value, Ref } from '../../session/index.ts';
import * as Unit from '../index.ts';
import type { Peer, Connection, Link } from '../index.ts';

export type CreatePeer = typeof Unit.createPeer;

// ---------- small helpers ----------

export const sym = (s: string): symbol => symbol(s);
export const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
export const hex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
export const toHex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const err = (s: string): SyrupRecord => record(symbol('desc:error'), [s]);
export const VOID: SyrupRecord = record(symbol('void'), []);
export const loc = (name: string, hints?: Hints): PeerLocator =>
  hints === undefined ? peerLocator('tcp-testing-only', name) : peerLocator('tcp-testing-only', name, hints);
export const E = (k: number): TargetDesc => ({ type: 'desc:export', position: k });
export const A = (n: number): TargetDesc => ({ type: 'desc:answer', position: n });
export const IO = (k: number): ImportDesc => ({ type: 'desc:import-object', position: k });
export const ioRec = (k: number): SyrupRecord => record(symbol('desc:import-object'), [BigInt(k)]);
export const eRec = (k: number): SyrupRecord => record(symbol('desc:export'), [BigInt(k)]);
export const aRec = (k: number): SyrupRecord => record(symbol('desc:answer'), [BigInt(k)]);
export function deliver(to: TargetDesc, args: SyrupList, answerPos: number | false, resolveMe: ImportDesc | false): OpDeliver {
  return { type: 'op:deliver', to, args, answerPos, resolveMe };
}
export const sameBytes = (a: Uint8Array | undefined, b: Uint8Array | undefined): boolean =>
  a !== undefined && b !== undefined && a.length === b.length && a.every((x, i) => x === b[i]);

export const SEED_G = '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb';
export const SEED_R = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
export const SEED_M = 'c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7';
export const SEED_S = '833fe62409237b9d62ec77587520911e9a759cec1d19755b7da901b96dca3d42';
export const SEED_H = '0d4a05b07352a5436e180356da0ae6efa0345ff7fb1572575772e8005ed978e9';

/** The bytes of the n-th draw (from 1) of peer `name`'s random source, as in the node's harness. */
export function drawn(name: string, n: number): Uint8Array {
  const b = new Uint8Array(32);
  b[0] = name.charCodeAt(0);
  b[1] = n;
  return b;
}
export const kpOf = (name: string, n: number): KeyPair => keyPairFromSeed(drawn(name, n));

/** A deterministic PRNG (mulberry32). */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number { return Math.floor(this.next() * n); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(xs: readonly T[]): T {
    const x = xs[this.int(xs.length)];
    if (x === undefined) throw new Error('pick from empty');
    return x;
  }
  bytes(n: number): Uint8Array { return Uint8Array.from({ length: n }, () => this.int(256)); }
}

// ---------- the network ----------

export type Item = Op | 'close';
export interface Emitted { readonly wire: Wire; readonly item: Item }
/** One half-connection: what one side sends, queued for the other. */
export interface Wire {
  readonly n: number;
  readonly label: string;
  readonly q: Item[];
  target: Connection | undefined;
  readonly raw: boolean;
  closed: boolean;
  closes: number;
  sendsAfterClose: number;
}
export interface DialRecord { readonly from: string; readonly peer: PeerLocator; readonly conn: Connection }
/** Every call this unit makes to an embedder function, in order. */
export type Call =
  | { readonly kind: 'random'; readonly peer: string; readonly length: number; readonly n: number }
  | { readonly kind: 'enqueue'; readonly peer: string }
  | { readonly kind: 'dial'; readonly peer: string; readonly to: PeerLocator }
  | { readonly kind: 'send'; readonly wire: string; readonly bytes: string }
  | { readonly kind: 'close'; readonly wire: string };

export interface RawPeer {
  readonly name: string;
  readonly kp: KeyPair;
  readonly conn: Connection;
  readonly wire: Wire;
  readonly location: PeerLocator;
  send(op: Op): void;
  start(location?: PeerLocator): void;
}

export class Net {
  readonly out: Emitted[] = [];
  readonly calls: Call[] = [];
  readonly peers = new Map<string, Peer>();
  readonly turns = new Map<string, Turn[]>();
  readonly draws = new Map<string, number>();
  readonly dials: DialRecord[] = [];
  readonly wires: Wire[] = [];
  readonly createPeer: CreatePeer;
  constructor(createPeer: CreatePeer = Unit.createPeer) { this.createPeer = createPeer; }

  peer(name: string): Peer {
    const p = this.peers.get(name);
    if (p === undefined) throw new Error(`no peer ${name}`);
    return p;
  }
  turnsOf(name: string): Turn[] {
    const t = this.turns.get(name);
    if (t === undefined) throw new Error(`no peer ${name}`);
    return t;
  }

  mk(name: string, location: PeerLocator = loc(name)): Peer {
    const turns: Turn[] = [];
    this.turns.set(name, turns);
    this.draws.set(name, 0);
    const p = this.createPeer({
      location,
      random: (length: number) => {
        const n = (this.draws.get(name) ?? 0) + 1;
        this.draws.set(name, n);
        this.calls.push({ kind: 'random', peer: name, length, n });
        return drawn(name, n);
      },
      enqueue: (t: Turn) => { this.calls.push({ kind: 'enqueue', peer: name }); turns.push(t); },
      dial: (peer: PeerLocator, conn: Connection) => {
        this.calls.push({ kind: 'dial', peer: name, to: peer });
        this.dials.push({ from: name, peer, conn });
      },
    });
    this.peers.set(name, p);
    return p;
  }

  half(from: string, to: string, raw = false): Wire {
    const w: Wire = {
      n: this.wires.length + 1, label: `${this.wires.length + 1}:${from}>${to}`, q: [], target: undefined, raw,
      closed: false, closes: 0, sendsAfterClose: 0,
    };
    this.wires.push(w);
    return w;
  }

  link(w: Wire): Link {
    return {
      send: (op: Op) => {
        this.calls.push({ kind: 'send', wire: w.label, bytes: toHex(encodeOp(op)) });
        if (w.closes > 0) w.sendsAfterClose += 1;
        this.out.push({ wire: w, item: op });
        if (!w.raw) w.q.push(decodeOp(encodeOp(op)));
      },
      close: () => {
        this.calls.push({ kind: 'close', wire: w.label });
        w.closes += 1;
        this.out.push({ wire: w, item: 'close' });
        if (!w.closed && !w.raw) { w.closed = true; w.q.push('close'); }
        w.closed = true;
      },
    };
  }

  /** The i-th pending dial reaches peer `to`. */
  connect(i: number, to?: string): void {
    const d = this.dials.splice(i, 1)[0];
    if (d === undefined) throw new Error('no such dial');
    const name = to ?? d.peer.designator;
    const out = this.half(d.from, name);
    const back = this.half(name, d.from);
    d.conn.opened(this.link(out));
    back.target = d.conn;
    out.target = this.peer(name).accept(this.link(back));
  }
  refuse(i: number, reason = 'refused'): void {
    const d = this.dials.splice(i, 1)[0];
    if (d === undefined) throw new Error('no such dial');
    d.conn.failed(reason);
  }
  deliverOne(w: Wire): void {
    const x = w.q.shift();
    if (x === undefined || w.target === undefined) return;
    if (x === 'close') w.target.closed(); else w.target.receive(x);
  }
  /** Runs the first queued turn of `name`, if any. */
  turn(name: string): boolean {
    const t = this.turnsOf(name).shift();
    if (t === undefined) return false;
    t();
    return true;
  }
  /** Runs turns until none is left (peers in creation order). */
  drain(): void {
    for (;;) {
      let ran = false;
      for (const name of this.peers.keys()) if (this.turn(name)) { ran = true; break; }
      if (!ran) return;
    }
  }
  /** As the node's go(): turns first, then dials to peers made by mk, then one queued item. */
  go(limit = 100000): void {
    for (let i = 0; i < limit; i++) {
      let ran = false;
      for (const name of this.peers.keys()) if (this.turn(name)) { ran = true; break; }
      if (ran) continue;
      const d = this.dials.findIndex((x) => this.peers.has(x.peer.designator));
      if (d >= 0) { this.connect(d); continue; }
      const w = this.wires.find((x) => x.q.length > 0);
      if (w !== undefined) { this.deliverOne(w); continue; }
      return;
    }
    throw new Error('go() did not settle');
  }

  /** A peer played by hand: inbound to `to` when dialIndex is undefined, else the answer to that dial. */
  raw(name: string, seed: string, to: string, dialIndex?: number): RawPeer {
    const kp = keyPairFromSeed(hex(seed));
    const out = this.half(to, name, true);
    let conn: Connection;
    if (dialIndex === undefined) conn = this.peer(to).accept(this.link(out));
    else {
      const d = this.dials.splice(dialIndex, 1)[0];
      if (d === undefined) throw new Error('no such dial');
      conn = d.conn;
      conn.opened(this.link(out));
    }
    const location = loc(name);
    return {
      name, kp, conn, wire: out, location,
      send: (op: Op) => conn.receive(decodeOp(encodeOp(op))),
      start: (l: PeerLocator = location) => conn.receive(decodeOp(encodeOp(buildStartSession(kp.privateKey, l)))),
    };
  }

  /** Operations emitted on wire `w` from index `from` of `out` on. */
  opsOn(w: Wire, from = 0): Op[] {
    const r: Op[] = [];
    for (let i = from; i < this.out.length; i++) {
      const e = this.out[i]!;
      if (e.wire === w && e.item !== 'close') r.push(e.item);
    }
    return r;
  }
}

// ---------- reading what a peer emitted ----------

/** An answer this peer sent to a resolveMe: deliver to desc:export k of ['fulfill v] or ['break r]. */
export interface Answer { readonly pos: number; readonly kind: 'fulfill' | 'break'; readonly value: SyrupValue }

export function answerOf(op: Op): Answer | undefined {
  if (op.type !== 'op:deliver' || op.to.type !== 'desc:export' || op.answerPos !== false) return undefined;
  const [m, v] = op.args;
  if (op.args.length !== 2 || v === undefined || m === undefined) return undefined;
  if (isSymbol(m, 'fulfill')) return { pos: op.to.position, kind: 'fulfill', value: v };
  if (isSymbol(m, 'break')) return { pos: op.to.position, kind: 'break', value: v };
  return undefined;
}

/** err(s) as its text, or undefined. */
export function errText(v: SyrupValue): string | undefined {
  if (!isRecord(v) || !isSymbol(v.label, 'desc:error') || v.fields.length !== 1) return undefined;
  const s = v.fields[0];
  return typeof s === 'string' ? s : undefined;
}
export function isVoid(v: SyrupValue): boolean {
  return isRecord(v) && isSymbol(v.label, 'void') && v.fields.length === 0;
}
/** The position of a desc:import-object record, or undefined. */
export function ioPos(v: SyrupValue): number | undefined {
  if (!isRecord(v) || !isSymbol(v.label, 'desc:import-object')) return undefined;
  const k = v.fields[0];
  return typeof k === 'bigint' ? Number(k) : undefined;
}

/** Every descriptor record inside a Syrup value, in depth-first order, decoded. */
export function descriptorsIn(v: SyrupValue): Descriptor[] {
  const r: Descriptor[] = [];
  const walk = (x: SyrupValue): void => {
    if (isRecord(x)) {
      if (typeof x.label === 'symbol' && (Symbol.keyFor(x.label) ?? '').startsWith('desc:') && !isSymbol(x.label, 'desc:error')) {
        r.push(descFromSyrup(x));
        return;
      }
      for (const f of x.fields) walk(f);
      return;
    }
    if (isList(x)) for (const y of x) walk(y);
  };
  walk(v);
  return r;
}

export function isGiveEnvelope(d: Descriptor): d is DescSigEnvelope<DescHandoffGive> {
  return d.type === 'desc:sig-envelope' && d.signed.type === 'desc:handoff-give';
}
export function isReceiveEnvelope(d: Descriptor): d is DescSigEnvelope<DescHandoffReceive> {
  return d.type === 'desc:sig-envelope' && d.signed.type === 'desc:handoff-receive';
}

export const gift = (kp: KeyPair, fields: Omit<DescHandoffGive, 'type'>): DescSigEnvelope<DescHandoffGive> =>
  signEnvelope(kp.privateKey, { type: 'desc:handoff-give', ...fields });
export const receiveEnv = (kp: KeyPair, fields: Omit<DescHandoffReceive, 'type'>): DescSigEnvelope<DescHandoffReceive> =>
  signEnvelope(kp.privateKey, { type: 'desc:handoff-receive', ...fields });

/** Bytes of a Syrup value, for comparing values by encoding. */
export const enc = (v: SyrupValue): string => toHex(encode(v));

/** A settlement as text, as the node's show() writes it for the values used here. */
export function settled(p: Peer, r: Ref): string {
  const s = p.vat.settlement(r);
  if (s.state === 'pending') return 'pending';
  if (s.state === 'broken') return `broken ${showValue(s.reason)}`;
  return `fulfilled ${showValue(s.value)}`;
}
export function showValue(v: Value): string {
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'record') {
    const l = v.label;
    if (typeof l === 'symbol' && Symbol.keyFor(l) === 'desc:error') return `err(${JSON.stringify(v.fields[0])})`;
    if (typeof l === 'symbol' && Symbol.keyFor(l) === 'void') return 'void';
  }
  if (typeof v === 'object' && v !== null && 'type' in v && typeof v.type === 'string') return `ref:${v.type}`;
  return String(typeof v);
}
