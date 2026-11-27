// Assertion helpers shared by the check files.
import assert from 'node:assert/strict';
import * as S from '../../syrup/index.ts';
import * as L from '../../locators/index.ts';
import * as C from '../../crypto/index.ts';
import { MessageError } from '../index.ts';
import { OP_ROWS, DESC_ROWS, RefError } from './ref.ts';

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null;
}

/** Asserts that e is a MessageError with the code, and the cause rule of MSG-ERR-1. */
export function assertMsgErr(e: unknown, code: string, cause?: string, label = ''): void {
  assert.ok(e instanceof MessageError, `${label}: expected MessageError ${code}, got ${String(e)}`);
  assert.ok(e instanceof Error, label);
  assert.equal(e.name, 'MessageError', label);
  assert.equal(e.code, code, `${label}: code`);
  const c: unknown = e.cause;
  if (code === 'BAD_LOCATOR') assert.ok(c instanceof L.LocatorError, `${label}: cause must be a LocatorError`);
  else if (code === 'BAD_CRYPTO') assert.ok(c instanceof C.CryptoError, `${label}: cause must be a CryptoError`);
  else if (code === 'SYRUP') assert.ok(c instanceof S.SyrupError, `${label}: cause must be a SyrupError`);
  else assert.equal(c, undefined, `${label}: code ${code} carries no cause`);
  if (cause !== undefined) {
    assert.ok(isObj(c), `${label}: cause expected`);
    assert.equal(c['code'], cause, `${label}: cause code`);
  }
}

export function throwsMsg(f: () => unknown, code: string, cause?: string, label = ''): MessageError {
  let caught: unknown = undefined;
  let threw = false;
  try {
    f();
  } catch (e) {
    threw = true;
    caught = e;
  }
  assert.ok(threw, `${label}: expected throw ${code}`);
  assertMsgErr(caught, code, cause, label);
  // narrow: assertMsgErr checked instanceof MessageError
  return caught as MessageError;
}

export function assertMatchesRef(e: unknown, r: RefError, label = ''): void {
  if (r.altCause !== undefined && isObj(e) && isObj(e['cause']) && e['cause']['code'] === r.altCause) {
    assertMsgErr(e, r.code, r.altCause, label);
    return;
  }
  assertMsgErr(e, r.code, r.cause, label);
}

/** Either result r (from the reference) or its error, compared with what f does. */
export function compareWithRef(f: () => unknown, ref: { ok: true; value: unknown } | { ok: false; err: RefError }, label = ''): unknown {
  let got: unknown;
  try {
    got = f();
  } catch (e) {
    if (ref.ok) assert.fail(`${label}: unexpected throw ${String(e)} ${isObj(e) ? String(e['code']) : ''}`);
    assertMatchesRef(e, ref.err, label);
    return undefined;
  }
  if (!ref.ok) assert.fail(`${label}: expected ${ref.err.code}${ref.err.cause ? `/${ref.err.cause}` : ''}, got a result`);
  return got;
}

function checkBytes(b: unknown, label: string): void {
  assert.ok(b instanceof Uint8Array, `${label}: Uint8Array`);
  assert.equal(Object.getPrototypeOf(b), Uint8Array.prototype, `${label}: plain Uint8Array`);
  assert.equal(b.byteOffset, 0, `${label}: byteOffset`);
  assert.equal(b.buffer.byteLength, b.byteLength, `${label}: owns its buffer`);
}

/** MSG-TYPE-1: frozen plain object with exactly the row's properties, recursively. */
export function checkTypeShape(x: unknown, label = 'value', args?: unknown): void {
  assert.ok(isObj(x), `${label}: object`);
  assert.ok(Object.isFrozen(x), `${label}: frozen`);
  assert.equal(Object.getPrototypeOf(x), Object.prototype, `${label}: plain object`);
  const type = x['type'];
  assert.equal(typeof type, 'string', `${label}: type`);
  const row = OP_ROWS[String(type)] ?? DESC_ROWS[String(type)];
  assert.ok(row !== undefined, `${label}: known type ${String(type)}`);
  assert.deepEqual(Object.keys(x).sort(), ['type', ...row.map(([n]) => n)].sort(), `${label}: own enumerable properties`);
  for (const [name, kind] of row) {
    const v: unknown = x[name];
    const l = `${label}.${name}`;
    switch (kind.k) {
      case 'bytes': case 'pubkey': case 'sig': checkBytes(v, l); break;
      case 'list':
        assert.ok(Array.isArray(v), l);
        assert.ok(Object.isFrozen(v), `${l}: frozen`);
        break;
      case 'desc': checkTypeShape(v, l); break;
      case 'descOrFalse': if (v !== false) checkTypeShape(v, l); break;
      case 'args': if (args !== undefined) assert.equal(v, args, `${l}: the very list`); break;
      default: break;
    }
  }
}

/** Collects every Uint8Array reachable inside a value (to check no memory sharing). */
export function allBytes(x: unknown, out: Uint8Array[] = [], seen = new Set<unknown>()): Uint8Array[] {
  if (x instanceof Uint8Array) { out.push(x); return out; }
  if (!isObj(x) || seen.has(x)) return out;
  seen.add(x);
  for (const v of Object.values(x)) allBytes(v, out, seen);
  return out;
}

export function sharesMemory(a: Uint8Array, b: Uint8Array): boolean {
  return a.buffer === b.buffer;
}

export function bitFlip(b: Uint8Array, bit: number): Uint8Array {
  const c = new Uint8Array(b);
  const i = Math.floor(bit / 8) % c.length;
  c[i] = (c[i] ?? 0) ^ (1 << (bit % 8));
  return c;
}

export function concat(parts: readonly Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export function errCode(e: unknown): string {
  return isObj(e) && typeof e['code'] === 'string' ? e['code'] : String(e);
}

/**
 * Runs f and returns its value; anything f throws other than an assertion becomes an assertion
 * failure, so that a unit throwing where a value is due fails the test by assertion (a unit
 * that does not know a row yet throws its own error there).
 */
export function noThrow<T>(f: () => T, label = ''): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof assert.AssertionError) throw e;
    assert.fail(`${label}: unexpected throw ${e instanceof Error ? e.name : typeof e} ${errCode(e)}`);
  }
}
