// Shared test helpers: error assertions, frozen/ownership checks, a seeded
// PRNG, random value generators, chunkings, and the memory and timing
// measurement procedures of the node's Resources prose.
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';
import { SyrupError } from '../index.ts';
import type { SyrupErrorCode, SyrupStructEntry, SyrupValue } from '../index.ts';
import { record, struct } from './notation.ts';
import { refBytes, refCompare } from './ref.ts';

// ---------------------------------------------------------------------------
// Errors

/** Runs `fn`, which must throw a SyrupError with this code and offset; returns it. */
export function expectSyrupError(fn: () => unknown, code: SyrupErrorCode, offset: number | undefined, what = ''): SyrupError {
  let thrown: unknown = null;
  let threw = false;
  try {
    fn();
  } catch (e) {
    threw = true;
    thrown = e;
  }
  assert.ok(threw, `${what}: expected SyrupError ${code}@${String(offset)}, but nothing was thrown`);
  assert.ok(thrown instanceof SyrupError, `${what}: expected SyrupError ${code}, got ${describe(thrown)}`);
  assert.ok(thrown instanceof Error, `${what}: SyrupError is not an Error`);
  assert.equal(thrown.code, code, `${what}: code`);
  assert.equal(thrown.offset, offset, `${what}: offset (code ${thrown.code})`);
  return thrown;
}

/** Runs `fn`; returns the thrown value, or a marker if nothing was thrown. */
export const NOTHING: unique symbol = Symbol('nothing thrown');
export function thrownBy(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return NOTHING;
}

export function describe(e: unknown): string {
  if (e === NOTHING) return 'nothing thrown';
  if (e instanceof SyrupError) return `SyrupError ${e.code}@${String(e.offset)}`;
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  return String(e);
}

// ---------------------------------------------------------------------------
// Value checks

/** SYRUP-TYPE-2, SYRUP-TYPE-4: a plain Uint8Array that owns its whole buffer. */
export function assertPlainOwned(b: unknown, what = ''): asserts b is Uint8Array {
  assert.ok(b instanceof Uint8Array, `${what}: not a Uint8Array`);
  assert.equal(Object.getPrototypeOf(b), Uint8Array.prototype, `${what}: not a plain Uint8Array`);
  assert.equal(b.byteOffset, 0, `${what}: byteOffset`);
  assert.equal(b.byteLength, b.buffer.byteLength, `${what}: does not own its whole buffer`);
}

/** Walks a decoded value: every container frozen (SYRUP-TYPE-3), shapes per SYRUP-TYPE-2, byte arrays plain and owned. */
export function assertDecodedShape(v: SyrupValue, inputs: readonly Uint8Array[] = [], path = '$'): void {
  const stack: Array<[SyrupValue, string]> = [[v, path]];
  while (stack.length > 0) {
    const top = stack.pop();
    if (top === undefined) break;
    const [x, p] = top;
    if (x instanceof Uint8Array) {
      assertPlainOwned(x, p);
      for (const inp of inputs) assert.notEqual(x.buffer, inp.buffer, `${p}: shares the input's buffer`);
      continue;
    }
    if (typeof x !== 'object') continue;
    if (Array.isArray(x)) {
      assert.ok(Object.isFrozen(x), `${p}: list not frozen`);
      assertNoHoles(x, p);
      for (let i = 0; i < x.length; i++) stack.push([x[i], `${p}[${i}]`]);
      continue;
    }
    const kind: unknown = Reflect.get(x, 'kind');
    assert.ok(Object.isFrozen(x), `${p}: ${String(kind)} not frozen`);
    if (kind === 'struct') {
      assert.deepEqual(Object.keys(x).sort(), ['entries', 'kind'], `${p}: struct enumerable keys`);
      const entries: unknown = Reflect.get(x, 'entries');
      assert.ok(Array.isArray(entries) && Object.isFrozen(entries), `${p}.entries frozen array`);
      assertNoHoles(entries, `${p}.entries`);
      for (let i = 0; i < entries.length; i++) {
        const e: unknown = entries[i];
        assert.ok(Array.isArray(e) && e.length === 2 && Object.isFrozen(e), `${p}.entries[${i}] frozen pair`);
        assertNoHoles(e, `${p}.entries[${i}]`);
        stack.push([e[0], `${p}.entries[${i}][0]`], [e[1], `${p}.entries[${i}][1]`]);
      }
    } else if (kind === 'record') {
      assert.deepEqual(Object.keys(x).sort(), ['fields', 'kind', 'label'], `${p}: record enumerable keys`);
      const fields: unknown = Reflect.get(x, 'fields');
      assert.ok(Array.isArray(fields) && Object.isFrozen(fields), `${p}.fields frozen array`);
      assertNoHoles(fields, `${p}.fields`);
      stack.push([Reflect.get(x, 'label'), `${p}.label`]);
      for (let i = 0; i < fields.length; i++) stack.push([fields[i], `${p}.fields[${i}]`]);
    } else assert.fail(`${p}: object of unknown kind ${String(kind)}`);
  }
}

