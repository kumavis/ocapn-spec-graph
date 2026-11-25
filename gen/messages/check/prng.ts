// Deterministic PRNG (mulberry32) and generators of random typed values / Syrup values for the property tests.
import { symbol, struct, record, encode } from '../../syrup/index.ts';
import type { SyrupValue, SyrupList } from '../../syrup/index.ts';
import { peerLocator } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import type {
  Op, Descriptor, DescHandoffGive, DescHandoffReceive, DescSigEnvelope, TargetDesc, ImportDesc,
} from '../index.ts';
import { DESC_LABELS, OP_LABELS } from './ref.ts';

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
  range(lo: number, hi: number): number { return lo + this.int(hi - lo + 1); }
  bool(p = 0.5): boolean { return this.next() < p; }
  pick<T>(xs: readonly T[]): T { if (xs.length === 0) throw new Error('empty'); return xs[this.int(xs.length)]!; }
  bytes(n: number): Uint8Array { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = this.int(256); return b; }
  /** A position-like safe integer, biased to edges. */
  pos(min = 0): number {
    const r = this.int(6);
    if (r === 0) return min;
    if (r === 1) return 9007199254740991;
    if (r === 2) return this.range(min, 10);
    if (r === 3) return this.range(min, 1000000);
    if (r === 4) return Math.min(9007199254740991, min + Math.floor(this.next() * 9007199254740991));
    return this.range(min, 255);
  }
}

const LOWER = 'abcdefghijklmnopqrstuvwxyz0123456789';
function word(r: Rng, lo: number, hi: number): string {
  let s = '';
  const n = r.range(lo, hi);
  for (let i = 0; i < n; i++) s += LOWER[r.int(LOWER.length)];
  return s;
}

const LOC_POOL: readonly PeerLocator[] = [
  peerLocator('tcp', 'peer-a'),
  peerLocator('onion', 'wy46gxdweyqn5m7ntzwlxinhdia2jjanlsh37gxklwhfec7yxqr4k3qd'),
  peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]),
  peerLocator('tcp', 'b', []),
  peerLocator('tcp', 'd'),
];

export function randLocator(r: Rng): PeerLocator {
  if (r.bool(0.4)) return r.pick(LOC_POOL);
  const transport = r.pick(['tcp', 'onion', 'tcp-testing-only', 'x']);
  const designator = word(r, 1, 12);
  const hk = r.int(3);
  try {
    if (hk === 0) return peerLocator(transport, designator);
    if (hk === 1) return peerLocator(transport, designator, []);
    const hints: [string, string][] = [];
    const n = r.range(1, 3);
    const used = new Set<string>();
    for (let i = 0; i < n; i++) {
      const k = word(r, 1, 6);
      if (used.has(k)) continue;
      used.add(k);
      hints.push([k, word(r, 0, 8)]);
    }
    return peerLocator(transport, designator, hints);
  } catch {
    return r.pick(LOC_POOL);
  }
}

const STR_ALPHABET = ['a', 'b', 'z', ' ', 'é', '\u{1f600}', '"', ':', '0', '\n'];
export function randString(r: Rng, max = 8): string {
  let s = '';
  const n = r.int(max + 1);
  for (let i = 0; i < n; i++) s += r.pick(STR_ALPHABET);
  return s;
}

export function randTarget(r: Rng): TargetDesc {
  return r.bool() ? { type: 'desc:export', position: r.pos() } : { type: 'desc:answer', position: r.pos() };
}
export function randImport(r: Rng): ImportDesc {
  return r.bool() ? { type: 'desc:import-object', position: r.pos() } : { type: 'desc:import-promise', position: r.pos() };
}
export function randGive(r: Rng): DescHandoffGive {
  return {
    type: 'desc:handoff-give', receiverKey: r.bytes(32), exporterLocation: randLocator(r),
    session: r.bytes(32), gifterSide: r.bytes(32), giftId: r.bytes(r.pick([0, 1, 7, 32, 1024, r.int(100)])),
  };
}
export function randGiveEnvelope(r: Rng): DescSigEnvelope<DescHandoffGive> {
  return { type: 'desc:sig-envelope', signed: randGive(r), signature: r.bytes(64) };
}
export function randReceive(r: Rng): DescHandoffReceive {
  return {
    type: 'desc:handoff-receive', receivingSession: r.bytes(32), receivingSide: r.bytes(32),
    handoffCount: r.pos(), signedGive: randGiveEnvelope(r),
  };
}
export function randDesc(r: Rng): Descriptor {
  const k = r.int(7);
  switch (k) {
    case 0: return { type: 'desc:import-object', position: r.pos() };
    case 1: return { type: 'desc:import-promise', position: r.pos() };
    case 2: return { type: 'desc:export', position: r.pos() };
    case 3: return { type: 'desc:answer', position: r.pos() };
    case 4: return randGive(r);
    case 5: return randReceive(r);
    default: return { type: 'desc:sig-envelope', signed: r.bool() ? randGive(r) : randReceive(r), signature: r.bytes(64) };
  }
}

