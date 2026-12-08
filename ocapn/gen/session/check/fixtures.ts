// Shared helpers of the session checks (not a check file): a seeded PRNG, the
// key pairs, locators and start operations, builders of typed operations as the
// messages decoders return them, a recorder of what a vat emits, and the depth
// of a Value by SES-VAL-1.
import { symbol, record } from '../../syrup/index.ts';
import type { SyrupValue, SyrupRecord } from '../../syrup/index.ts';
import { peerLocator } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import { buildStartSession, descFromSyrup } from '../../messages/index.ts';
import type {
  Op, OpStartSession, TargetDesc, ImportDesc, DescExport, Descriptor,
} from '../../messages/index.ts';
import { createVat, Ref } from '../index.ts';
import type { Vat, Session, SessionOptions, VatOptions, Value, Turn } from '../index.ts';

// ---------- PRNG ----------

/** mulberry32: a small deterministic PRNG (fixed seeds only). */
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
    if (x === undefined) throw new Error('pick from an empty list');
    return x;
  }
  shuffle<T>(xs: readonly T[]): T[] {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      const t = a[i]; const u = a[j];
      if (t === undefined || u === undefined) continue;
      a[i] = u; a[j] = t;
    }
    return a;
  }
}

// ---------- Keys, locators, start operations ----------

const hex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
export const SEED_S = '0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20';
export const SEED_P = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
export const SEED_X = '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb';

const kpCache = new Map<string, KeyPair>();
/** The key pair of a seed given as hex, or of the seed made of one repeated byte. */
export function kp(seed: string | number): KeyPair {
  const key = typeof seed === 'number' ? 'b' + seed : seed;
  let k = kpCache.get(key);
  if (k === undefined) {
    k = keyPairFromSeed(typeof seed === 'number' ? new Uint8Array(32).fill(seed) : hex(seed));
    kpCache.set(key, k);
  }
  return k;
}

export const loc = (designator: string, hints?: readonly (readonly [string, string])[]): PeerLocator =>
  peerLocator('tcp-testing-only', designator, hints === undefined ? false : hints);
export const LOC_S = loc('session-s', [['host', '127.0.0.1'], ['port', '4001']]);
export const LOC_P = loc('peer-p', [['host', '127.0.0.1'], ['port', '4002']]);

const startCache = new Map<string, OpStartSession>();
/** buildStartSession for a cached key pair and a locator (memoized: signing costs time). */
export function startOf(seed: string | number, location: PeerLocator, tag: string): OpStartSession {
  const key = String(seed) + '|' + tag;
  let s = startCache.get(key);
  if (s === undefined) { s = buildStartSession(kp(seed).privateKey, location); startCache.set(key, s); }
  return s;
}

// ---------- Values and descriptors ----------

export const sym = (s: string): symbol => symbol(s);
export const err = (s: string): SyrupRecord => record(symbol('desc:error'), [s]);
export const VOID: SyrupRecord = record(symbol('void'), []);
export const E = (k: number): SyrupRecord => record(symbol('desc:export'), [BigInt(k)]);
export const A = (n: number): SyrupRecord => record(symbol('desc:answer'), [BigInt(n)]);
export const IO = (k: number): SyrupRecord => record(symbol('desc:import-object'), [BigInt(k)]);
export const IP = (k: number): SyrupRecord => record(symbol('desc:import-promise'), [BigInt(k)]);
export const nest = (n: number, x: SyrupValue): SyrupValue => { let v = x; for (let i = 0; i < n; i++) v = [v]; return v; };

function target(d: Descriptor): TargetDesc {
  if (d.type === 'desc:export' || d.type === 'desc:answer') return d;
  throw new Error('not a target descriptor: ' + d.type);
}
function importDesc(d: Descriptor): ImportDesc {
  if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') return d;
  throw new Error('not an import descriptor: ' + d.type);
}
function exportDesc(d: Descriptor): DescExport {
  if (d.type === 'desc:export') return d;
  throw new Error('not an export descriptor: ' + d.type);
}

export const deliver = (to: SyrupRecord, args: readonly SyrupValue[], answerPos: number | false, resolveMe: SyrupRecord | false): Op =>
  ({ type: 'op:deliver', to: target(descFromSyrup(to)), args, answerPos, resolveMe: resolveMe === false ? false : importDesc(descFromSyrup(resolveMe)) });