function assertNoHoles(a: readonly unknown[], p: string): void {
  for (let i = 0; i < a.length; i++) assert.ok(i in a, `${p}: hole at ${i}`);
}

/** Equality by re-encoding with the reference encoder (SYRUP-DEC-17's normative equality). */
export function sameValue(a: SyrupValue, b: SyrupValue): boolean {
  return refCompare(refBytes(a), refBytes(b)) === 0;
}

export function assertSameValue(actual: unknown, expected: SyrupValue, what = ''): void {
  assert.ok(isValueLike(actual), `${what}: not a value`);
  const a = refBytes(actual);
  const e = refBytes(expected);
  assert.equal(hexOf(a), hexOf(e), `${what}: values differ by re-encoding`);
}

function isValueLike(x: unknown): x is SyrupValue {
  return x !== undefined && x !== null;
}

export function hexOf(b: Uint8Array): string {
  return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('hex');
}

/** decodePrefix returned `incomplete` (only the status is checked: result prototypes and extra keys are outside the contract). */
export function assertIncomplete(r: unknown, what = ''): void {
  assert.ok(typeof r === 'object' && r !== null, `${what}: not a result object`);
  assert.equal(Reflect.get(r, 'status'), 'incomplete', what);
}

/** decodePrefix returned `ok` with this value (deepStrictEqual) and consumed. */
export function assertPrefixOk(r: unknown, value: SyrupValue, consumed: number, what = ''): void {
  assert.ok(typeof r === 'object' && r !== null, `${what}: not a result object`);
  assert.equal(Reflect.get(r, 'status'), 'ok', what);
  assert.equal(Reflect.get(r, 'consumed'), consumed, `${what}: consumed`);
  assert.deepStrictEqual(Reflect.get(r, 'value'), value, `${what}: value`);
}

// ---------------------------------------------------------------------------
// PRNG (deterministic, fixed seeds)

export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  /** mulberry32 */
  u32(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  float(): number {
    return this.u32() / 4294967296;
  }
  int(n: number): number {
    return Math.floor(this.float() * n);
  }
  range(lo: number, hi: number): number {
    return lo + this.int(hi - lo + 1);
  }
  bool(p = 0.5): boolean {
    return this.float() < p;
  }
  pick<T>(xs: readonly T[]): T {
    const x = xs[this.int(xs.length)];
    if (x === undefined) throw new Error('pick from empty');
    return x;
  }
  bytes(n: number): Uint8Array {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = this.u32() & 0xff;
    return out;
  }
}

// ---------------------------------------------------------------------------
// Random values

const CHARS = ['a', 'b', 'z', '0', ' ', '"', "'", ':', '\u0000', '\u007f', 'é', '߿', 'ࠀ', '熊', '﻿', '￾', '￿', '퟿', '', '\u{10000}', '\u{1f600}', '\u{10ffff}'];

export function randomString(rng: Rng, max = 8): string {
  let s = '';
  const n = rng.int(max + 1);
  for (let i = 0; i < n; i++) s += rng.pick(CHARS);
  return s;
}

export function randomFloat(rng: Rng): number {
  const r = rng.int(10);
  if (r === 0) return rng.pick([0, -0, NaN, Infinity, -Infinity, 5e-324, -5e-324, Number.MAX_VALUE, 1, -1, 0.5]);
  const b = rng.bytes(8);
  return new DataView(b.buffer).getFloat64(0);
}

