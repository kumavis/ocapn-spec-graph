// The vector harness of spec/nodes/peer.md (## Vectors, the code block), transcribed to TypeScript.
// One Harness is one scope of the block after `reset()`: a small network of peers in one process,
// half-connections with FIFO queues, a record OUT of what the peers emit, and show()/digest().
import { createHash } from 'node:crypto';
import type { Peer, Connection, Link, PeerOptions } from '../index.ts';
import { Ref } from '../../session/index.ts';
import type { Turn, Value } from '../../session/index.ts';
import { symbol, record } from '../../syrup/index.ts';
import type { SyrupValue, SyrupRecord } from '../../syrup/index.ts';
import { peerLocator, sturdyRef, samePeer } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { keyPairFromSeed, publicId, sessionId } from '../../crypto/index.ts';
import type { KeyPair, RandomSource } from '../../crypto/index.ts';
import {
  encodeOp, decodeOp, descFromSyrup, descToSyrup, signEnvelope, verifyEnvelope, buildStartSession,
} from '../../messages/index.ts';
import type { Op, DescSigEnvelope, DescHandoffGive, OpDeliver, Descriptor } from '../../messages/index.ts';

export const CLOSE = 'close';
export type Item = Op | typeof CLOSE;

export interface Half {
  readonly label: string;
  readonly q: Item[];
  target: Connection | undefined;
  closed: boolean;
  raw: boolean;
}

export interface Dial { readonly from: string; readonly peer: PeerLocator; readonly conn: Connection }

export interface RawPeer {
  readonly kp: KeyPair;
  readonly conn: Connection;
  readonly loc: PeerLocator;
  send(op: Op): void;
  start(location?: PeerLocator): void;
}

export const sym = (s: string): symbol => symbol(s);
export const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
export const hex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
export const toHex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const err = (s: string): SyrupRecord => record(symbol('desc:error'), [s]);
export const VOID: SyrupRecord = record(symbol('void'), []);
export const E = (k: number): SyrupRecord => record(symbol('desc:export'), [BigInt(k)]);
export const A = (n: number): SyrupRecord => record(symbol('desc:answer'), [BigInt(n)]);
export const IO = (k: number): SyrupRecord => record(symbol('desc:import-object'), [BigInt(k)]);
export const td = (d: SyrupValue): Descriptor => descFromSyrup(d);
export function deliver(to: SyrupValue, args: readonly SyrupValue[], answerPos: number | false, resolveMe: SyrupValue | false): Op {
  const t = td(to);
  if (t.type !== 'desc:export' && t.type !== 'desc:answer') throw new Error('deliver: bad target');
  let r: OpDeliver['resolveMe'] = false;
  if (resolveMe !== false) {
    const d = td(resolveMe);
    if (d.type !== 'desc:import-object' && d.type !== 'desc:import-promise') throw new Error('deliver: bad resolveMe');
    r = d;
  }
  return { type: 'op:deliver', to: t, args, answerPos, resolveMe: r };
}
export const loc = (name: string): PeerLocator => peerLocator('tcp-testing-only', name);
export const SEED_G = '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb';
export const SEED_R = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
export const SEED_M = 'c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7';
export const SEED_S = '833fe62409237b9d62ec77587520911e9a759cec1d19755b7da901b96dca3d42';

/** The bytes of the n-th draw (from 1) of peer `name`'s random source. */
export function drawn(name: string, n: number): Uint8Array {
  const b = new Uint8Array(32); b[0] = name.charCodeAt(0); b[1] = n; return b;
}
export const kpOf = (name: string, n: number): KeyPair => keyPairFromSeed(drawn(name, n));
export const gift = (kp: KeyPair, fields: Omit<DescHandoffGive, 'type'>): DescSigEnvelope<DescHandoffGive> =>
  signEnvelope(kp.privateKey, { type: 'desc:handoff-give', ...fields });

const get = (x: object, k: string): unknown => Reflect.get(x, k);
const isObj = (x: unknown): x is object => typeof x === 'object' && x !== null;
const str = (x: unknown): string => (typeof x === 'string' ? x : String(x));
const u8 = (x: unknown): Uint8Array => (x instanceof Uint8Array ? x : new Uint8Array(0));

