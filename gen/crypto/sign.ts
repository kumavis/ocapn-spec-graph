import { createPublicKey, sign as nodeSign, verify as nodeVerify } from 'node:crypto';
import { encode, type EncodeOptions, type SyrupValue } from '../syrup/index.ts';
import { bytesEqual, checkBytes, checkUint8Array, freshCopy, hexToBytes, leToBigInt } from './bytes.ts';
import { genuineState, spkiFor, type PrivateKey } from './keys.ts';
import { L, isPrimeOrderPoint } from './ed25519.ts';

// req: CRYPTO-SIGN-1 — pure Ed25519 (no context, no prehash), 64 bytes R‖S, any message length.
export function sign(privateKey: PrivateKey, message: Uint8Array): Uint8Array {
  // req: CRYPTO-SIGN-2 — key checked first, then message kind.
  const state = genuineState(privateKey);
  const msg = checkUint8Array(message, 'message');
  return freshCopy(nodeSign(null, msg, state.keyObject));
}

// req: CRYPTO-SIGN-3 — key check, then encode (errors propagate), then sign.
export function signValue(privateKey: PrivateKey, value: SyrupValue, options?: EncodeOptions): Uint8Array {
  genuineState(privateKey);
  const bytes = encode(value, options);
  return sign(privateKey, bytes);
}

// The small-order encodings Z1–Z8.
const SMALL_ORDER = [
  '0100000000000000000000000000000000000000000000000000000000000000',
  'ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
  '0000000000000000000000000000000000000000000000000000000000000000',
  '0000000000000000000000000000000000000000000000000000000000000080',
  '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05',
  '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85',
  'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a',
  'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac03fa',
].map(hexToBytes);

// req: CRYPTO-VER-2 — the byte test for the 40 non-canonical encodings.
function isNonCanonical(a: Uint8Array): boolean {
  let middleAllFF = true;
  for (let i = 1; i <= 30; i++) {
    if (a[i] !== 0xff) {
      middleAllFF = false;
      break;
    }
  }
  // y >= p (38 encodings)
  if ((a[31]! & 0x7f) === 0x7f && middleAllFF && a[0]! >= 0xed) return true;
  // x = 0 with x0 = 1: 01 00..00 80 and ec ff..ff ff
  if (a[0] === 0x01 && a[31] === 0x80) {
    let zeros = true;
    for (let i = 1; i <= 30; i++) {
      if (a[i] !== 0) {
        zeros = false;
        break;
      }
    }
    if (zeros) return true;
  }
  if (a[0] === 0xec && a[31] === 0xff && middleAllFF) return true;
  return false;
}

/** verify after argument validation; never throws. */
function verifyChecked(a: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean {
  // req: CRYPTO-VER-1 — condition 1: A is none of Z1–Z8.
  for (const z of SMALL_ORDER) {
    if (bytesEqual(a, z)) return false;
  }
  // req: CRYPTO-VER-1 — condition 3 (strict decoding), the part node:crypto decodes leniently.
  if (isNonCanonical(a)) return false;
  // req: CRYPTO-VER-1 — condition 2: S < L.
  if (leToBigInt(signature.subarray(32, 64)) >= L) return false;
  try {
    // req: CRYPTO-VER-1 — condition 4 (cofactorless equation, canonical R) and the rest of
    // strict decoding, by node:crypto (D3).
    const key = createPublicKey({ key: spkiFor(a), format: 'der', type: 'spki' });
    return nodeVerify(null, message, key, signature) === true;
  } catch {
    return false;
  }
}

// req: CRYPTO-VER-3 — argument checks in order; never throws once they pass.
export function verify(publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean {
  const a = checkBytes(publicKey, 'publicKey', 32, 'PUBLIC_KEY_LENGTH');
  const m = checkUint8Array(message, 'message');
  const s = checkBytes(signature, 'signature', 64, 'SIGNATURE_LENGTH');
  return verifyChecked(a, m, s);
}

// req: CRYPTO-VER-4 — publicKey, then signature, then encode, then verify of the re-encoding.
export function verifyValue(
  publicKey: Uint8Array,
  value: SyrupValue,
  signature: Uint8Array,
  options?: EncodeOptions,
): boolean {
  const a = checkBytes(publicKey, 'publicKey', 32, 'PUBLIC_KEY_LENGTH');
  const s = checkBytes(signature, 'signature', 64, 'SIGNATURE_LENGTH');
  const bytes = encode(value, options);
  return verifyChecked(a, bytes, s);
}

// req: CRYPTO-PKV-3 — argument checks; one decoding and one multiplication by L.
export function isValidPublicKey(publicKey: Uint8Array): boolean {
  const a = checkBytes(publicKey, 'publicKey', 32, 'PUBLIC_KEY_LENGTH');
  return isPrimeOrderPoint(a);
}
