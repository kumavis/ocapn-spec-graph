// Test-side helpers for the syrup checks. Derived from spec/nodes/syrup.md only.
// The unit under test is reached only through ../index.ts (BOUND-3).
import assert from 'node:assert/strict';
import { SyrupError } from '../index.ts';
import type { SyrupErrorCode, SyrupList, SyrupValue, SyrupStreamDecoder } from '../index.ts';
import { Buffer } from 'node:buffer';

/** Own list guard (independent of the unit's isList). */
export function isArr(v: SyrupValue): v is SyrupList {
  return Array.isArray(v);
}

// ---------------------------------------------------------------------------
// Bytes

/** Plain Uint8Array from hex digits (the spec's `hex('…')`). */
export function hex(s: string): Uint8Array {
  if (s.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(s)) throw new Error(`bad hex: ${s}`);
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
}

export function toHex(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}

/** Bytes of an ASCII string (throws on non-ASCII, to catch transcription slips). */
export function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c > 0x7f) throw new Error(`non-ASCII in ascii(): ${s}`);
    out[i] = c;
  }
  return out;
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

export function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

/** The float64 whose big-endian bits are the given 16 hex digits. */
export function f64(bitsHex: string): number {
  return new DataView(hex(bitsHex).buffer).getFloat64(0);
}

export function f64bits(x: number): string {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, x);
  return toHex(b);
}

/** The spec's `NaNp`: a NaN with a payload. */
export const NaNp: number = f64('7ff8000000000001');

/** Reference unsigned lexicographic comparison (test oracle). */
export function refCompare(a: Uint8Array, b: Uint8Array): -1 | 0 | 1 {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

export function assertBytes(actual: Uint8Array, expectedHex: string, msg?: string): void {
  assert.equal(toHex(actual), expectedHex, msg);
}

/** SYRUP-TYPE-4 / SYRUP-ENC-16 shape of a returned byte array. */
export function assertOwnedPlainBytes(u: Uint8Array, ...inputs: readonly Uint8Array[]): void {
  assert.equal(Object.getPrototypeOf(u), Uint8Array.prototype, 'must be a plain Uint8Array');
  assert.equal(u.byteOffset, 0, 'byteOffset must be 0');
  assert.equal(u.byteLength, u.buffer.byteLength, 'must own its whole ArrayBuffer');
  for (const i of inputs) assert.notEqual(u.buffer, i.buffer, 'must not share memory with an input');
}

// ---------------------------------------------------------------------------
// Calling with deliberately ill-typed arguments ("through unknown")

export function callUnknown(f: Function, ...args: readonly unknown[]): unknown {
  return Reflect.apply(f, undefined, args);
}

export function pushUnknown(d: SyrupStreamDecoder, chunk: unknown): unknown {
  return Reflect.apply(d.push, d, [chunk]);
}

// ---------------------------------------------------------------------------
// Errors

export function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  assert.fail('expected the call to throw, but it returned');
}

