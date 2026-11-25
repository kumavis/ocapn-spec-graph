// Test-side helpers for the syrup checks. Derived from spec/nodes/syrup.md only.
// Nothing here is imported from the unit except through ../index.ts (BOUND-3).

import assert from 'node:assert/strict';
import { SyrupError, decodePrefix } from '../index.ts';
import type { DecodeOptions, SyrupErrorCode, SyrupStructEntry, SyrupValue } from '../index.ts';

// ---------------------------------------------------------------------------
// Bytes

/** A plain Uint8Array from hex digits (the `hex('…')` of the vector notation). */
export function hex(s: string): Uint8Array {
  if (s.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(s)) throw new Error(`bad hex literal: ${s}`);
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
}

export function toHex(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i++) s += (b[i] ?? 0).toString(16).padStart(2, '0');
  return s;
}

/** Bytes of a string whose chars are all < 0x100 (used for ASCII renderings in the tables). */
export function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c > 0xff) throw new Error('ascii(): char out of range');
    out[i] = c;
  }
  return out;
}

export function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

export function concat(...parts: readonly Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Independent unsigned lexicographic comparison (reference for compareBytes). */
export function refCompare(a: Uint8Array, b: Uint8Array): -1 | 0 | 1 {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  if (a.length === b.length) return 0;
  return a.length < b.length ? -1 : 1;
}

export function bytesOfFloat(x: number): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, x);
  return b;
}

export function floatOfHex(h: string): number {
  return new DataView(hex(h).buffer).getFloat64(0);
}

// ---------------------------------------------------------------------------
// Calling with ill-typed arguments (TS-3: no casts; Reflect.apply on unknown)

export function applyUnknown(fn: (...args: never[]) => unknown, args: readonly unknown[]): unknown {
  const r: unknown = Reflect.apply(fn, undefined, args);
  return r;
}

// ---------------------------------------------------------------------------
// Error assertions

export function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return assert.fail('expected the call to throw, but it returned');
}

function describeError(e: unknown): string {
  if (e instanceof SyrupError) return `SyrupError(${e.code} @${String(e.offset)})`;
  if (e instanceof Error) return `${e.constructor.name}: ${e.message}`;
  return `non-error ${String(e)}`;
}

/** Asserts that fn throws a SyrupError with exactly this code and offset (never the message). */
export function expectSyrupError(
  fn: () => unknown,
  code: SyrupErrorCode,
  offset: number | undefined,
  label = '',
): SyrupError {
  const e = catchError(fn);
  if (!(e instanceof SyrupError)) {
    return assert.fail(`${label}: expected SyrupError ${code} @${String(offset)}, got ${describeError(e)}`);
  }
  assert.ok(e instanceof Error, `${label}: SyrupError is an Error`);
  assert.equal(`${e.code} @${String(e.offset)}`, `${code} @${String(offset)}`, label);
  return e;
}

export function expectRangeError(fn: () => unknown, label = ''): void {
  const e = catchError(fn);
  assert.ok(e instanceof RangeError, `${label}: expected RangeError, got ${describeError(e)}`);
  assert.ok(!(e instanceof SyrupError), `${label}: must not be a SyrupError`);
}

export function expectTypeError(fn: () => unknown, label = ''): void {
  const e = catchError(fn);
  assert.ok(e instanceof TypeError, `${label}: expected TypeError, got ${describeError(e)}`);
  assert.ok(!(e instanceof SyrupError), `${label}: must not be a SyrupError`);
}

/** Runs fn; returns the result, or the SyrupError it threw. Anything else thrown fails the test. */
export function runSyrup<T>(fn: () => T, label = ''): { ok: true; value: T } | { ok: false; error: SyrupError } {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    if (e instanceof SyrupError) return { ok: false, error: e };
    return assert.fail(`${label}: only SyrupError may be thrown, got ${describeError(e)}`);
  }
}

// ---------------------------------------------------------------------------
// Value builders

export function nestLists(n: number): SyrupValue {
  let x: SyrupValue = [];
  for (let i = 1; i < n; i++) x = [x];
  return x;
}

// ---------------------------------------------------------------------------
// Independent reference encoder, written from SYRUP-ENC-1 .. SYRUP-ENC-11.
// Assumes a valid SyrupValue (no validation, no depth limit).