/** A random Syrup value; `descRec` supplies descriptor records to embed (or null). Keys of structs are distinct strings. */
export function randSyrup(r: Rng, depth: number, descRec: (() => SyrupValue) | null): SyrupValue {
  const leafOnly = depth <= 0;
  const k = r.int(leafOnly ? 7 : 11);
  switch (k) {
    case 0: return r.bool();
    case 1: return BigInt(r.range(-1000, 1000)) * (r.bool(0.2) ? 10n ** 30n : 1n);
    case 2: return r.pick([0, 1.5, -2.25, 1e300, Infinity, -Infinity, NaN]);
    case 3: return randString(r);
    case 4: return r.bytes(r.int(5));
    case 5: return symbol(r.pick(['m', 'fetch', 'desc:export', 'desc:Export', 'op:abort', '']));
    case 6: return descRec ? descRec() : symbol('x');
    case 7: case 8: {
      const n = r.int(4);
      const out: SyrupValue[] = [];
      for (let i = 0; i < n; i++) out.push(randSyrup(r, depth - 1, descRec));
      return out;
    }
    case 9: {
      const n = r.int(3);
      const used = new Set<string>();
      const entries: (readonly [SyrupValue, SyrupValue])[] = [];
      for (let i = 0; i < n; i++) {
        const key = word(r, 1, 3);
        if (used.has(key)) continue;
        used.add(key);
        entries.push([key, randSyrup(r, depth - 1, descRec)]);
      }
      return struct(entries);
    }
    default: {
      const label: SyrupValue = r.bool(0.7) ? symbol(r.pick(['desc:error', 'thing', 'ocapn-peer', 'desc:Export'])) : r.bool() ? 'lbl' : randSyrup(r, depth - 1, descRec);
      const n = r.int(3);
      const fields: SyrupValue[] = [];
      for (let i = 0; i < n; i++) fields.push(randSyrup(r, depth - 1, descRec));
      return record(label, fields);
    }
  }
}

/** Random args list: encodable (distinct struct keys, well-formed strings). */
export function randArgs(r: Rng, descRec: (() => SyrupValue) | null = null): SyrupList {
  const n = r.int(4);
  const out: SyrupValue[] = [];
  for (let i = 0; i < n; i++) out.push(randSyrup(r, 3, descRec));
  // Struct keys that are records/lists could collide after encoding; keys here are strings, so encode never fails.
  void encode;
  return out;
}

export function randOp(r: Rng, descRec: (() => SyrupValue) | null = null): Op {
  const k = r.int(7);
  switch (k) {
    case 0: return {
      type: 'op:start-session', captpVersion: '1.0', cryptoVersion: r.bool() ? 'Ed25519_SHA256' : 'Ed25519',
      sessionPubkey: r.bytes(32), acceptableLocation: randLocator(r), acceptableLocationSig: r.bytes(64),
    };
    case 1: return { type: 'op:deliver-only', to: randTarget(r), args: randArgs(r, descRec) };
    case 2: return {
      type: 'op:deliver', to: randTarget(r), args: randArgs(r, descRec), answerPos: r.bool(0.3) ? false : r.pos(),
      resolveMe: randImport(r), listenMode: r.bool() ? 1 : 3,
    };
    case 3: return { type: 'op:abort', reason: randString(r, 20) };
    case 4: return { type: 'op:listen', to: randTarget(r), resolver: randImport(r), listenMode: r.pick([1, 2, 3] as const) };
    case 5: {
      const n = r.int(6);
      const a: number[] = [];
      const b: number[] = [];
      for (let i = 0; i < n; i++) { a.push(r.pos()); b.push(r.pos(1)); }
      return { type: 'op:gc-exports', exportPositions: a, wireDeltas: b };
    }
    default: {
      const n = r.int(6);
      const a: number[] = [];
      for (let i = 0; i < n; i++) a.push(r.pos());
      return { type: 'op:gc-answers', answerPositions: a };
    }
  }
}

export { DESC_LABELS, OP_LABELS };
