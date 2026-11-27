// The vector notation of spec/nodes/messages.md ("Vectors" → "Notation"), test side.
import { TABLES } from './vectors.data.ts';
import type { VectorTable } from './vectors.data.ts';
import * as S from '../../syrup/index.ts';
import * as L from '../../locators/index.ts';
import * as C from '../../crypto/index.ts';
import * as M from '../index.ts';

export function hex(s: string): Uint8Array {
  if (s.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(s)) throw new Error(`bad hex: ${s.slice(0, 40)}`);
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
}

export function toHex(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}

export function table(name: string): VectorTable {
  const t = TABLES.find((x) => x.name === name);
  if (t === undefined) throw new Error(`no table ${name}`);
  return t;
}

/** Cell with its surrounding backticks removed (one code span). */
export function code(cell: string): string {
  const m = /^`([\s\S]*)`$/.exec(cell);
  return m ? (m[1] ?? '') : cell;
}

export function col(t: VectorTable, row: readonly string[], name: string): string {
  const i = t.header.indexOf(name);
  if (i < 0) throw new Error(`no column ${name} in ${t.name}`);
  return row[i] ?? '';
}

// ---------- hex cells and {X} expansion ----------

const rawHex = new Map<string, string>();
for (const r of table('K').rows) rawHex.set(code(r[0] ?? ''), code(r[1] ?? ''));
for (const n of ['OP', 'DE', 'MF']) {
  const t = table(n);
  const hc = n === 'MF' ? 'input (hex)' : 'hex';
  for (const r of t.rows) rawHex.set(r[0] ?? '', code(col(t, r, hc)));
}
{
  const t = table('SG');
  for (const r of t.rows) {
    const res = code(col(t, r, 'result'));
    if (/^[0-9a-f{]/.test(res)) rawHex.set(r[0] ?? '', res);
  }
}

{
  const t = table('FR');
  for (const r of t.rows) {
    const cell = col(t, r, 'chunks pushed, in order');
    const parts = [...cell.matchAll(/`([0-9a-f]*)`/g)].map((m) => m[1] ?? '');
    if (parts.length > 0 && !cell.includes('through')) rawHex.set(r[0] ?? '', parts.join(''));
  }
}

const expanded = new Map<string, string>();
export function expand(h: string): string {
  return h.replace(/\{([A-Z_0-9]+)\}/g, (_m, name: string) => expandName(name));
}
export function expandName(name: string): string {
  const done = expanded.get(name);
  if (done !== undefined) return done;
  const r = rawHex.get(name);
  if (r === undefined) throw new Error(`no hex for {${name}}`);
  const e = expand(r);
  expanded.set(name, e);
  return e;
}
export function hexOf(name: string): Uint8Array {
  return hex(expandName(name));
}

// ---------- expression cells ----------

export const SEED_A = '0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20';
export const SEED_B = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
const kpCache = new Map<string, C.KeyPair>();
export function kp(seed: string): C.KeyPair {
  let k = kpCache.get(seed);
  if (k === undefined) { k = C.keyPairFromSeed(hex(seed)); kpCache.set(seed, k); }
  return k;
}
export const LOC_T = L.peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]);
export function nest(k: number): S.SyrupValue {
  let v: S.SyrupValue = [];
  for (let i = 0; i < k; i++) v = [v];
  return v;
}

const baseScope: Record<string, unknown> = {
  hex, toHex, hexOf, nest, kp, A: SEED_A, B: SEED_B, LOC_T,
  symbol: S.symbol, struct: S.struct, record: S.record, encode: S.encode, decode: S.decode, SyrupError: S.SyrupError,
  peerLocator: L.peerLocator, peerToSyrup: L.peerToSyrup, LocatorError: L.LocatorError,
  keyPairFromSeed: C.keyPairFromSeed, verifyValue: C.verifyValue, CryptoError: C.CryptoError,
  publicKeyToSyrup: C.publicKeyToSyrup, signatureToSyrup: C.signatureToSyrup,
  sign: C.sign, verify: C.verify,
  MessageError: M.MessageError, opToSyrup: M.opToSyrup, opFromSyrup: M.opFromSyrup,
  descToSyrup: M.descToSyrup, descFromSyrup: M.descFromSyrup, encodeOp: M.encodeOp, decodeOp: M.decodeOp,
  collectDescriptors: M.collectDescriptors, mapDescriptors: M.mapDescriptors, myLocationRecord: M.myLocationRecord,
  buildStartSession: M.buildStartSession, verifyStartSession: M.verifyStartSession, signEnvelope: M.signEnvelope,
  verifyEnvelope: M.verifyEnvelope, frame: M.frame, createFrameDecoder: M.createFrameDecoder,
};

const typedExpr = new Map<string, string>();
for (const n of ['OP', 'DE']) {
  const t = table(n);
  for (const r of t.rows) typedExpr.set(r[0] ?? '', code(col(t, r, 'typed value')));
}
{
  const t = table('SG');
  for (const r of t.rows) typedExpr.set(r[0] ?? '', code(col(t, r, 'call')));
}
const typedCache = new Map<string, unknown>();

function stripStrings(src: string): string {
  return src.replace(/'(?:[^'\\]|\\.)*'/g, "''");
}

/** The typed value of row `id` (OP, DE) or the value the SG call returns. */
export function typed(id: string): unknown {
  if (typedCache.has(id)) return typedCache.get(id);
  const e = typedExpr.get(id);
  if (e === undefined) throw new Error(`no typed value for ${id}`);
  const v = evaluate(e);
  typedCache.set(id, v);
  return v;
}

/** Evaluates an expression cell with the notation's names in scope. */
export function evaluate(expr: string, extra: Record<string, unknown> = {}): unknown {
  const scope: Record<string, unknown> = { ...baseScope, ...extra };
  for (const m of stripStrings(expr).matchAll(/\b(OP|DE|SG)\d+\b/g)) {
    const id = m[0];
    if (!(id in scope)) scope[id] = typed(id);
  }
  const names = Object.keys(scope);
  const f = new Function(...names, `"use strict"; return (${expr});`);
  const r: unknown = Reflect.apply(f, undefined, names.map((n) => scope[n]));
  return r;
}

// ---------- result cells ----------

export type Expect =
  | { readonly kind: 'throws'; readonly code: string; readonly cause: string | undefined }
  | { readonly kind: 'class'; readonly cls: 'RangeError' | 'TypeError' }
  | { readonly kind: 'crypto'; readonly code: string }
  | { readonly kind: 'value'; readonly expr: string };

export function parseExpect(cell: string): Expect {
  const t = /^throws `([A-Z_]+)`(?:, cause `([A-Z_]+)`)?$/.exec(cell.trim());
  if (t) return { kind: 'throws', code: t[1] ?? '', cause: t[2] };
  if (cell === '`RangeError`' || cell === '`TypeError`') return { kind: 'class', cls: cell === '`RangeError`' ? 'RangeError' : 'TypeError' };
  const c = /^`CryptoError` `([A-Z_]+)`$/.exec(cell);
  if (c) return { kind: 'crypto', code: c[1] ?? '' };
  return { kind: 'value', expr: code(cell) };
}