export interface PeerOpts { readonly flush?: boolean; readonly maxValueDepth?: number }

/** The unit's createPeer, passed in so that comparison cases can run either generation. */
export type CreatePeer = (options: PeerOptions) => Peer;

/** A connection served by connect(): the dialled Connection and the accepting side's. */
export interface Served { readonly from: string; readonly to: string; readonly dialled: Connection; readonly accepted: Connection; readonly out: Half; readonly back: Half }

export class Harness {
  readonly createPeer: CreatePeer;
  /** false: draws and keys are not named for show() (faster; property runs). */
  readonly naming: boolean;
  constructor(createPeer: CreatePeer, naming = true) { this.createPeer = createPeer; this.naming = naming; }
  /** Every connection served by connect(), in order. */
  readonly SERVED: Served[] = [];
  /** Every Connection given to a peer's dial, in order. */
  readonly DIALLED: Dial[] = [];
  OUT: [string, Item][] = [];
  readonly P: Record<string, Peer> = {};
  readonly TURNS: Record<string, Turn[]> = {};
  readonly DIALS: Dial[] = [];
  readonly WIRES: Half[] = [];
  readonly NAMES = new Map<string, string>();
  readonly KEYS: [string, Uint8Array][] = [];
  /** Every call the peers made to their random source: [peer name, length]. */
  readonly RANDOM: [string, number][] = [];
  nwire = 0;
  readonly v: Record<string, unknown> = {};

  nameKey(name: string, kp: KeyPair): void {
    this.NAMES.set(toHex(kp.publicKey), name);
    this.NAMES.set(toHex(publicId(kp.publicKey)), `pid(${name})`);
    for (const [n2, k2] of this.KEYS) {
      const [x, y] = [name, n2].sort();
      this.NAMES.set(toHex(sessionId(publicId(kp.publicKey), publicId(k2))), `sid(${x},${y})`);
    }
    this.KEYS.push([name, kp.publicKey]);
  }

  source(name: string): RandomSource {
    let n = 0;
    return (length: number): Uint8Array => {
      n += 1;
      this.RANDOM.push([name, length]);
      const b = drawn(name, n);
      if (this.naming) {
        this.NAMES.set(toHex(b), `#${name}${n}`);
        this.nameKey(`${name}${n}`, keyPairFromSeed(b));
      }
      return b;
    };
  }

  mk(name: string, flush?: boolean, extra: PeerOpts = {}): Peer {
    const turns: Turn[] = [];
    this.TURNS[name] = turns;
    const p = this.createPeer({
      location: loc(name),
      random: this.source(name),
      enqueue: (t: Turn) => { turns.push(t); },
      dial: (peer: PeerLocator, conn: Connection) => { this.DIALS.push({ from: name, peer, conn }); this.DIALLED.push({ from: name, peer, conn }); },
      ...(flush === undefined ? {} : { flush }),
      ...extra,
    });
    this.P[name] = p;
    return p;
  }

  half(from: string, to: string): Half {
    const w: Half = { label: `${++this.nwire}:${from}>${to}`, q: [], target: undefined, closed: false, raw: false };
    this.WIRES.push(w);
    return w;
  }

  linkOf(w: Half): Link {
    return {
      send: (op: Op) => { this.OUT.push([w.label, op]); if (!w.raw) w.q.push(decodeOp(encodeOp(op))); },
      close: () => { this.OUT.push([w.label, CLOSE]); if (!w.closed && !w.raw) { w.closed = true; w.q.push(CLOSE); } },
    };
  }

  /** The i-th pending dial reaches peer `to` (a name in P). */
  connect(i: number, to?: string): void {
    const d = this.DIALS.splice(i, 1)[0];
    if (d === undefined) throw new Error('connect: no such dial');
    const dest = to ?? d.peer.designator;
    const out = this.half(d.from, dest);
    const back = this.half(dest, d.from);
    d.conn.opened(this.linkOf(out));
    back.target = d.conn;
    const p = this.P[dest];
    if (p === undefined) throw new Error('connect: no such peer');
    out.target = p.accept(this.linkOf(back));
    this.SERVED.push({ from: d.from, to: dest, dialled: d.conn, accepted: out.target, out, back });
  }