/** Asserts fn throws a SyrupError with exactly this code and offset; returns it. */
export function expectSyrupError(fn: () => unknown, code: SyrupErrorCode, offset: number | undefined, msg?: string): SyrupError {
  const e = catchError(fn);
  if (!(e instanceof SyrupError)) {
    assert.fail(`${msg ?? ''} expected SyrupError ${code}@${String(offset)}, got ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
  }
  assert.deepEqual({ code: e.code, offset: e.offset }, { code, offset }, msg);
  return e;
}

// ---------------------------------------------------------------------------
// Deterministic PRNG (mulberry32), fixed seeds only.

export class Prng {
  #s: number;
  constructor(seed: number) {
    this.#s = seed >>> 0;
  }
  u32(): number {
    this.#s = (this.#s + 0x6d2b79f5) >>> 0;
    let t = this.#s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  /** Integer in [0, n). */
  int(n: number): number {
    return Math.floor((this.u32() / 0x100000000) * n);
  }
  bool(): boolean {
    return (this.u32() & 1) === 1;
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
// Reference encoder (independent test oracle written from SYRUP-ENC-1..12).
// Only for values the generator produces (valid, unique keys).

const te = new TextEncoder();

function pushAscii(out: number[], s: string): void {
  for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
}

function refEnc(v: SyrupValue, out: number[]): void {
  if (typeof v === 'boolean') {
    out.push(v ? 0x74 : 0x66);
  } else if (typeof v === 'bigint') {
    pushAscii(out, v < 0n ? `${-v}-` : `${v}+`);
  } else if (typeof v === 'number') {
    out.push(0x44);
    const b = Number.isNaN(v) ? hex('7ff8000000000000') : hex(f64bits(v));
    for (const x of b) out.push(x);
  } else if (typeof v === 'string') {
    const b = te.encode(v);
    pushAscii(out, `${b.length}"`);
    for (const x of b) out.push(x);
  } else if (v instanceof Uint8Array) {
    pushAscii(out, `${v.byteLength}:`);
    for (const x of v) out.push(x);
  } else if (isArr(v)) {
    out.push(0x5b);
    for (const e of v) refEnc(e, out);
    out.push(0x5d);
  } else {
    if (v.kind === 'symbol') {
      const b = te.encode(v.name);
      pushAscii(out, `${b.length}'`);
      for (const x of b) out.push(x);
    } else if (v.kind === 'record') {
      out.push(0x3c);
      refEnc(v.label, out);
      for (const f of v.fields) refEnc(f, out);
      out.push(0x3e);
    } else {
      const es = v.entries.map(([k, val]) => ({ k: refEncode(k), val: refEncode(val) }));
      es.sort((a, b) => refCompare(a.k, b.k));
      out.push(0x7b);
      for (let i = 0; i < es.length; i++) {
        const e = es[i];
        const prev = es[i - 1];
        if (e === undefined) continue;
        if (prev !== undefined && refCompare(prev.k, e.k) === 0) throw new Error('refEncode: duplicate key');
        for (const x of e.k) out.push(x);
        for (const x of e.val) out.push(x);
      }
      out.push(0x7d);
    }
  }
}

export function refEncode(v: SyrupValue): Uint8Array {
  const out: number[] = [];
  refEnc(v, out);
  return Uint8Array.from(out);
}

/** The value decode(encode(v)) must deep-equal (SYRUP-DEC-17 normalisations). */
export function normalize(v: SyrupValue): SyrupValue {
  if (typeof v !== 'object') return v;
  if (v instanceof Uint8Array) return Uint8Array.from(v);
  if (isArr(v)) return v.map((e) => normalize(e));
  if (v.kind === 'symbol') return { kind: 'symbol', name: v.name };
  if (v.kind === 'record') return { kind: 'record', label: normalize(v.label), fields: v.fields.map((f) => normalize(f)) };
  const es = v.entries.map(([k, val]) => ({ enc: refEncode(k), k: normalize(k), val: normalize(val) }));
  es.sort((a, b) => refCompare(a.enc, b.enc));
  return { kind: 'struct', entries: es.map((e) => [e.k, e.val] as const) };
}

// ---------------------------------------------------------------------------
// Random value generator

const SPECIAL_FLOATS: readonly number[] = [0, -0, 1, -1, NaN, Infinity, -Infinity, 5e-324, -5e-324, Number.MAX_VALUE, 8.2, 0.1, 2 ** 53];

function randString(r: Prng): string {
  const n = r.int(8);
  let s = '';
  for (let i = 0; i < n; i++) {
    const kind = r.int(6);
    let cp: number;
    if (kind === 0) cp = 0x20 + r.int(0x5f);
    else if (kind === 1) cp = r.int(0x80);
    else if (kind === 2) cp = 0x80 + r.int(0x780);
    else if (kind === 3) cp = r.pick([0, 0xfeff, 0xfffe, 0xffff, 0x10ffff, 0xd7ff, 0xe000]);
    else if (kind === 4) cp = 0x10000 + r.int(0x100000);
    else {
      cp = 0x800 + r.int(0xf800);
      if (cp >= 0xd800 && cp <= 0xdfff) cp = 0x41;
    }
    s += String.fromCodePoint(cp);
  }
  return s;
}

function randBigint(r: Prng): bigint {
  const k = r.int(4);
  if (k === 0) return BigInt(r.int(21) - 10);
  let digits = String(1 + r.int(9));
  const len = k === 1 ? r.int(5) : k === 2 ? r.int(25) : r.int(60);
  for (let i = 0; i < len; i++) digits += String(r.int(10));
  const n = BigInt(digits);
  return r.bool() ? -n : n;
}

function randFloat(r: Prng): number {
  if (r.bool()) return r.pick(SPECIAL_FLOATS);
  const b = r.bytes(8);
  return new DataView(b.buffer).getFloat64(0); // may be any NaN: encode must canonicalise
}

export interface GenOptions {
  /** Produce Buffers and offset subarray views too (encode only accepts them; decode returns plain). */
  readonly exoticBytes: boolean;
}

export function randValue(r: Prng, depth: number, opts: GenOptions = { exoticBytes: false }): SyrupValue {
  const k = r.int(depth > 0 ? 11 : 7);
  switch (k) {
    case 0:
      return r.bool();
    case 1:
      return randBigint(r);
    case 2:
      return randFloat(r);
    case 3:
      return randString(r);
    case 4:
      return { kind: 'symbol', name: randString(r) };
    case 5:
    case 6: {
      const b = r.bytes(r.int(12));
      if (opts.exoticBytes && r.int(3) === 0) {
        const big = concat(r.bytes(3), b, r.bytes(2));
        return big.subarray(3, 3 + b.length);
      }
      if (opts.exoticBytes && r.int(3) === 0) return Buffer.from(b);
      return b;
    }
    case 7: {
      const n = r.int(5);
      const out: SyrupValue[] = [];
      for (let i = 0; i < n; i++) out.push(randValue(r, depth - 1, opts));
      return out;
    }
    case 8:
    case 9: {
      const n = r.int(5);
      const seen = new Set<string>();
      const entries: (readonly [SyrupValue, SyrupValue])[] = [];
      for (let i = 0; i < n; i++) {
        const key = r.int(3) === 0 ? randValue(r, depth - 1, opts) : randString(r);
        const h = toHex(refEncode(key));
        if (seen.has(h)) continue;
        seen.add(h);
        entries.push([key, randValue(r, depth - 1, opts)]);
      }
      return { kind: 'struct', entries };
    }
    default: {
      const n = r.int(4);
      const fields: SyrupValue[] = [];
      for (let i = 0; i < n; i++) fields.push(randValue(r, depth - 1, opts));
      const label = r.int(3) === 0 ? randValue(r, depth - 1, opts) : { kind: 'symbol' as const, name: randString(r) };
      return { kind: 'record', label, fields };
    }
  }
}

// ---------------------------------------------------------------------------
// Value builders

/** n nested empty lists, built iteratively. */
export function nestedLists(n: number): SyrupValue {
  let v: SyrupValue = [];
  for (let i = 1; i < n; i++) v = [v];
  return v;
}

// ---------------------------------------------------------------------------
// Inspection of decoded values (SYRUP-TYPE-2, SYRUP-TYPE-3)

function ownKeysSorted(o: object): string[] {
  return Object.keys(o).sort();
}

function checkPlainArray(a: unknown, what: string): unknown[] {
  if (!Array.isArray(a)) assert.fail(`${what} must be an array`);
  assert.equal(Object.getPrototypeOf(a), Array.prototype, `${what}: prototype must be Array.prototype`);
  for (let i = 0; i < a.length; i++) assert.ok(Object.hasOwn(a, i), `${what}: hole at ${i}`);
  assert.ok(Object.isFrozen(a), `${what} must be frozen`);
  const out: unknown[] = [];
  for (const x of a) out.push(x);
  return out;
}

/** Walks a decoded value and asserts the shape/frozenness rules of SYRUP-TYPE-1..4. */
export function assertDecodedShape(v: unknown, ...inputs: readonly Uint8Array[]): void {
  const stack: unknown[] = [v];
  while (stack.length > 0) {
    const x = stack.pop();
    if (typeof x === 'boolean' || typeof x === 'bigint' || typeof x === 'number' || typeof x === 'string') continue;
    if (x instanceof Uint8Array) {
      assertOwnedPlainBytes(x, ...inputs);
      if (x.length > 0) assert.equal(Object.isFrozen(x), false, 'decoded Uint8Array must not be frozen');
      continue;
    }
    if (Array.isArray(x)) {
      for (const e of checkPlainArray(x, 'list')) stack.push(e);
      continue;
    }
    if (typeof x !== 'object' || x === null) assert.fail(`unexpected decoded value ${String(x)}`);
    assert.equal(Object.getPrototypeOf(x), Object.prototype, 'decoded object prototype');
    assert.ok(Object.isFrozen(x), 'decoded object must be frozen');
    if (!('kind' in x)) assert.fail('decoded object without kind');
    if (x.kind === 'symbol') {
      assert.deepEqual(ownKeysSorted(x), ['kind', 'name']);
      assert.ok('name' in x && typeof x.name === 'string');
    } else if (x.kind === 'struct') {
      assert.deepEqual(ownKeysSorted(x), ['entries', 'kind']);
      if (!('entries' in x)) assert.fail('no entries');
      for (const pair of checkPlainArray(x.entries, 'entries')) {
        const p = checkPlainArray(pair, 'entry pair');
        assert.equal(p.length, 2, 'entry pair length');
        stack.push(p[0], p[1]);
      }
    } else if (x.kind === 'record') {
      assert.deepEqual(ownKeysSorted(x), ['fields', 'kind', 'label']);
      if (!('fields' in x) || !('label' in x)) assert.fail('record shape');
      stack.push(x.label);
      for (const f of checkPlainArray(x.fields, 'fields')) stack.push(f);
    } else {
      assert.fail(`unexpected kind ${String(x.kind)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Timing (checks only; DET-1 does not apply here)

export function minTime(fn: () => void, runs: number): number {
  let best = Infinity;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    fn();
    const dt = performance.now() - t0;
    if (dt < best) best = dt;
  }
  return best;
}

/**
 * NQ-1: time at n and 8n (after warm-up, min of several runs); ratio must be < 24.
 * `make(n)` prepares inputs outside the timed region and returns the timed work.
 */
export function assertScales(make: (n: number) => () => void, n: number, runs = 5): void {
  const small = make(n);
  const big = make(8 * n);
  small();
  big();
  const ts = minTime(small, runs);
  const tb = minTime(big, runs);
  const ratio = tb / Math.max(ts, 1);
  assert.ok(ratio < 24, `time ratio 8n/n = ${ratio.toFixed(2)} (n: ${ts.toFixed(2)} ms, 8n: ${tb.toFixed(2)} ms)`);
}