export function randomBigint(rng: Rng): bigint {
  const r = rng.int(4);
  let x: bigint;
  if (r === 0) x = BigInt(rng.int(20));
  else if (r === 1) x = BigInt(rng.u32());
  else if (r === 2) x = (1n << 64n) + BigInt(rng.int(3)) - 1n;
  else {
    let d = String(rng.range(1, 9));
    const n = rng.int(60);
    for (let i = 0; i < n; i++) d += String(rng.int(10));
    x = BigInt(d);
  }
  return rng.bool() ? -x : x;
}

export interface GenOptions {
  readonly maxDepth: number;
  readonly maxWidth: number;
  /** when true, struct keys may collide (yielding DUPLICATE_KEY) */
  readonly allowDuplicates?: boolean;
}

export function randomValue(rng: Rng, o: GenOptions, depth = 0): SyrupValue {
  const scalarOnly = depth >= o.maxDepth;
  const r = rng.int(scalarOnly ? 7 : 11);
  switch (r) {
    case 0:
      return rng.bool();
    case 1:
      return randomBigint(rng);
    case 2:
      return randomFloat(rng);
    case 3:
      return randomString(rng);
    case 4:
      return Symbol.for(randomString(rng, 5));
    case 5:
    case 6: {
      const b = rng.bytes(rng.int(12));
      const k = rng.int(4);
      if (k === 0) return Buffer.from(b);
      if (k === 1) {
        const big = new Uint8Array(b.length + 4);
        big.set(b, 2);
        return big.subarray(2, 2 + b.length);
      }
      return b;
    }
    case 7:
    case 8: {
      const n = rng.int(o.maxWidth + 1);
      const out: SyrupValue[] = [];
      for (let i = 0; i < n; i++) out.push(randomValue(rng, o, depth + 1));
      return out;
    }
    case 9: {
      const n = rng.int(o.maxWidth + 1);
      const entries: SyrupStructEntry[] = [];
      const keys: string[] = [];
      for (let i = 0; i < n; i++) {
        const k = rng.bool(0.3) ? randomValue(rng, o, depth + 1) : rng.bool() ? randomString(rng, 3) : Symbol.for(randomString(rng, 3));
        if (o.allowDuplicates !== true) {
          const kh = hexOf(refBytes(k));
          if (keys.includes(kh)) continue;
          keys.push(kh);
        }
        entries.push([k, randomValue(rng, o, depth + 1)]);
      }
      return struct(entries);
    }
    default: {
      const n = rng.int(o.maxWidth);
      const fields: SyrupValue[] = [];
      for (let i = 0; i < n; i++) fields.push(randomValue(rng, o, depth + 1));
      return record(rng.bool(0.7) ? Symbol.for(randomString(rng, 4)) : randomValue(rng, o, depth + 1), fields);
    }
  }
}

// ---------------------------------------------------------------------------
// Chunkings

/** Random chunk lengths summing to n; includes empty chunks. */
export function randomChunking(rng: Rng, n: number): number[] {
  const out: number[] = [];
  let left = n;
  const mode = rng.int(4);
  while (left > 0) {
    if (rng.bool(0.1)) out.push(0);
    const c = mode === 0 ? 1 : mode === 1 ? rng.range(1, 3) : mode === 2 ? rng.range(1, Math.max(1, Math.ceil(n / 3))) : rng.range(1, n);
    const k = Math.min(c, left);
    out.push(k);
    left -= k;
  }
  if (rng.bool(0.2)) out.push(0);
  return out;
}

