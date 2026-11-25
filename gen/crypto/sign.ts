// Ed25519 signing and strict, cofactorless verification.

import { createPublicKey, sign as nodeSign, verify as nodeVerify } from 'node:crypto';
import { encode, type SyrupValue, type EncodeOptions } from '../syrup/index.ts';
import { checkBytes, checkKind, copyBytes } from './errors.ts';
import { checkPrivateKey, SPKI_PREFIX, type PrivateKey } from './keys.ts';

function signChecked(privateKey: PrivateKey, message: Uint8Array): Uint8Array {
  const material = checkPrivateKey(privateKey);
  // req: CRYPTO-SIGN-1 — pure Ed25519 (algorithm null), deterministic, any length.
  const sig = nodeSign(null, message, material.keyObject);
  return copyBytes(sig);
}

// req: CRYPTO-SIGN-2 — privateKey is checked first, then message.
export function sign(privateKey: PrivateKey, message: Uint8Array): Uint8Array {
  checkPrivateKey(privateKey);
  const msg = checkKind(message, 'message');
  return signChecked(privateKey, msg);
}

// req: CRYPTO-SIGN-3
export function signValue(privateKey: PrivateKey, value: SyrupValue, options?: EncodeOptions): Uint8Array {
  checkPrivateKey(privateKey);
  const bytes = options === undefined ? encode(value) : encode(value, options);
  return signChecked(privateKey, bytes);
}

// req: CRYPTO-VER-2 — the byte test for the 40 non-canonical public key encodings
// (y >= p, or x = 0 with x0 = 1), which node:crypto would decode leniently.
function isNonCanonicalKey(a: Uint8Array): boolean {
  const first = a[0]!;
  const last = a[31]!;
  let middleAllFF = true;
  let middleAllZero = true;
  for (let i = 1; i <= 30; i++) {
    const b = a[i]!;
    if (b !== 0xff) middleAllFF = false;
    if (b !== 0x00) middleAllZero = false;
  }
  if ((last & 0x7f) === 0x7f && middleAllFF && first >= 0xed) return true; // y >= p
  if (first === 0x01 && middleAllZero && last === 0x80) return true; // y = 1, x = 0, x0 = 1
  if (first === 0xec && middleAllFF && last === 0xff) return true; // y = p - 1, x = 0, x0 = 1
  return false;
}

// req: CRYPTO-VER-1 — S < L and the cofactorless equation with canonical R are
// enforced by node:crypto (OpenSSL); strict decoding of A is added in front.
function verifyChecked(publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean {
  const key = copyBytes(publicKey);
  if (isNonCanonicalKey(key)) return false;
  // req: CRYPTO-VER-3 — never throws past validation: platform failures become false.
  try {
    const der = new Uint8Array(SPKI_PREFIX.length + 32);
    der.set(SPKI_PREFIX, 0);
    der.set(key, SPKI_PREFIX.length);
    const keyObject = createPublicKey({ key: Buffer.from(der.buffer), format: 'der', type: 'spki' });
    return nodeVerify(null, message, keyObject, signature) === true;
  } catch {
    return false;
  }
}

// req: CRYPTO-VER-3 — validation order: publicKey (kind, length), message (kind), signature (kind, length).
export function verify(publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean {
  const pk = checkBytes(publicKey, 'publicKey', 32, 'PUBLIC_KEY_LENGTH');
  const msg = checkKind(message, 'message');
  const sig = checkBytes(signature, 'signature', 64, 'SIGNATURE_LENGTH');
  return verifyChecked(pk, msg, sig);
}

// req: CRYPTO-VER-4 — publicKey, then signature, then encode; verifies the re-encoding.
export function verifyValue(
  publicKey: Uint8Array,
  value: SyrupValue,
  signature: Uint8Array,
  options?: EncodeOptions,
): boolean {
  const pk = checkBytes(publicKey, 'publicKey', 32, 'PUBLIC_KEY_LENGTH');
  const sig = checkBytes(signature, 'signature', 64, 'SIGNATURE_LENGTH');
  const bytes = options === undefined ? encode(value) : encode(value, options);
  return verifyChecked(pk, bytes, sig);
}