export const listen = (to: SyrupRecord, resolver: SyrupRecord, wantsPartial = false): Op =>
  ({ type: 'op:listen', to: target(descFromSyrup(to)), resolver: importDesc(descFromSyrup(resolver)), wantsPartial });
export const gcE = (exportPositions: readonly number[], wireDeltas: readonly number[]): Op => ({ type: 'op:gc-exports', exportPositions, wireDeltas });
export const gcA = (answerPositions: readonly number[]): Op => ({ type: 'op:gc-answers', answerPositions });
export const abortOp = (reason: string): Op => ({ type: 'op:abort', reason });
export const flushOp = (to: SyrupRecord, confirm: SyrupRecord): Op =>
  ({ type: 'op:flush', to: exportDesc(descFromSyrup(to)), confirm: importDesc(descFromSyrup(confirm)) });
export const getOp = (receiver: SyrupRecord, fieldName: string, newAnswerPos: number): Op =>
  ({ type: 'op:get', receiver: target(descFromSyrup(receiver)), fieldName, newAnswerPos });

// ---------- Depth (SES-VAL-1), the checks' own reading ----------

function isPlainObject(x: unknown): x is Record<string, unknown> { return typeof x === 'object' && x !== null; }

/** The depth of a Value by SES-VAL-1, computed without recursion. */
export function depthOf(v: unknown): number {
  let max = 0;
  const stack: [unknown, number][] = [[v, 0]];
  while (stack.length > 0) {
    const top = stack.pop();
    if (top === undefined) break;
    const [x, d] = top;
    let kids: unknown[] | undefined;
    if (x instanceof Ref || x instanceof Uint8Array) kids = undefined;
    else if (Array.isArray(x)) kids = x;
    else if (isPlainObject(x) && x['kind'] === 'struct' && Array.isArray(x['entries'])) {
      kids = [];
      for (const e of x['entries']) if (Array.isArray(e)) kids.push(e[0], e[1]);
    } else if (isPlainObject(x) && x['kind'] === 'record' && Array.isArray(x['fields'])) kids = [x['label'], ...x['fields']];
    if (kids !== undefined) {
      if (d + 1 > max) max = d + 1;
      for (const k of kids) stack.push([k, d + 1]);
    }
  }
  return max;
}

// ---------- A recorded vat ----------

export interface Emitted { readonly s: number; readonly op: Op }

/** A vat whose outputs, turns and endings are recorded; sessions are numbered as opened. */
export class Rig {
  readonly vat: Vat;
  readonly sessions: Session[] = [];
  out: Emitted[] = [];
  turns: Turn[] = [];
  ends: string[] = [];
  established: number[] = [];
  constructor(vatExtra: Partial<VatOptions> = {}) {
    this.vat = createVat({ ...vatExtra, enqueue: (t) => { this.turns.push(t); } });
  }
  open(opts: Omit<SessionOptions, 'output'>): Session {
    const i = this.sessions.length;
    const s = this.vat.openSession({
      ...opts,
      output: (op) => { this.out.push({ s: i, op }); },
      onEnd: (r) => { this.ends.push(i + ':' + r); opts.onEnd?.(r); },
      onEstablished: () => { this.established.push(i); opts.onEstablished?.(); },
    });
    this.sessions.push(s);
    return s;
  }
  session(i: number): Session {
    const s = this.sessions[i];
    if (s === undefined) throw new Error('no session ' + i);
    return s;
  }
  /** Runs the queued turns first in, first out, including those they enqueue (SES-TURN-1). */
  run(): void {
    for (let i = 0; i < this.turns.length; i++) { const t = this.turns[i]; if (t !== undefined) t(); }
    this.turns = [];
  }
  take(): Emitted[] { const o = this.out; this.out = []; return o; }
}

/** A recorded vat with one established session S (peer P), as the vectors' setup() and rx(START_P). */
export function established(opts: Partial<Omit<SessionOptions, 'output'>> = {}, vatExtra: Partial<VatOptions> = {}): { rig: Rig; S: Session } {
  const rig = new Rig(vatExtra);
  const S = rig.open({ keyPair: kp(SEED_S), location: LOC_S, ...opts });
  S.receive(startOf(SEED_P, LOC_P, 'P'));
  rig.take();
  return { rig, S };
}

export type { Value };
