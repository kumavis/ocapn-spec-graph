// Helper, not a check: the harness block of spec/nodes/peer.md (section Vectors), transcribed to
// TypeScript, and the runner that executes a table's rows in one scope as the node says.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { symbol, record } from '../../syrup/index.ts';
import { peerLocator, sturdyRef, samePeer } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { keyPairFromSeed, publicId, sessionId } from '../../crypto/index.ts';
import type { KeyPair, RandomSource } from '../../crypto/index.ts';
import { encodeOp, decodeOp, descFromSyrup, descToSyrup, signEnvelope, verifyEnvelope, buildStartSession } from '../../messages/index.ts';
import type { Op, DescSigEnvelope, Signable, Descriptor } from '../../messages/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { Ref } from '../../session/index.ts';
import type { Value, Turn } from '../../session/index.ts';
import { createPeer } from '../index.ts';
import type { Peer, Connection, Link } from '../index.ts';
import type { VectorTable } from './vectors-data.ts';

export type Obj = { readonly [k: string]: unknown };
export const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null;
const get = (x: unknown, k: string): unknown => (isObj(x) ? x[k] : undefined);
export const isEnvelope = (x: unknown): x is DescSigEnvelope<Signable> =>
  isObj(x) && !(x instanceof Ref) && x['type'] === 'desc:sig-envelope';

export const sym = (s: string): symbol => symbol(s);
export const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
export const hex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
export const toHex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const err = (s: string): Value => record(symbol('desc:error'), [s]);
export const VOID: Value = record(symbol('void'), []);
export const E = (k: number): SyrupValue => record(symbol('desc:export'), [BigInt(k)]);
export const A = (n: number): SyrupValue => record(symbol('desc:answer'), [BigInt(n)]);
export const IO = (k: number): SyrupValue => record(symbol('desc:import-object'), [BigInt(k)]);
const td = (d: SyrupValue): Descriptor => descFromSyrup(d);
export function deliver(to: SyrupValue, args: readonly SyrupValue[], answerPos: number | false, resolveMe: SyrupValue | false): Op {
  const t = td(to);
  const rm = resolveMe === false ? false : td(resolveMe);
  if (t.type !== 'desc:export' && t.type !== 'desc:answer') throw new Error('deliver: bad target');
  if (rm !== false && rm.type !== 'desc:import-object' && rm.type !== 'desc:import-promise') throw new Error('deliver: bad resolveMe');
  return { type: 'op:deliver', to: t, args, answerPos, resolveMe: rm };
}
export const loc = (name: string): PeerLocator => peerLocator('tcp-testing-only', name);
export const SEED_G = '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb';
export const SEED_R = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
export const SEED_M = 'c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7';
export const SEED_S = '833fe62409237b9d62ec77587520911e9a759cec1d19755b7da901b96dca3d42';
export const CLOSE = 'close';

/** The bytes of the n-th draw (from 1) of peer `name`'s random source. */
export function drawn(name: string, n: number): Uint8Array { const b = new Uint8Array(32); b[0] = name.charCodeAt(0); b[1] = n; return b; }
export const kpOf = (name: string, n: number): KeyPair => keyPairFromSeed(drawn(name, n));

export interface Wire { label: string; q: (Op | typeof CLOSE)[]; target: Connection | undefined; closed: boolean; raw: boolean }
export interface PendingDial { from: string; peer: PeerLocator; conn: Connection }
export type Emitted = readonly [string, Op | typeof CLOSE];

