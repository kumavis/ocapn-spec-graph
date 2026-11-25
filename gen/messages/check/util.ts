// Assertion helpers shared by the messages checks.
import assert from 'node:assert/strict';
import { SyrupError, isList, isStruct, isRecord, isSymbol } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { LocatorError } from '../../locators/index.ts';
import { MessageError } from '../index.ts';
import type { MessageErrorCode } from '../index.ts';
import { OP_ROWS_REF, DESC_ROWS_REF, RefError } from './ref.ts';

/** Calls `fn` with arguments that may violate its TS parameter types (inside the contract where the Contract says so). */
export function callUnknown(fn: unknown, ...args: unknown[]): unknown {
  if (typeof fn !== 'function') throw new Error('not a function');
  const r: unknown = Reflect.apply(fn, undefined, args);
  return r;
}

export function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  assert.fail('expected a throw');
}

/** Asserts fn throws a MessageError with `code`; if causeCode is given, the cause is a LocatorError (BAD_LOCATOR)
 *  or SyrupError (SYRUP) with that code; otherwise, for codes other than BAD_LOCATOR / SYRUP, cause is undefined. */
export function assertMsgError(fn: () => unknown, code: MessageErrorCode, causeCode?: string | null): MessageError {
  const e = catchError(fn);
  if (!(e instanceof MessageError)) assert.fail(`expected MessageError ${code}, got ${String(e)}`);
  assert.ok(e instanceof Error);
  assert.equal(e.name, 'MessageError');
  assert.equal(e.code, code);
  checkCause(e, causeCode);
  return e;
}

export function checkCause(e: MessageError, causeCode?: string | null): void {
  if (e.code === 'BAD_LOCATOR') {
    assert.ok(e.cause instanceof LocatorError, 'BAD_LOCATOR cause is a LocatorError');
    if (causeCode) assert.equal(e.cause.code, causeCode);
  } else if (e.code === 'SYRUP') {
    assert.ok(e.cause instanceof SyrupError, 'SYRUP cause is a SyrupError');
    if (causeCode) assert.equal(e.cause.code, causeCode);
  } else {
    assert.equal(e.cause, undefined, `no cause on ${e.code}`);
  }
}

/** Compares an implementation error with a reference RefError. */
export function assertMatchesRef(e: unknown, r: RefError, ctx = ''): void {
  if (!(e instanceof MessageError)) assert.fail(`${ctx}: expected MessageError ${r.code}, got ${String(e)}`);
  assert.equal(e.code, r.code, ctx);
  if (r.causeKind === 'locator') {
    assert.ok(e.cause instanceof LocatorError, ctx);
    assert.equal(e.cause.code, r.causeCode, ctx);
  } else if (r.causeKind === 'syrup') {
    assert.ok(e.cause instanceof SyrupError, ctx);
    assert.equal(e.cause.code, r.causeCode, ctx);
  } else {
    assert.equal(e.cause, undefined, ctx);
  }
}

/** Runs impl and reference; they must agree on value (deepStrictEqual) or error code (and cause code). */
export function agree<T>(impl: () => T, ref: () => T, ctx = ''): T | undefined {
  let rv: T | undefined;
  let rerr: RefError | undefined;
  try {
    rv = ref();
  } catch (e) {
    if (!(e instanceof RefError)) throw e;
    rerr = e;
  }
  if (rerr) {
    assertMatchesRef(catchError(impl), rerr, ctx);
    return undefined;
  }
  let iv: T;
  try {
    iv = impl();
  } catch (e) {
    assert.fail(`${ctx}: reference accepted, implementation threw ${String(e)}${e instanceof MessageError ? ` (${e.code})` : ''}`);
  }
  assert.deepStrictEqual(iv, rv, ctx);
  return iv;
}

function isPlainFreshBytes(b: unknown): boolean {
  return b instanceof Uint8Array && Object.getPrototypeOf(b) === Uint8Array.prototype
    && b.byteOffset === 0 && b.buffer.byteLength === b.byteLength;
}

function fieldsOf(type: string): readonly (readonly [string, { readonly k: string }])[] {
  const f = OP_ROWS_REF.get(type) ?? DESC_ROWS_REF.get(type);
  if (!f) assert.fail(`unknown type ${type}`);
  return f;
}

