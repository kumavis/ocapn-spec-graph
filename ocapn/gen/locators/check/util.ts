// Test-side helpers (Vectors notation: hex, toHex), a deterministic PRNG, and outcome comparison.
import assert from 'node:assert/strict';
import type { SyrupValue } from '../../syrup/index.ts';
import type { Locator, LocatorErrorCode, PeerLocator } from '../index.ts';
import type { Api } from './api.ts';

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

/** Narrows a Syrup field to a byte array (type-only need of vector C45); throws if it is not one. */
export function onlyBytes(v: SyrupValue | undefined): Uint8Array {
  if (!(v instanceof Uint8Array)) throw new Error('expected a Uint8Array field');
  return v;
}

/** mulberry32: deterministic PRNG with a fixed seed. */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  bool(p = 0.5): boolean {
    return this.next() < p;
  }
  pick<T>(xs: readonly T[]): T {
    const x = xs[this.int(xs.length)];
    if (x === undefined) throw new Error('pick from empty');
    return x;
  }
  shuffle<T>(xs: readonly T[]): T[] {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      const t = a[i]!;
      a[i] = a[j]!;
      a[j] = t;
    }
    return a;
  }
}

export type Outcome =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly code: LocatorErrorCode }
  | { readonly ok: false; readonly code: null; readonly error: unknown };

/** Runs f; classifies the result as a value, a LocatorError of `api` (by code), or anything else thrown. */
export function outcome(api: Api, f: () => unknown): Outcome {
  try {
    return { ok: true, value: f() };
  } catch (e) {
    if (e instanceof api.LocatorError) return { ok: false, code: e.code };
    return { ok: false, code: null, error: e };
  }
}

/** Asserts that `f` throws a LocatorError of `api` (also an Error, named 'LocatorError') with `code`. */
export function throwsCode(api: Api, f: () => unknown, code: LocatorErrorCode, what = ''): void {
  let thrown: unknown = undefined;
  let did = false;
  try {
    f();
  } catch (e) {
    thrown = e;
    did = true;
  }
  assert.ok(did, `${what}: expected ${code}, but it returned`);
  assert.ok(thrown instanceof api.LocatorError, `${what}: expected LocatorError ${code}, got ${String(thrown)}`);
  assert.ok(thrown instanceof Error, `${what}: LocatorError must be an Error`);
  assert.equal(thrown.name, 'LocatorError', `${what}: name`);
  assert.equal(thrown.code, code, `${what}: code`);
}

/** Asserts that implementation outcome `got` matches reference outcome `want` (same code, or deep-equal value). */
export function sameOutcome(got: Outcome, want: Outcome, what: string): void {
  if (want.ok) {
    if (!got.ok) {
      assert.fail(`${what}: reference returns, implementation threw ${got.code ?? String('error' in got ? got.error : '')}`);
    }
    assert.deepStrictEqual(got.value, want.value, `${what}: value`);
    return;
  }
  if (want.code === null) throw new Error(`${what}: the reference threw a non-LocatorError: ${String('error' in want ? want.error : '')}`);
  if (got.ok) assert.fail(`${what}: expected ${want.code}, implementation returned`);
  if (got.code === null) assert.fail(`${what}: expected ${want.code}, implementation threw ${String('error' in got ? got.error : '')}`);
  assert.equal(got.code, want.code, what);
}

/** Display a string with escapes, for messages. */
export function show(s: string): string {
  return JSON.stringify(s.length > 200 ? s.slice(0, 200) + '…' : s);
}

/** Narrows a parsed Locator to a PeerLocator (type-only need of vector K13); throws if it is not one. */
export function onlyPeer(x: Locator): PeerLocator {
  if (x.kind !== 'peer') throw new Error('expected a peer locator');
  return x;
}