class Writer {
  private chunks: Uint8Array[] = [];
  push(b: Uint8Array): void {
    this.chunks.push(b);
  }
  ascii(s: string): void {
    this.chunks.push(ascii(s));
  }
  done(): Uint8Array {
    return concat(...this.chunks);
  }
}

function refEncodeInto(v: SyrupValue, w: Writer): void {
  if (typeof v === 'boolean') {
    w.ascii(v ? 't' : 'f');
  } else if (typeof v === 'bigint') {
    w.ascii(v < 0n ? `${(-v).toString(10)}-` : `${v.toString(10)}+`);
  } else if (typeof v === 'number') {
    w.ascii('D');
    w.push(Number.isNaN(v) ? hex('7ff8000000000000') : bytesOfFloat(v));
  } else if (typeof v === 'string') {
    const b = utf8(v);
    w.ascii(`${b.length}"`);
    w.push(b);
  } else if (v instanceof Uint8Array) {
    w.ascii(`${v.byteLength}:`);
    w.push(new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice());
  } else if (Array.isArray(v)) {
    w.ascii('[');
    for (let i = 0; i < v.length; i++) refEncodeInto(v[i] ?? assert.fail('hole'), w);
    w.ascii(']');
  } else if (isKind(v, 'symbol')) {
    const b = utf8(v.name);
    w.ascii(`${b.length}'`);
    w.push(b);
  } else if (isKind(v, 'struct')) {
    const enc = v.entries.map((e) => [refEncode(e[0]), refEncode(e[1])] as const);
    enc.sort((a, b) => refCompare(a[0], b[0]));
    w.ascii('{');
    for (const [k, val] of enc) {
      w.push(k);
      w.push(val);
    }
    w.ascii('}');
  } else if (isKind(v, 'record')) {
    w.ascii('<');
    refEncodeInto(v.label, w);
    for (const f of v.fields) refEncodeInto(f, w);
    w.ascii('>');
  } else {
    assert.fail('refEncode: not a SyrupValue');
  }
}

type Tagged = Exclude<SyrupValue, boolean | bigint | number | string | Uint8Array | readonly SyrupValue[]>;
function isKind<K extends Tagged['kind']>(v: SyrupValue, k: K): v is Extract<Tagged, { kind: K }> {
  if (typeof v !== 'object' || v instanceof Uint8Array || Array.isArray(v)) return false;
  return Reflect.get(v, 'kind') === k;
}

export function refEncode(v: SyrupValue): Uint8Array {
  const w = new Writer();
  refEncodeInto(v, w);
  return w.done();
}

/** The value as a decoder must produce it (SYRUP-DEC-17's three normalisations). */
export function normalise(v: SyrupValue): SyrupValue {
  if (typeof v !== 'object') return v;
  if (v instanceof Uint8Array) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice();
  if (Array.isArray(v)) return Object.freeze(v.map((x) => normalise(x)));
  if (isKind(v, 'symbol')) return Object.freeze({ kind: 'symbol', name: v.name });
  if (isKind(v, 'struct')) {
    const es = v.entries.map((e) => ({ key: refEncode(e[0]), pair: e }));
    es.sort((a, b) => refCompare(a.key, b.key));
    const entries: SyrupStructEntry[] = es.map((e) => Object.freeze([normalise(e.pair[0]), normalise(e.pair[1])] as const));
    return Object.freeze({ kind: 'struct', entries: Object.freeze(entries) });
  }
  if (isKind(v, 'record')) {
    return Object.freeze({ kind: 'record', label: normalise(v.label), fields: Object.freeze(v.fields.map((f) => normalise(f))) });
  }
  return assert.fail('normalise: not a SyrupValue');
}

/** decode(...) result deep-equals the (normalised) expected value. Only for shallow values. */
export function assertDecodedEqual(actual: unknown, expected: SyrupValue, label = ''): void {
  assert.deepStrictEqual(actual, normalise(expected), label);
}

// ---------------------------------------------------------------------------
// Shape of decoded values: SYRUP-TYPE-1 .. SYRUP-TYPE-4

function assertPlainArray(a: unknown, label: string): asserts a is readonly unknown[] {
  assert.ok(Array.isArray(a), `${label}: is an array`);
  assert.equal(Object.getPrototypeOf(a), Array.prototype, `${label}: prototype Array.prototype`);
  assert.ok(Object.isFrozen(a), `${label}: frozen`);
  for (let i = 0; i < a.length; i++) assert.ok(i in a, `${label}: no hole at ${i}`);
}