/** One scope of the harness block: what `reset()` starts afresh. */
export class Scope {
  OUT: Emitted[] = [];
  P: Record<string, Peer> = {};
  TURNS: Record<string, Turn[]> = {};
  DIALS: PendingDial[] = [];
  WIRES: Wire[] = [];
  NAMES = new Map<string, string>();
  KEYS: [string, Uint8Array][] = [];
  nwire = 0;
  v: Record<string, unknown> = {};
  /** The unit's createPeer; compare.ts passes the generation under comparison. */
  peerFactory: typeof createPeer = createPeer;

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
    return () => {
      n += 1;
      const b = drawn(name, n);
      this.NAMES.set(toHex(b), `#${name}${n}`);
      this.nameKey(`${name}${n}`, keyPairFromSeed(b));
      return b;
    };
  }
  mk(name: string, flush?: boolean): Peer {
    this.TURNS[name] = [];
    const turns = this.TURNS[name];
    this.P[name] = this.peerFactory({
      location: loc(name), random: this.source(name),
      enqueue: (t) => { turns.push(t); },
      dial: (peer, conn) => { this.DIALS.push({ from: name, peer, conn }); },
      ...(flush === undefined ? {} : { flush }),
    });
    return this.P[name];
  }
  half(from: string, to: string): Wire {
    const w: Wire = { label: `${++this.nwire}:${from}>${to}`, q: [], target: undefined, closed: false, raw: false };
    this.WIRES.push(w);
    return w;
  }
  linkOf(w: Wire): Link {
    return {
      send: (op) => { this.OUT.push([w.label, op]); if (!w.raw) w.q.push(decodeOp(encodeOp(op))); },
      close: () => { this.OUT.push([w.label, CLOSE]); if (!w.closed && !w.raw) { w.closed = true; w.q.push(CLOSE); } },
    };
  }
  connect(i: number, to?: string): void {
    const d = this.DIALS.splice(i, 1)[0]!;
    const dest = to ?? d.peer.designator;
    const out = this.half(d.from, dest);
    const back = this.half(dest, d.from);
    d.conn.opened(this.linkOf(out));
    back.target = d.conn;
    out.target = this.P[dest]!.accept(this.linkOf(back));
  }
  refuse(i: number, reason = 'refused'): void { this.DIALS.splice(i, 1)[0]!.conn.failed(reason); }
  deliverOne(w: Wire): void {
    const x = w.q.shift();
    if (x === undefined) throw new Error('nothing queued');
    if (x === CLOSE) w.target!.closed(); else w.target!.receive(x);
  }
  dv(n: number): void { this.deliverOne(this.WIRES[n - 1]!); }
  tn(name: string): void { const t = this.TURNS[name]!; while (t.length > 0) t.shift()!(); }
  go(): void {
    for (;;) {
      const n = Object.keys(this.P).find((k) => this.TURNS[k]!.length > 0);
      if (n !== undefined) { this.TURNS[n]!.shift()!(); continue; }
      const d = this.DIALS.findIndex((x) => this.P[x.peer.designator] !== undefined);
      if (d >= 0) { this.connect(d); continue; }
      const w = this.WIRES.find((x) => x.q.length > 0);
      if (w !== undefined) { this.deliverOne(w); continue; }
      return;
    }
  }
  raw(name: string, seed: string, to: string, dialIndex?: number): { kp: KeyPair; conn: Connection; loc: PeerLocator; send(op: Op): void; start(location?: PeerLocator): void } {
    const kp = keyPairFromSeed(hex(seed));
    this.nameKey(name, kp);
    const out = this.half(to, name);
    out.raw = true;
    let conn: Connection;
    if (dialIndex === undefined) conn = this.P[to]!.accept(this.linkOf(out));
    else { conn = this.DIALS.splice(dialIndex, 1)[0]!.conn; conn.opened(this.linkOf(out)); }
    return {
      kp, conn, loc: loc(name),
      send: (op) => conn.receive(decodeOp(encodeOp(op))),
      start: (location = loc(name)) => conn.receive(decodeOp(encodeOp(buildStartSession(kp.privateKey, location)))),
    };
  }
  key(name: string, seed: string): KeyPair { const kp = keyPairFromSeed(hex(seed)); this.nameKey(name, kp); return kp; }
  st(p: string, r: Ref): string { return this.show(this.P[p]!.vat.settlement(r)); }
  gift(kp: KeyPair, fields: Obj): DescSigEnvelope {
    const give = { type: 'desc:handoff-give' as const, ...fields };
    if (!isGive(give)) throw new Error('gift: missing fields');
    return signEnvelope(kp.privateKey, give);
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
    if (Array.isArray(x)) return `[${x.map((y) => this.show(y)).join(' ')}]`;
    if (!isObj(x)) return '?';
    if (x['kind'] === 'record') {
      const label = x['label'];
      const fields = get(x, 'fields');
      const fs: unknown[] = Array.isArray(fields) ? fields : [];
      const l = typeof label === 'symbol' ? Symbol.keyFor(label) ?? '' : '';
      const short: Record<string, string> = { 'desc:export': 'E', 'desc:answer': 'A', 'desc:import-object': 'IO', 'desc:import-promise': 'IP' };
      const s = short[l];
      if (s !== undefined) return `${s}${String(fs[0])}`;
      if (l === 'desc:error') return `err(${JSON.stringify(fs[0])})`;
      if (l === 'void') return 'void';
      if (l === 'desc:sig-envelope' && isSyrup(x)) return this.show(descFromSyrup(x));
      return `<${this.show(label)}${fs.map((f) => ' ' + this.show(f)).join('')}>`;
    }
    if (x['kind'] === 'struct') {
      const es = get(x, 'entries');
      return `{${(Array.isArray(es) ? es : []).map((e: unknown) => `${this.show(get(e, '0'))}:${this.show(get(e, '1'))}`).join(' ')}}`;
    }
    if (x['state'] !== undefined) {
      return x['state'] === 'pending' ? 'pending' : x['state'] === 'broken' ? `broken ${this.show(x['reason'])}` : `fulfilled ${this.show(x['value'])}`;
    }
    switch (x['type']) {
      case 'desc:export': return `E${String(x['position'])}`;
      case 'desc:answer': return `A${String(x['position'])}`;
      case 'desc:import-object': return `IO${String(x['position'])}`;
      case 'desc:import-promise': return `IP${String(x['position'])}`;
      case 'desc:sig-envelope': {
        if (!isEnvelope(x)) return '?';
        const s = x.signed;
        if (s.type === 'desc:handoff-give') {
          const kp = this.KEYS.find(([, k]) => toHex(publicId(k)) === toHex(s.gifterSide));
          const ok = kp !== undefined && verifyEnvelope(kp[1], x);
          return `give(${this.show(s.receiverKey)} @${s.exporterLocation.designator} ${this.show(s.session)} ${this.show(s.gifterSide)} ${this.show(s.giftId)})${ok ? '' : '!'}`;
        }
        const ok = verifyEnvelope(s.signedGive.signed.receiverKey, x);
        return `receive(${this.show(s.receivingSession)} ${this.show(s.receivingSide)} ${s.handoffCount} ${this.show(s.signedGive)})${ok ? '' : '!'}`;
      }
      case 'op:start-session': return `start ${this.show(x['sessionPubkey'])} @${String(get(x['acceptableLocation'], 'designator'))}`;
      case 'op:deliver': return `deliver ${this.show(x['to'])} ${this.show(x['args'])} ${x['answerPos'] === false ? '-' : String(x['answerPos'])} ${x['resolveMe'] === false ? '-' : this.show(x['resolveMe'])}`;
      case 'op:abort': return `abort ${String(x['reason'])}`;
      case 'op:listen': return `listen ${this.show(x['to'])} ${this.show(x['resolver'])}`;
      case 'op:gc-exports': return `gc-exports [${join(x['exportPositions'])}] [${join(x['wireDeltas'])}]`;
      case 'op:flush': return `flush ${this.show(x['to'])} ${this.show(x['confirm'])}`;
      case 'op:gc-answers': return `gc-answers [${join(x['answerPositions'])}]`;
      default: return '?';
    }
  }
  /** SHA-256 of the encodings of the operations in OUT (closes skipped), first 16 hex digits; '-' when none. */
  digest(): string {
    const ops: Op[] = [];
    for (const [, op] of this.OUT) if (op !== CLOSE) ops.push(op);
    if (ops.length === 0) return '-';
    const h = createHash('sha256');
    for (const op of ops) h.update(encodeOp(op));
    return h.digest('hex').slice(0, 16);
  }

  /** The names the vector cells use, for evaluating them. */
  names(): Obj {
    const self = this;
    return {
      get OUT() { return self.OUT; }, get P() { return self.P; }, get TURNS() { return self.TURNS; },
      get DIALS() { return self.DIALS; }, get WIRES() { return self.WIRES; }, get v() { return self.v; },
      symbol, record, peerLocator, sturdyRef, samePeer, keyPairFromSeed, publicId, sessionId,
      encodeOp, decodeOp, descFromSyrup, descToSyrup, signEnvelope, verifyEnvelope, buildStartSession, Ref, createPeer,
      sym, bytes, hex, toHex, err, VOID, E, A, IO, td, deliver, loc, SEED_G, SEED_R, SEED_M, SEED_S, CLOSE, drawn, kpOf,
      mk: (n: string, f?: boolean) => self.mk(n, f),
      connect: (i: number, to?: string) => self.connect(i, to),
      refuse: (i: number, r?: string) => self.refuse(i, r),
      dv: (n: number) => self.dv(n), tn: (n: string) => self.tn(n), go: () => self.go(),
      raw: (n: string, s: string, to: string, i?: number) => self.raw(n, s, to, i),
      key: (n: string, s: string) => self.key(n, s),
      st: (p: string, r: Ref) => self.st(p, r),
      gift: (kp: KeyPair, f: Obj) => self.gift(kp, f),
      show: (x: unknown) => self.show(x), digest: () => self.digest(),
    };
  }
}