  refuse(i: number, reason = 'refused'): void {
    const d = this.DIALS.splice(i, 1)[0];
    if (d === undefined) throw new Error('refuse: no such dial');
    d.conn.failed(reason);
  }

  deliverOne(w: Half): void {
    const x = w.q.shift();
    if (x === undefined || w.target === undefined) throw new Error('deliverOne: nothing to deliver');
    if (x === CLOSE) w.target.closed(); else w.target.receive(x);
  }

  /** Delivers the next queued item of half-connection number n. */
  dv(n: number): void {
    const w = this.WIRES[n - 1];
    if (w === undefined) throw new Error('dv: no such wire');
    this.deliverOne(w);
  }

  /** Runs the queued turns of peer `name`, in order, until it has none. */
  tn(name: string): void {
    const q = this.TURNS[name];
    if (q === undefined) throw new Error('tn: no such peer');
    while (q.length > 0) q.shift()!();
  }

  /** Runs everything until nothing is left (the block's go()). */
  go(): void {
    for (;;) {
      const n = Object.keys(this.P).find((k) => (this.TURNS[k]?.length ?? 0) > 0);
      if (n !== undefined) { this.TURNS[n]!.shift()!(); continue; }
      const d = this.DIALS.findIndex((x) => this.P[x.peer.designator] !== undefined);
      if (d >= 0) { this.connect(d); continue; }
      const w = this.WIRES.find((x) => x.q.length > 0);
      if (w !== undefined) { this.deliverOne(w); continue; }
      return;
    }
  }

  /** A peer the script plays by hand, connected to peer `to`: inbound when `dialIndex` is undefined,
   *  else the answer to that pending dial of `to`. Its operations are received at once. */
  raw(name: string, seed: string, to: string, dialIndex?: number): RawPeer {
    const kp = keyPairFromSeed(hex(seed));
    this.nameKey(name, kp);
    const out = this.half(to, name);
    out.raw = true;
    let conn: Connection;
    if (dialIndex === undefined) {
      const p = this.P[to];
      if (p === undefined) throw new Error('raw: no such peer');
      conn = p.accept(this.linkOf(out));
    } else {
      const d = this.DIALS.splice(dialIndex, 1)[0];
      if (d === undefined) throw new Error('raw: no such dial');
      conn = d.conn;
      conn.opened(this.linkOf(out));
    }
    const l = loc(name);
    return {
      kp, conn, loc: l,
      send: (op: Op) => conn.receive(decodeOp(encodeOp(op))),
      start: (location: PeerLocator = l) => conn.receive(decodeOp(encodeOp(buildStartSession(kp.privateKey, location)))),
    };
  }

  /** A key pair from a seed, named for show(). */
  key(name: string, seed: string): KeyPair {
    const kp = keyPairFromSeed(hex(seed));
    this.nameKey(name, kp);
    return kp;
  }

  /** Settlement of a Ref of peer `p`, shown. */
  st(p: string, r: unknown): string {
    const peer = this.P[p];
    if (peer === undefined || !(r instanceof Ref)) throw new Error('st: bad arguments');
    return this.show(peer.vat.settlement(r));
  }