/** MSG-TYPE-1: frozen, prototype Object.prototype, keys exactly type + row fields in order, nested descs too,
 *  gc lists frozen arrays, byte arrays plain and owning their buffer. `args` is not examined. */
export function assertTypedShape(v: unknown, path = 'value'): void {
  assert.ok(typeof v === 'object' && v !== null, `${path} is an object`);
  assert.ok(Object.isFrozen(v), `${path} is frozen`);
  assert.equal(Object.getPrototypeOf(v), Object.prototype, `${path} prototype`);
  const type: unknown = Reflect.get(v, 'type');
  assert.equal(typeof type, 'string');
  if (typeof type !== 'string') return;
  const fields = fieldsOf(type);
  assert.deepStrictEqual(Object.keys(v), ['type', ...fields.map(([n]) => n)], `${path} keys`);
  for (const [name, kind] of fields) {
    const x: unknown = Reflect.get(v, name);
    const p = `${path}.${name}`;
    if (kind.k === 'bytes') assert.ok(isPlainFreshBytes(x), `${p} is a plain owning Uint8Array`);
    else if (kind.k === 'desc') assertTypedShape(x, p);
    else if (kind.k === 'list') {
      assert.ok(Array.isArray(x) && Object.isFrozen(x) && Object.getPrototypeOf(x) === Array.prototype, `${p} frozen array`);
      if (Array.isArray(x)) for (const n of x) assert.equal(typeof n, 'number');
    } else if (kind.k === 'pos' || kind.k === 'mode') assert.equal(typeof x, 'number', p);
    else if (kind.k === 'peer') assert.ok(Object.isFrozen(x), `${p} frozen locator`);
  }
}

/** Collects every Uint8Array in a typed value or Syrup value (not descending into `args` of ops when skipArgs). */
export function allBytes(v: unknown, out: Uint8Array[] = [], seen = new Set<unknown>()): Uint8Array[] {
  if (v instanceof Uint8Array) { out.push(v); return out; }
  if (typeof v !== 'object' || v === null || seen.has(v)) return out;
  seen.add(v);
  if (Array.isArray(v)) { for (const x of v) allBytes(x, out, seen); return out; }
  for (const k of Object.keys(v)) allBytes(Reflect.get(v, k), out, seen);
  return out;
}

/** Asserts that no Uint8Array in `out` shares memory with any in `inp`. */
export function assertNoSharedBytes(out: unknown, inp: unknown, ctx = ''): void {
  const ob = allBytes(out);
  const ib = new Set(allBytes(inp).map((b) => b.buffer));
  for (const b of ob) assert.ok(!ib.has(b.buffer), `${ctx}: output byte array shares a buffer with an argument`);
}

/** A structural snapshot used to show an argument was not mutated. */
export function snapshot(v: unknown, seen = new Set<unknown>()): string {
  if (typeof v === 'bigint') return `${v}n`;
  if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'boolean' || v === undefined || v === null) return String(v);
  if (v instanceof Uint8Array) return `bytes(${Array.from(v).join(',')})`;
  if (typeof v !== 'object') return typeof v;
  if (seen.has(v)) return '<cycle>';
  seen.add(v);
  const fr = Object.isFrozen(v) ? 'F' : '';
  if (Array.isArray(v)) return `${fr}[${v.map((x) => snapshot(x, seen)).join(',')}]`;
  return `${fr}{${Object.keys(v).map((k) => `${k}:${snapshot(Reflect.get(v, k), seen)}`).join(',')}}`;
}

/** Depth-first visit of Syrup containers, used by a few checks. */
export function syrupContainers(v: SyrupValue): number {
  let n = 0;
  const st: SyrupValue[] = [v];
  while (st.length) {
    const x = st.pop()!;
    if (isList(x)) { n++; st.push(...x); } else if (isStruct(x)) { n++; for (const [k, y] of x.entries) st.push(k, y); } else if (isRecord(x)) { n++; st.push(x.label, ...x.fields); } else if (isSymbol(x)) { /* leaf */ }
  }
  return n;
}
