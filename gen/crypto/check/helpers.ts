// Shared test helpers for the crypto checks (not a test file).
import assert from 'node:assert/strict';
import { CryptoError } from '../index.ts';
import { SyrupError } from '../../syrup/index.ts';
import type { CryptoErrorCode } from '../index.ts';
import type { SyrupErrorCode } from '../../syrup/index.ts';

export { hex, toHex } from './ref.ts';

/** Calls `fn` with arguments of any type, for "through unknown" vectors (no casts needed). */
export function callUnknown(fn: Function, ...args: unknown[]): unknown {
  return Reflect.apply(fn, undefined, args);
}

export function isCryptoError(e: unknown, code: CryptoErrorCode): boolean {
  return e instanceof CryptoError && e instanceof Error && e.code === code && e.name === 'CryptoError';
}

export function throwsCrypto(fn: () => unknown, code: CryptoErrorCode, msg?: string): void {
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof CryptoError, `${msg ?? ''}: expected CryptoError ${code}, got ${String(e)}`);
    assert.equal(e.code, code, msg);
    return true;
  });
}

export function throwsSyrup(fn: () => unknown, code: SyrupErrorCode, msg?: string): void {
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof SyrupError, `${msg ?? ''}: expected SyrupError ${code}, got ${String(e)}`);
    assert.equal(e.code, code, msg);
    return true;
  });
}

export function throwsType(fn: () => unknown, msg?: string): void {
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof TypeError, `${msg ?? ''}: expected TypeError, got ${String(e)}`);
    return true;
  });
}

export function throwsRange(fn: () => unknown, msg?: string): void {
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof RangeError, `${msg ?? ''}: expected RangeError, got ${String(e)}`);
    return true;
  });
}

/** Expected outcome descriptor for error-order tests. */
export type Expect =
  | { readonly kind: 'type' }
  | { readonly kind: 'crypto'; readonly code: CryptoErrorCode }
  | { readonly kind: 'syrup'; readonly code: SyrupErrorCode }
  | { readonly kind: 'range' };

export function throwsExpect(fn: () => unknown, ex: Expect, msg?: string): void {
  switch (ex.kind) {
    case 'type':
      throwsType(fn, msg);
      return;
    case 'crypto':
      throwsCrypto(fn, ex.code, msg);
      return;
    case 'syrup':
      throwsSyrup(fn, ex.code, msg);
      return;
    case 'range':
      throwsRange(fn, msg);
      return;
  }
}

/** CRYPTO-OUT-1: a plain Uint8Array that owns its whole ArrayBuffer. */
export function assertPlainOwned(x: unknown, len?: number, msg?: string): asserts x is Uint8Array {
  assert.ok(x instanceof Uint8Array, `${msg ?? ''}: not a Uint8Array`);
  assert.equal(Object.getPrototypeOf(x), Uint8Array.prototype, `${msg ?? ''}: prototype`);
  assert.equal(x.byteOffset, 0, `${msg ?? ''}: byteOffset`);
  assert.equal(x.byteLength, x.buffer.byteLength, `${msg ?? ''}: owns buffer`);
  if (len !== undefined) assert.equal(x.length, len, `${msg ?? ''}: length`);
}

/** No two of these share memory. */
export function assertNoSharing(results: readonly Uint8Array[], others: readonly Uint8Array[], msg?: string): void {
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r === undefined) continue;
    for (const o of others) assert.notEqual(r.buffer, o.buffer, `${msg ?? ''}: result ${i} shares memory with argument`);
    for (let j = 0; j < results.length; j++) {
      const s = results[j];
      if (j !== i && s !== undefined) assert.notEqual(r.buffer, s.buffer, `${msg ?? ''}: results ${i}/${j} share memory`);
    }
  }
}

export function bytesEq(a: Uint8Array, b: Uint8Array, msg?: string): void {
  assert.equal(Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('hex'), Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('hex'), msg);
}

/** A Uint8Array view at offset 7 inside a larger buffer filled with junk, holding `b`. */
export function viewOf(b: Uint8Array, junk = 0xa5): Uint8Array {
  const big = new Uint8Array(b.length + 13).fill(junk);
  big.set(b, 7);
  return big.subarray(7, 7 + b.length);
}

/** A Buffer copy of b (a Uint8Array subclass). */
export function bufferOf(b: Uint8Array): Uint8Array {
  return Buffer.from(b);
}

export interface FixedSource {
  (length: number): Uint8Array;
  readonly calls: unknown[][];
  readonly returned: Uint8Array[];
}

/** G-table `fixed(h)`: records each call's arguments and returns a fresh copy of the bytes. */
export function fixed(bytes: Uint8Array): FixedSource {
  const calls: unknown[][] = [];
  const returned: Uint8Array[] = [];
  const f = function (...args: unknown[]): Uint8Array {
    calls.push(args);
    const r = Uint8Array.from(bytes);
    returned.push(r);
    return r;
  };
  return Object.assign(f, { calls, returned });
}