  show(x: unknown): string {
    if (Array.isArray(x) && x.length === 2 && typeof x[0] === 'string' && /^\d+:/.test(x[0])) {
      return `${x[0]} ${x[1] === CLOSE ? 'close' : this.show(x[1])}`;
    }
    if (x instanceof Ref) return `ref:${x.type}`;
    if (typeof x === 'symbol') return `'${Symbol.keyFor(x) ?? ''}`;
    if (typeof x === 'string') return JSON.stringify(x);
    if (typeof x === 'bigint') return `${x}n`;
    if (typeof x === 'number' || typeof x === 'boolean') return String(x);
    if (x instanceof Uint8Array) {
      const n = this.NAMES.get(toHex(x));
      if (n !== undefined) return n;
      if (x.every((c) => c >= 0x20 && c < 0x7f)) return `b"${new TextDecoder().decode(x)}"`;
      return x.length > 8 ? `0x${toHex(x.subarray(0, 4))}...(${x.length})` : `0x${toHex(x)}`;
    }
    if (Array.isArray(x)) return `[${x.map((y: unknown) => this.show(y)).join(' ')}]`;
    if (!isObj(x)) return '?';
    const kind = get(x, 'kind');
    if (kind === 'record') {
      const label = get(x, 'label');
      const fieldsU = get(x, 'fields');
      const fields: readonly unknown[] = Array.isArray(fieldsU) ? fieldsU : [];
      const l = typeof label === 'symbol' ? (Symbol.keyFor(label) ?? '') : '';
      const shorts: Record<string, string> = { 'desc:export': 'E', 'desc:answer': 'A', 'desc:import-object': 'IO', 'desc:import-promise': 'IP' };
      const short = shorts[l];
      if (short !== undefined) return `${short}${str(fields[0])}`;
      if (l === 'desc:error') return `err(${JSON.stringify(fields[0])})`;
      if (l === 'void') return 'void';
      // narrow: x is a record whose label is the symbol desc:sig-envelope, a SyrupValue
      if (l === 'desc:sig-envelope') return this.show(descFromSyrup(x as SyrupValue));
      return `<${this.show(label)}${fields.map((f) => ' ' + this.show(f)).join('')}>`;
    }
    if (kind === 'struct') {
      const entries = get(x, 'entries');
      const es: readonly unknown[] = Array.isArray(entries) ? entries : [];
      return `{${es.map((e) => (Array.isArray(e) ? `${this.show(e[0])}:${this.show(e[1])}` : '?')).join(' ')}}`;
    }
    const state = get(x, 'state');
    if (state !== undefined) {
      return state === 'pending' ? 'pending' : state === 'broken' ? `broken ${this.show(get(x, 'reason'))}` : `fulfilled ${this.show(get(x, 'value'))}`;
    }
    switch (get(x, 'type')) {
      case 'desc:export': return `E${str(get(x, 'position'))}`;
      case 'desc:answer': return `A${str(get(x, 'position'))}`;
      case 'desc:import-object': return `IO${str(get(x, 'position'))}`;
      case 'desc:import-promise': return `IP${str(get(x, 'position'))}`;
      case 'desc:sig-envelope': {
        const s = get(x, 'signed');
        if (!isObj(s)) return '?';
        // narrow: x has type desc:sig-envelope, from a decoder or signEnvelope
        const env = x as DescSigEnvelope;
        if (get(s, 'type') === 'desc:handoff-give') {
          const gifterSide = u8(get(s, 'gifterSide'));
          const kp = this.KEYS.find(([, k]) => toHex(publicId(k)) === toHex(gifterSide));
          const ok = kp !== undefined && verifyEnvelope(kp[1], env);
          const el = get(s, 'exporterLocation');
          const des = isObj(el) ? str(get(el, 'designator')) : '?';
          return `give(${this.show(get(s, 'receiverKey'))} @${des} ${this.show(get(s, 'session'))} ${this.show(gifterSide)} ${this.show(get(s, 'giftId'))})${ok ? '' : '!'}`;
        }
        const sg = get(s, 'signedGive');
        const sgs = isObj(sg) ? get(sg, 'signed') : undefined;
        const rk = isObj(sgs) ? u8(get(sgs, 'receiverKey')) : new Uint8Array(0);
        let ok = false;
        try { ok = verifyEnvelope(rk, env); } catch { ok = false; }
        return `receive(${this.show(get(s, 'receivingSession'))} ${this.show(get(s, 'receivingSide'))} ${str(get(s, 'handoffCount'))} ${this.show(sg)})${ok ? '' : '!'}`;
      }
      case 'op:start-session': {
        const al = get(x, 'acceptableLocation');
        return `start ${this.show(get(x, 'sessionPubkey'))} @${isObj(al) ? str(get(al, 'designator')) : '?'}`;
      }
      case 'op:deliver': {
        const ap = get(x, 'answerPos'); const rm = get(x, 'resolveMe');
        return `deliver ${this.show(get(x, 'to'))} ${this.show(get(x, 'args'))} ${ap === false ? '-' : str(ap)} ${rm === false ? '-' : this.show(rm)}`;
      }
      case 'op:abort': return `abort ${str(get(x, 'reason'))}`;
      case 'op:listen': return `listen ${this.show(get(x, 'to'))} ${this.show(get(x, 'resolver'))}`;
      case 'op:gc-exports': {
        const ep = get(x, 'exportPositions'); const wd = get(x, 'wireDeltas');
        return `gc-exports [${Array.isArray(ep) ? ep.join(' ') : ''}] [${Array.isArray(wd) ? wd.join(' ') : ''}]`;
      }
      case 'op:flush': return `flush ${this.show(get(x, 'to'))} ${this.show(get(x, 'confirm'))}`;
      case 'op:gc-answers': {
        const ap = get(x, 'answerPositions');
        return `gc-answers [${Array.isArray(ap) ? ap.join(' ') : ''}]`;
      }
      default: return '?';
    }
  }