export function splitBy(bytes: Uint8Array, lengths: readonly number[]): Uint8Array[] {
  const out: Uint8Array[] = [];
  let o = 0;
  for (const n of lengths) {
    // a fresh copy each time, so that a decoder that aliased a chunk would be caught by later mutation
    out.push(bytes.slice(o, o + n));
    o += n;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Memory, as the node's Resources prose says

v8.setFlagsFromString('--expose-gc');
const gcFn: unknown = vm.runInNewContext('gc');

export async function settle(): Promise<void> {
  if (typeof gcFn !== 'function') throw new Error('gc() unavailable');
  for (let i = 0; i < 4; i++) {
    Reflect.apply(gcFn, undefined, []);
    await new Promise((r) => setImmediate(r));
  }
}

/**
 * Growth of process.memoryUsage().arrayBuffers from before `build` runs to after,
 * each reading taken after forced GC, with the instances `build` returns kept alive
 * until the second reading.
 */
export async function arrayBufferGrowth(build: () => readonly unknown[]): Promise<{ growth: number; instances: readonly unknown[] }> {
  await settle();
  const before = process.memoryUsage().arrayBuffers;
  const instances = build();
  await settle();
  const after = process.memoryUsage().arrayBuffers;
  return { growth: after - before, instances };
}

export const MiB = 1024 * 1024;

// ---------------------------------------------------------------------------
// Time, as the node's Resources prose says

/**
 * Milliseconds of CPU time (user + system) this process spends in `fn`. CPU time,
 * not wall-clock time, so that other processes competing for the cores (other
 * suites run concurrently) do not lengthen one size's runs more than the other's.
 */
function timeOnce(fn: () => void): number {
  const t0 = process.cpuUsage();
  fn();
  const d = process.cpuUsage(t0);
  return (d.user + d.system) / 1000;
}

/** Minimum of `runs` timings after one warm-up run. */
export function minTime(fn: () => void, runs = 5): number {
  fn();
  let best = Infinity;
  for (let i = 0; i < runs; i++) best = Math.min(best, timeOnce(fn));
  return best;
}

/**
 * Minimum of `runs` timings of each of `small` and `big`, after a warm-up run of
 * each, interleaved so that both sizes see the same background load.
 */
export function minTimes(small: () => void, big: () => void, runs = 7): [number, number] {
  small();
  big();
  let ts = Infinity;
  let tb = Infinity;
  for (let i = 0; i < runs; i++) {
    ts = Math.min(ts, timeOnce(small));
    tb = Math.min(tb, timeOnce(big));
  }
  return [ts, tb];
}

/**
 * Times `make(n)` and `make(8n)` (each the minimum of 7 interleaved runs after a
 * warm-up), and repeats a failing comparison up to `attempts` times before reporting.
 *
 * The same comparison is first made one size down, for n/8 and n. If it fails
 * there in every attempt while the n runs take at least 100 ms of CPU each, the
 * check fails without running 8n: such a ratio is far beyond scheduling noise,
 * and a superlinear implementation would otherwise take hours at 8n.
 */
export function scalingRatio(make: (n: number) => () => void, n: number, limit: number, attempts = 5): { ok: boolean; ratios: number[]; times: Array<[number, number]> } {
  const compare = (lo: number, tries: number, runs: number): { ok: boolean; ratios: number[]; times: Array<[number, number]> } => {
    const ratios: number[] = [];
    const times: Array<[number, number]> = [];
    for (let a = 0; a < tries; a++) {
      const small = make(lo);
      const big = make(8 * lo);
      const [ts, tb] = minTimes(small, big, runs);
      const ratio = tb / Math.max(ts, 0.05);
      ratios.push(ratio);
      times.push([ts, tb]);
      if (ratio < limit) return { ok: true, ratios, times };
    }
    return { ok: false, ratios, times };
  };
  if (n % 8 === 0) {
    const pre = compare(n / 8, 3, 5);
    if (!pre.ok && pre.times.every(([, tb]) => tb >= 100)) return pre;
  }
  return compare(n, attempts, 7);
}

export function assertScaling(make: (n: number) => () => void, n: number, limit: number, label = ''): void {
  const r = scalingRatio(make, n, limit);
  if (process.env['SYRUP_SCALING_DEBUG'] !== undefined) console.error(`scaling ${label} n=${n}: ${r.times.map(([a, b]) => `${a.toFixed(2)}/${b.toFixed(2)}ms`).join(' ')} ratios ${r.ratios.map((x) => x.toFixed(1)).join(' ')}`);
  assert.ok(r.ok, `time ratio n→8n not below ${limit}: ratios ${r.ratios.map((x) => x.toFixed(1)).join(', ')}; times(ms) ${r.times.map(([a, b]) => `${a.toFixed(2)}/${b.toFixed(2)}`).join(', ')}`);
}
