import type { SyrupList, SyrupValue } from '../syrup/index.ts';
import { CryptoError } from './errors.ts';
import { checkBytes, concatBytes, freshCopy } from './bytes.ts';

const SYM_PUBLIC_KEY = Symbol.for('public-key');
const SYM_ECC = Symbol.for('ecc');
const SYM_CURVE = Symbol.for('curve');
const SYM_ED25519 = Symbol.for('Ed25519');
const SYM_FLAGS = Symbol.for('flags');
const SYM_EDDSA = Symbol.for('eddsa');
const SYM_Q = Symbol.for('q');
const SYM_SIG_VAL = Symbol.for('sig-val');
const SYM_R = Symbol.for('r');
const SYM_S = Symbol.for('s');

function malformed(what: string): CryptoError {
  return new CryptoError('MALFORMED_STRUCTURE', `not the exact ${what} structure`);
}

/** The value as a list of exactly `length` elements, or undefined. Looks at the length first. */
function listOf(value: SyrupValue | undefined, length: number): SyrupList | undefined {
  if (!Array.isArray(value)) return undefined;
  const list: SyrupList = value;
  return list.length === length ? list : undefined;
}

/** A 2-element list whose elements are `===` the two given symbols. */
function isPair(value: SyrupValue | undefined, a: symbol, b: symbol): boolean {
  const l = listOf(value, 2);
  return l !== undefined && l[0] === a && l[1] === b;
}

/** The 32-byte second element of a 2-element list headed by `tag`, or undefined. */
function taggedBytes32(value: SyrupValue | undefined, tag: symbol): Uint8Array | undefined {
  const l = listOf(value, 2);
  if (l === undefined || l[0] !== tag) return undefined;
  const b = l[1];
  return b instanceof Uint8Array && b.byteLength === 32 ? b : undefined;
}

// req: CRYPTO-WIRE-1 — new frozen lists with Symbol.for symbols and a fresh q.
export function publicKeyToSyrup(publicKey: Uint8Array): SyrupValue {
  const pk = checkBytes(publicKey, 'publicKey', 32, 'PUBLIC_KEY_LENGTH');
  return Object.freeze([
    SYM_PUBLIC_KEY,
    Object.freeze([
      SYM_ECC,
      Object.freeze([SYM_CURVE, SYM_ED25519]),
      Object.freeze([SYM_FLAGS, SYM_EDDSA]),
      Object.freeze([SYM_Q, freshCopy(pk)]),
    ]),
  ]);
}

// req: CRYPTO-WIRE-2 — exact structure, every length and symbol checked; O(1).
export function publicKeyFromSyrup(value: SyrupValue): Uint8Array {
  const top = listOf(value, 2);
  if (top === undefined || top[0] !== SYM_PUBLIC_KEY) throw malformed('public-key');
  const e = listOf(top[1], 4);
  if (e === undefined || e[0] !== SYM_ECC) throw malformed('public-key');
  if (!isPair(e[1], SYM_CURVE, SYM_ED25519)) throw malformed('public-key');
  if (!isPair(e[2], SYM_FLAGS, SYM_EDDSA)) throw malformed('public-key');
  const q = taggedBytes32(e[3], SYM_Q);
  if (q === undefined) throw malformed('public-key');
  return freshCopy(q);
}

// req: CRYPTO-WIRE-3 — new frozen lists, r = bytes 0–31 and s = bytes 32–63, fresh copies.
export function signatureToSyrup(signature: Uint8Array): SyrupValue {
  const sig = checkBytes(signature, 'signature', 64, 'SIGNATURE_LENGTH');
  return Object.freeze([
    SYM_SIG_VAL,
    Object.freeze([
      SYM_EDDSA,
      Object.freeze([SYM_R, freshCopy(sig.subarray(0, 32))]),
      Object.freeze([SYM_S, freshCopy(sig.subarray(32, 64))]),
    ]),
  ]);
}

// req: CRYPTO-WIRE-4 — exact structure; r ‖ s as a new 64-byte array; O(1).
export function signatureFromSyrup(value: SyrupValue): Uint8Array {
  const top = listOf(value, 2);
  if (top === undefined || top[0] !== SYM_SIG_VAL) throw malformed('sig-val');
  const e = listOf(top[1], 3);
  if (e === undefined || e[0] !== SYM_EDDSA) throw malformed('sig-val');
  const r = taggedBytes32(e[1], SYM_R);
  if (r === undefined) throw malformed('sig-val');
  const s = taggedBytes32(e[2], SYM_S);
  if (s === undefined) throw malformed('sig-val');
  return concatBytes([r, s]);
}