  /** SHA-256 of the encodings of the operations in OUT, in order (closes skipped): first 16 hex
   *  digits; '-' when OUT holds no operation. */
  digest(): string {
    const ops: Op[] = [];
    for (const [, op] of this.OUT) if (op !== CLOSE) ops.push(op);
    if (ops.length === 0) return '-';
    const h = createHash('sha256');
    for (const op of ops) h.update(encodeOp(op));
    return h.digest('hex').slice(0, 16);
  }

  /** The names a vector cell may use, bound to this harness. */
  scope(): Record<string, unknown> {
    const h = this;
    const s: Record<string, unknown> = {
      sym, bytes, hex, toHex, err, VOID, E, A, IO, td, deliver, loc, SEED_G, SEED_R, SEED_M, SEED_S,
      drawn, kpOf, gift, CLOSE,
      symbol, record, peerLocator, sturdyRef, samePeer, keyPairFromSeed, publicId, sessionId,
      encodeOp, decodeOp, descFromSyrup, descToSyrup, signEnvelope, verifyEnvelope, buildStartSession, Ref,
      createPeer: h.createPeer, createHash,
      v: h.v,
      nameKey: (n: string, kp: KeyPair) => h.nameKey(n, kp),
      source: (n: string) => h.source(n),
      mk: (n: string, f?: boolean) => h.mk(n, f),
      half: (a: string, b: string) => h.half(a, b),
      linkOf: (w: Half) => h.linkOf(w),
      connect: (i: number, to?: string) => h.connect(i, to),
      refuse: (i: number, r?: string) => h.refuse(i, r),
      deliverOne: (w: Half) => h.deliverOne(w),
      dv: (n: number) => h.dv(n),
      tn: (n: string) => h.tn(n),
      go: () => h.go(),
      raw: (n: string, seed: string, to: string, i?: number) => h.raw(n, seed, to, i),
      key: (n: string, seed: string) => h.key(n, seed),
      st: (p: string, r: unknown) => h.st(p, r),
      show: (x: unknown) => h.show(x),
      digest: () => h.digest(),
    };
    for (const name of ['OUT', 'P', 'TURNS', 'DIALS', 'WIRES', 'NAMES', 'KEYS'] as const) {
      Object.defineProperty(s, name, { get: () => h[name], enumerable: true });
    }
    return s;
  }
}

/** Runs a vector cell (JavaScript) in the scope of `h`; returns the value of `expr` when given as an expression. */
export function runCell(h: Harness, code: string, expression: boolean): unknown {
  const body = expression ? `with (scope) { return (${code}); }` : `with (scope) { ${code}; }`;
  const f = new Function('scope', body);
  const r: unknown = Reflect.apply(f, undefined, [h.scope()]);
  return r;
}

export type { Value };
