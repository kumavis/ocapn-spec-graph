// Field kinds of MSG-REC-2: the decode column (SyrupValue -> typed) and the
// typed column (typed -> wire value).
import { isList, isRecord } from '../syrup/index.ts';
import type { SyrupValue, SyrupRecord } from '../syrup/index.ts';
import { peerFromSyrup, peerToSyrup } from '../locators/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import {
  publicKeyFromSyrup, publicKeyToSyrup, signatureFromSyrup, signatureToSyrup,
} from '../crypto/index.ts';
import { fail, withCrypto, withLocator } from './errors.ts';

export const MAX_POSITION = 9007199254740991 as const;
export const MAX_GIFT_ID_LENGTH = 1024 as const;
export const CAPTP_VERSION = '1.0' as const;

// ---------- labels ----------

/** The registered-symbol name of a record's label, or undefined (MSG-REC-1). */
export function labelName(rec: SyrupRecord): string | undefined {
  const label = rec.label;
  // req: MSG-REC-1 — labels are registered symbols compared by Symbol.keyFor name
  return typeof label === 'symbol' ? Symbol.keyFor(label) : undefined;
}

/** For desc(D): the record and its label name, or BAD_FIELD_TYPE. */
export function descRecord(v: SyrupValue, field: string): { rec: SyrupRecord; name: string } {
  // req: MSG-REC-2 — desc(D): not a record, or label not a symbol named in D
  if (!isRecord(v)) fail('BAD_FIELD_TYPE', `${field}: not a descriptor record`);
  const name = labelName(v);
  if (name === undefined) fail('BAD_FIELD_TYPE', `${field}: descriptor label is not a symbol`);
  return { rec: v, name };
}

export function checkArity(rec: SyrupRecord, n: number, type: string): readonly SyrupValue[] {
  // req: MSG-DEC-1 — step 3, exact arity
  if (rec.fields.length !== n) fail('WRONG_ARITY', `${type}: expected ${n} fields, got ${rec.fields.length}`);
  return rec.fields;
}

// ---------- integers (MSG-TYPE-2) ----------

// req: MSG-TYPE-2
export function decInt(v: SyrupValue, min: 0 | 1, field: string): number {
  if (typeof v !== 'bigint') fail('BAD_FIELD_TYPE', `${field}: not an Integer`);
  if (v < BigInt(min) || v > 9007199254740991n) fail('OUT_OF_RANGE', `${field}: out of range`);
  return Number(v);
}

// req: MSG-TYPE-2
export function encInt(x: number, min: 0 | 1, field: string): bigint {
  if (!Number.isSafeInteger(x) || x < min) fail('OUT_OF_RANGE', `${field}: out of range`);
  return BigInt(x);
}

// req: MSG-REC-2 — position-or-false
export function decPosOrFalse(v: SyrupValue, field: string): number | false {
  if (v === false) return false;
  return decInt(v, 0, field);
}

// req: MSG-REC-2 — position-or-false
export function encPosOrFalse(x: number | false, field: string): bigint | false {
  if (x === false) return false;
  return encInt(x, 0, field);
}

// req: MSG-REC-2 — list(k)
export function decIntList(v: SyrupValue, min: 0 | 1, field: string): readonly number[] {
  if (!isList(v)) fail('BAD_FIELD_TYPE', `${field}: not a List`);
  const out: number[] = new Array<number>(v.length);
  for (let i = 0; i < v.length; i++) out[i] = decInt(v[i]!, min, field);
  return Object.freeze(out);
}

// req: MSG-REC-2 — list(k)
export function encIntList(x: readonly number[], min: 0 | 1, field: string): readonly bigint[] {
  const out: bigint[] = new Array<bigint>(x.length);
  for (let i = 0; i < x.length; i++) out[i] = encInt(x[i]!, min, field);
  return Object.freeze(out);
}

// ---------- scalars ----------

// req: MSG-REC-2 — version
export function decVersion(v: SyrupValue): string {
  if (typeof v !== 'string') fail('BAD_FIELD_TYPE', 'captpVersion: not a String');
  if (v !== CAPTP_VERSION) fail('UNSUPPORTED_VERSION', 'unsupported CapTP version');
  return v;
}

// req: MSG-REC-2 — version
export function encVersion(x: string): string {
  if (x !== CAPTP_VERSION) fail('UNSUPPORTED_VERSION', 'unsupported CapTP version');
  return x;
}

// req: MSG-REC-2 — text
export function decText(v: SyrupValue, field: string): string {
  if (typeof v !== 'string') fail('BAD_FIELD_TYPE', `${field}: not a String`);
  return v;
}

// req: MSG-REC-2 — bool
export function decBool(v: SyrupValue, field: string): boolean {
  if (typeof v !== 'boolean') fail('BAD_FIELD_TYPE', `${field}: not a Boolean`);
  return v;
}

/** A fresh plain copy of exactly the bytes in the view (MSG-TYPE-1). */
export function copyBytes(b: Uint8Array): Uint8Array {
  // req: MSG-TYPE-1 — new plain Uint8Array owning its buffer
  const out = new Uint8Array(b.byteLength);
  out.set(b);
  return out;
}

// req: MSG-REC-2 — bytes(n) / bytes(lo..hi)
export function decBytes(v: SyrupValue, lo: number, hi: number, field: string): Uint8Array {
  if (!(v instanceof Uint8Array)) fail('BAD_FIELD_TYPE', `${field}: not a ByteArray`);
  if (v.byteLength < lo || v.byteLength > hi) fail('BAD_LENGTH', `${field}: bad length`);
  return copyBytes(v);
}

// req: MSG-REC-2 — bytes(n) / bytes(lo..hi)
export function encBytes(x: Uint8Array, lo: number, hi: number, field: string): Uint8Array {
  if (x.byteLength < lo || x.byteLength > hi) fail('BAD_LENGTH', `${field}: bad length`);
  return copyBytes(x);
}

// req: MSG-REC-2 — pubkey
export function decPubkey(v: SyrupValue): Uint8Array {
  return withCrypto(() => copyBytes(publicKeyFromSyrup(v)));
}

// req: MSG-REC-2 — pubkey
export function encPubkey(x: Uint8Array, field: string): SyrupValue {
  if (x.byteLength !== 32) fail('BAD_LENGTH', `${field}: public key must be 32 bytes`);
  return publicKeyToSyrup(x);
}

// req: MSG-REC-2 — sig
export function decSig(v: SyrupValue): Uint8Array {
  return withCrypto(() => copyBytes(signatureFromSyrup(v)));
}

// req: MSG-REC-2 — sig
export function encSig(x: Uint8Array, field: string): SyrupValue {
  if (x.byteLength !== 64) fail('BAD_LENGTH', `${field}: signature must be 64 bytes`);
  return signatureToSyrup(x);
}

// req: MSG-REC-2 — peer
export function decPeer(v: SyrupValue): PeerLocator {
  return withLocator(() => peerFromSyrup(v));
}

// req: MSG-REC-2 — peer
export function encPeer(x: PeerLocator): SyrupRecord {
  return withLocator(() => peerToSyrup(x));
}