const join = (xs: unknown): string => (Array.isArray(xs) ? xs.map((n: unknown) => String(n)).join(' ') : '');
function isSyrup(x: unknown): x is SyrupValue & Obj { return isObj(x); }
function isGive(x: Obj): x is Obj & { type: 'desc:handoff-give'; receiverKey: Uint8Array; exporterLocation: PeerLocator; session: Uint8Array; gifterSide: Uint8Array; giftId: Uint8Array } {
  return x['receiverKey'] instanceof Uint8Array && isObj(x['exporterLocation']) && x['session'] instanceof Uint8Array
    && x['gifterSide'] instanceof Uint8Array && x['giftId'] instanceof Uint8Array;
}

/** Compiles a cell, JavaScript over the harness names, as a sloppy-mode function of the scope. */
function compile(body: string): (scope: Obj) => unknown {
  const fn: unknown = new Function('S', `with (S) { ${body}\n}`);
  if (typeof fn !== 'function') throw new Error('not a function');
  return (scope) => { const r: unknown = Reflect.apply(fn, undefined, [scope]); return r; };
}

/** Runs the rows of one table, in order, in one scope (after `reset()`). */
export class TableRunner {
  readonly scope = new Scope();
  readonly names = this.scope.names();
  readonly table: VectorTable;
  private next = 0;
  constructor(table: VectorTable, factory?: typeof createPeer) {
    this.table = table;
    if (factory !== undefined) this.scope.peerFactory = factory;
  }
  /** Runs row `id` and returns what it emitted, the digest and the value of `then`, without asserting. */
  observe(id: string): { output: string[]; sha: string; then: unknown } {
    const row = this.table.rows.find((r) => r.id === id)!;
    this.scope.OUT.length = 0;
    compile(row.step)(this.names);
    const then = row.then === '-' ? '-' : compile(`return (${row.then});`)(this.names);
    return { output: this.scope.OUT.map((x) => this.scope.show(x)), sha: this.scope.digest(), then };
  }
  run(id: string): void {
    const i = this.table.rows.findIndex((r) => r.id === id);
    if (i !== this.next) throw new Error(`row ${id} run out of order (an earlier row of the table failed or was skipped)`);
    this.next = i + 1;
    const row = this.table.rows[i]!;
    this.scope.OUT.length = 0;
    compile(row.step)(this.names);
    assert.deepStrictEqual(this.scope.OUT.map((x) => this.scope.show(x)), [...row.output], `${row.id}: output`);
    assert.equal(this.scope.digest(), row.sha, `${row.id}: sha`);
    if (row.then !== '-') assert.equal(compile(`return (${row.then});`)(this.names), true, `${row.id}: then \`${row.then}\``);
  }
}
