// Test-side helpers for the crypto checks. Derived from spec/nodes/crypto.md only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CryptoError, type CryptoErrorCode } from '../index.ts';
import { SyrupError, type SyrupErrorCode } from '../../syrup/index.ts';

/** `hex('…')` of the vector notation: a plain Uint8Array from hex digits. */
export function hex(s: string): Uint8Array {
  assert.equal(s.length % 2, 0, `odd hex length: ${s}`);
  assert.match(s, /^[0-9a-fA-F]*$/);
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
}

export function toHex(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}

export function concat(...parts: readonly Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.byteLength;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.byteLength;
  }
  return out;
}

export function ascii(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

export function sha256(b: Uint8Array): Uint8Array {
  return new Uint8Array(createHash('sha256').update(b).digest());
}

export function sha512(b: Uint8Array): Uint8Array {
  return new Uint8Array(createHash('sha512').update(b).digest());
}

/** Calls `fn` with arbitrary (possibly ill-typed) arguments. */
export function callUnknown(fn: Function, ...args: readonly unknown[]): unknown {
  return Reflect.apply(fn, undefined, args);
}

/** Deterministic PRNG (mulberry32) for property tests with fixed seeds. */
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
  int(n: number): number {
    return this.u32() % n;
  }
  bytes(n: number): Uint8Array {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = this.u32() & 0xff;
    return out;
  }
  pick<T>(xs: readonly T[]): T {
    const x = xs[this.int(xs.length)];
    assert.ok(x !== undefined || xs.length > 0);
    return x!;
  }
}

// ---------- Expected errors ----------

export type Expected =
  | { readonly kind: 'TypeError' }
  | { readonly kind: 'RangeError' }
  | { readonly kind: 'CryptoError'; readonly code: CryptoErrorCode }
  | { readonly kind: 'SyrupError'; readonly code: SyrupErrorCode }
  | { readonly kind: 'none' };

export const TYPE: Expected = { kind: 'TypeError' };
export const RANGE: Expected = { kind: 'RangeError' };
export const NONE: Expected = { kind: 'none' };
export function cerr(code: CryptoErrorCode): Expected {
  return { kind: 'CryptoError', code };
}
export function serr(code: SyrupErrorCode): Expected {
  return { kind: 'SyrupError', code };
}

/** Classifies a thrown value into an Expected (codes only, never messages). */
export function classify(e: unknown): Expected | { readonly kind: 'other'; readonly value: unknown } {
  if (e instanceof CryptoError) return { kind: 'CryptoError', code: e.code };
  if (e instanceof SyrupError) return { kind: 'SyrupError', code: e.code };
  if (e instanceof TypeError) return TYPE;
  if (e instanceof RangeError) return RANGE;
  return { kind: 'other', value: e };
}

/** What `fn()` throws, classified; `none` if it returns. */
export function outcome(fn: () => unknown): Expected | { readonly kind: 'other'; readonly value: unknown } {
  try {
    fn();
    return NONE;
  } catch (e) {
    return classify(e);
  }
}

export function assertThrowsExpected(fn: () => unknown, expected: Expected, label = ''): void {
  const got = outcome(fn);
  if (got.kind === 'other') {
    assert.fail(`${label}: expected ${JSON.stringify(expected)}, got unexpected throw ${String(got.value)}`);
  }
  assert.deepEqual(got, expected, label);
}

export function assertCryptoError(fn: () => unknown, code: CryptoErrorCode, label = ''): void {
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof CryptoError, `${label}: not a CryptoError: ${String(e)}`);
    assert.equal(e.code, code, label);
    assert.equal(e.name, 'CryptoError', label);
    return true;
  });
}

export function assertTypeError(fn: () => unknown, label = ''): void {
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof TypeError, `${label}: not a TypeError: ${String(e)}`);
    return true;
  });
}

export function assertRangeError(fn: () => unknown, label = ''): void {
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof RangeError, `${label}: not a RangeError: ${String(e)}`);
    return true;
  });
}

export function assertSyrupError(fn: () => unknown, code: SyrupErrorCode, label = ''): void {
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof SyrupError, `${label}: not a SyrupError: ${String(e)}`);
    assert.equal(e.code, code, label);
    return true;
  });
}

/** CRYPTO-OUT-1 shape: new plain Uint8Array owning its buffer exclusively. */
export function assertPlainOwned(x: unknown, length: number, label = ''): asserts x is Uint8Array {
  assert.ok(x instanceof Uint8Array, `${label}: not a Uint8Array`);
  assert.equal(Object.getPrototypeOf(x), Uint8Array.prototype, `${label}: prototype`);
  assert.equal(x.byteLength, length, `${label}: length`);
  assert.equal(x.byteOffset, 0, `${label}: byteOffset`);
  assert.equal(x.byteLength, x.buffer.byteLength, `${label}: owns whole buffer`);
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function assertBytes(actual: unknown, expectedHex: string, label = ''): void {
  assert.ok(actual instanceof Uint8Array, `${label}: not a Uint8Array`);
  assert.equal(toHex(actual), expectedHex.toLowerCase(), label);
}

/** A copy of `b` placed inside a larger buffer, as a view with nonzero offset. */
export function embedded(b: Uint8Array, before = 3, after = 5, fill = 0xa5): Uint8Array {
  const big = new Uint8Array(before + b.byteLength + after).fill(fill);
  big.set(b, before);
  return big.subarray(before, before + b.byteLength);
}

/** Values that are not `instanceof Uint8Array` (TypeError in a Uint8Array position). */
export function nonUint8Arrays(): readonly unknown[] {
  return [
    undefined,
    null,
    0,
    32,
    32n,
    'x'.repeat(32),
    '00'.repeat(32),
    true,
    Symbol('s'),
    [],
    new Array<number>(32).fill(0),
    {},
    { length: 32, byteLength: 32, byteOffset: 0 },
    new ArrayBuffer(32),
    new DataView(new ArrayBuffer(32)),
    new Uint16Array(16),
    new Int8Array(32),
    new Uint8ClampedArray(32),
    () => new Uint8Array(32),
  ];
}