/**
 * Checks a decoded value recursively. `inputBuffers` are the buffers the decoder was given;
 * no decoded Uint8Array may use any of them.
 */
export function assertDecodedShape(v: unknown, inputBuffers: readonly ArrayBufferLike[], label = 'value'): void {
  const stack: { v: unknown; path: string }[] = [{ v, path: label }];
  while (stack.length > 0) {
    const top = stack.pop();
    if (top === undefined) break;
    const x = top.v;
    const p = top.path;
    const t = typeof x;
    if (t === 'boolean' || t === 'bigint' || t === 'number' || t === 'string') continue;
    if (typeof x !== 'object' || x === null) {
      assert.fail(`${p}: decoded value has a SyrupValue type (got ${t})`);
    }
    if (x instanceof Uint8Array) {
      assert.equal(Object.getPrototypeOf(x), Uint8Array.prototype, `${p}: plain Uint8Array`);
      assert.equal(x.byteOffset, 0, `${p}: byteOffset 0`);
      assert.equal(x.byteLength, x.buffer.byteLength, `${p}: owns its buffer`);
      for (const ib of inputBuffers) assert.ok(x.buffer !== ib, `${p}: shares no memory with the input`);
      if (x.length > 0) assert.ok(!Object.isFrozen(x), `${p}: Uint8Array not frozen`);
      continue;
    }
    if (Array.isArray(x)) {
      assertPlainArray(x, p);
      x.forEach((c, i) => stack.push({ v: c, path: `${p}[${i}]` }));
      continue;
    }
    assert.equal(Object.getPrototypeOf(x), Object.prototype, `${p}: prototype Object.prototype`);
    assert.ok(Object.isFrozen(x), `${p}: frozen`);
    const keys = Object.keys(x);
    const kind: unknown = Reflect.get(x, 'kind');
    if (kind === 'symbol') {
      assert.deepStrictEqual(keys, ['kind', 'name'], `${p}: symbol keys`);
      assert.equal(typeof Reflect.get(x, 'name'), 'string', `${p}: name is a string`);
    } else if (kind === 'struct') {
      assert.deepStrictEqual(keys, ['kind', 'entries'], `${p}: struct keys`);
      const entries: unknown = Reflect.get(x, 'entries');
      assertPlainArray(entries, `${p}.entries`);
      entries.forEach((e, i) => {
        assertPlainArray(e, `${p}.entries[${i}]`);
        assert.equal(e.length, 2, `${p}.entries[${i}]: length 2`);
        stack.push({ v: e[0], path: `${p}.entries[${i}][0]` });
        stack.push({ v: e[1], path: `${p}.entries[${i}][1]` });
      });
    } else if (kind === 'record') {
      assert.deepStrictEqual(keys, ['kind', 'label', 'fields'], `${p}: record keys`);
      const fields: unknown = Reflect.get(x, 'fields');
      assertPlainArray(fields, `${p}.fields`);
      stack.push({ v: Reflect.get(x, 'label'), path: `${p}.label` });
      fields.forEach((f, i) => stack.push({ v: f, path: `${p}.fields[${i}]` }));
    } else {
      assert.fail(`${p}: unknown decoded object kind ${String(kind)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Canonical-input scanner (reference; for valid canonical input only).
// Returns the exclusive end index of the value starting at i.

export function refValueEnd(b: Uint8Array, i: number): number {
  const c = b[i] ?? assert.fail('refValueEnd: out of range');
  if (c >= 0x30 && c <= 0x39) {
    let t = i;
    while ((b[t] ?? 0) >= 0x30 && (b[t] ?? 0) <= 0x39) t++;
    const term = b[t];
    if (term === 0x2b || term === 0x2d) return t + 1;
    let L = 0;
    for (let k = i; k < t; k++) L = L * 10 + ((b[k] ?? 0) - 0x30);
    return t + 1 + L;
  }
  if (c === 0x74 || c === 0x66) return i + 1;
  if (c === 0x44) return i + 9;
  const close = c === 0x5b ? 0x5d : c === 0x7b ? 0x7d : c === 0x3c ? 0x3e : -1;
  if (close < 0) return assert.fail('refValueEnd: not a value start');
  let j = i + 1;
  while (b[j] !== close) j = refValueEnd(b, j);
  return j + 1;
}

/**
 * The SYRUP-PREFIX-4 trigger index for a decodePrefix error on input `b` (s = 0).
 * `sizeTrigger` must be given for LIMIT_SIZE, because SYRUP-DEC-1 and SYRUP-DEC-2 differ.
 */
export function triggerIndex(b: Uint8Array, code: SyrupErrorCode, offset: number, sizeTrigger?: number): number {
  switch (code) {
    case 'LIMIT_SIZE':
      return sizeTrigger ?? assert.fail('LIMIT_SIZE needs an explicit trigger');
    case 'INVALID_UTF8': {
      let t = offset;
      let L = 0;
      while ((b[t] ?? 0) >= 0x30 && (b[t] ?? 0) <= 0x39) {
        L = L * 10 + ((b[t] ?? 0) - 0x30);
        t++;
      }
      return t + L;
    }
    case 'NON_CANONICAL_NAN':
      return offset + 8;
    case 'UNSORTED_KEYS':
    case 'DUPLICATE_KEY':
      return refValueEnd(b, offset) - 1;
    case 'LEADING_ZERO':
    case 'NEGATIVE_ZERO':
      return offset + 1;
    default:
      return offset;
  }
}

// ---------------------------------------------------------------------------
// Deterministic PRNG (mulberry32); fixed seeds only.

export class Prng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  u32(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  /** Integer in [0, n). */
  int(n: number): number {
    return Math.floor((this.u32() / 0x100000000) * n);
  }
  bool(p = 0.5): boolean {
    return this.u32() / 0x100000000 < p;
  }
  pick<T>(xs: readonly T[]): T {
    const i = this.int(xs.length);
    for (const [j, x] of xs.entries()) if (j === i) return x;
    return assert.fail('pick from empty');
  }
  bytes(n: number): Uint8Array {
    const b = new Uint8Array(n);
    for (let i = 0; i < n; i++) b[i] = this.int(256);
    return b;
  }
  shuffle<T>(xs: T[]): T[] {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      const a = xs[i];
      const b = xs[j];
      if (a === undefined || b === undefined) continue;
      xs[i] = b;
      xs[j] = a;
    }
    return xs;
  }
}

// ---------------------------------------------------------------------------
// Random value generation

const CODE_POINT_POOLS: readonly (readonly [number, number])[] = [
  [0x20, 0x7e],
  [0x00, 0x1f],
  [0x80, 0x7ff],
  [0x800, 0xd7ff],
  [0xe000, 0xffff],
  [0x10000, 0x10ffff],
];

export function randomString(rng: Prng, maxLen = 8): string {
  const n = rng.int(maxLen + 1);
  let s = '';
  for (let i = 0; i < n; i++) {
    const r = rng.int(20);
    if (r === 0) s += '﻿';
    else if (r === 1) s += '\u0000';
    else if (r === 2) s += '￾';
    else {
      const [lo, hi] = rng.pick(CODE_POINT_POOLS);
      s += String.fromCodePoint(lo + rng.int(hi - lo + 1));
    }
  }
  return s;
}

export function randomBigint(rng: Prng): bigint {
  const r = rng.int(6);
  if (r === 0) return 0n;
  let digits = String(1 + rng.int(9));
  const len = r < 4 ? rng.int(4) : rng.int(40);
  for (let i = 0; i < len; i++) digits += String(rng.int(10));
  const n = BigInt(digits);
  return rng.bool() ? -n : n;
}

const SPECIAL_FLOATS: readonly number[] = [0, -0, NaN, Infinity, -Infinity, 1, -1, 5e-324, -5e-324, Number.MAX_VALUE, 2 ** 53, 0.1];

export function randomFloat(rng: Prng): number {
  if (rng.bool(0.3)) return rng.pick(SPECIAL_FLOATS);
  return new DataView(rng.bytes(8).buffer).getFloat64(0);
}

export function randomBytes(rng: Prng): Uint8Array {
  const n = rng.int(12);
  const r = rng.int(4);
  if (r === 0) return Buffer.from(rng.bytes(n));
  if (r === 1) {
    const big = rng.bytes(n + 4);
    return big.subarray(2, 2 + n);
  }
  return rng.bytes(n);
}

export function randomScalar(rng: Prng): SyrupValue {
  switch (rng.int(7)) {
    case 0:
      return rng.bool();
    case 1:
      return randomBigint(rng);
    case 2:
      return randomFloat(rng);
    case 3:
      return randomString(rng);
    case 4:
      return rng.bool() ? { kind: 'symbol', name: randomString(rng) } : Object.freeze({ kind: 'symbol', name: randomString(rng) });
    default:
      return randomBytes(rng);
  }
}

/** A random valid SyrupValue of container depth at most maxDepth. */
export function randomValue(rng: Prng, maxDepth: number): SyrupValue {
  if (maxDepth <= 0 || rng.bool(0.45)) return randomScalar(rng);
  switch (rng.int(3)) {
    case 0: {
      const n = rng.int(5);
      const xs: SyrupValue[] = [];
      for (let i = 0; i < n; i++) xs.push(randomValue(rng, maxDepth - 1));
      return xs;
    }
    case 1: {
      const n = rng.int(5);
      const entries: SyrupStructEntry[] = [];
      const seen = new Set<string>();
      for (let i = 0; i < n; i++) {
        const k = randomValue(rng, Math.min(1, maxDepth - 1));
        const kh = toHex(refEncode(k));
        if (seen.has(kh)) continue;
        seen.add(kh);
        entries.push([k, randomValue(rng, maxDepth - 1)]);
      }
      return { kind: 'struct', entries };
    }
    default: {
      const n = rng.int(4);
      const fields: SyrupValue[] = [];
      for (let i = 0; i < n; i++) fields.push(randomValue(rng, maxDepth - 1));
      return { kind: 'record', label: randomValue(rng, maxDepth - 1), fields };
    }
  }
}

// ---------------------------------------------------------------------------
// Stream oracle from decodePrefix on growing prefixes (SYRUP-STREAM-1 .. 3).

export interface StreamOracle {
  /** Absolute end index (exclusive) of each completed value, in order. */
  ends: number[];
  /** Each completed value, as encoded bytes (decodePrefix's value re-encoded with the reference encoder). */
  values: Uint8Array[];
  /** If the stream fails: absolute index of the byte whose delivery fails it, and the error. */
  failure: { at: number; code: SyrupErrorCode; offset: number } | null;
}

export function streamOracle(S: Uint8Array, options: DecodeOptions | undefined): StreamOracle {
  const ends: number[] = [];
  const values: Uint8Array[] = [];
  let s = 0;
  for (;;) {
    // Grow the prefix from s one byte at a time until it is ok or throws.
    let k = 0;
    for (;;) {
      if (s + k > S.length) return { ends, values, failure: null };
      const r = runSyrup(() => decodePrefix(S.subarray(s, s + k), options), 'oracle');
      if (!r.ok) {
        const e = r.error;
        assert.ok(e.offset !== undefined);
        // byte s+k-1 is the trigger; k >= 1 because the empty prefix is incomplete
        return { ends, values, failure: { at: s + k - 1, code: e.code, offset: s + e.offset } };
      }
      if (r.value.status === 'ok') {
        assert.equal(r.value.consumed, k, 'oracle: value completes exactly at the first ok prefix');
        values.push(refEncode(r.value.value));
        s += k;
        ends.push(s);
        break;
      }
      k++;
    }
  }
}

// ---------------------------------------------------------------------------
// Timing for NQ-1 checks (check/ files may read a clock; DET-1 scope note).

function timeOnce(fn: () => void, reps: number): number {
  const t0 = performance.now();
  for (let i = 0; i < reps; i++) fn();
  return performance.now() - t0;
}

/**
 * Runs the workload at n and 8n; asserts that the best-of-several time ratio is < 24.
 * Repeats the small workload so that each timed sample takes at least ~4 ms.
 */
export function assertScaling(make: (n: number) => () => void, n: number, label: string): void {
  const small = make(n);
  const big = make(8 * n);
  small();
  big();
  small();
  const once = timeOnce(small, 1);
  const reps = Math.max(1, Math.min(200, Math.ceil(4 / Math.max(once, 0.01))));
  let ts = Infinity;
  let tb = Infinity;
  for (let i = 0; i < 5; i++) {
    ts = Math.min(ts, timeOnce(small, reps));
    tb = Math.min(tb, timeOnce(big, reps));
  }
  const ratio = tb / Math.max(ts, 1e-3);
  assert.ok(ratio < 24, `${label}: time ratio 8n/n = ${ratio.toFixed(2)} (n: ${ts.toFixed(2)} ms, 8n: ${tb.toFixed(2)} ms, reps ${reps})`);
}
