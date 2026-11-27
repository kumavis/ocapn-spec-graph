import { compareBytes, encode } from '../syrup/index.ts';
import { checkBytes, concatBytes, freshCopy } from './bytes.ts';
import { sha256 } from './keys.ts';
import { publicKeyToSyrup } from './wire.ts';
import { obtain32, resolveRandom, type RandomSource } from './random.ts';

// req: CRYPTO-ID-1 — SHA-256(SHA-256(encode(publicKeyToSyrup(publicKey)))), 96-byte preimage.
// req: CRYPTO-ID-2 — only kind and length are checked; any 32 bytes have an ID.
export function publicId(publicKey: Uint8Array): Uint8Array {
  const pk = checkBytes(publicKey, 'publicKey', 32, 'PUBLIC_KEY_LENGTH');
  return sha256(sha256(encode(publicKeyToSyrup(pk))));
}

const PROT0 = new Uint8Array([0x70, 0x72, 0x6f, 0x74, 0x30]);

// req: CRYPTO-SID-1 — SHA-256(SHA-256("prot0" ‖ lower ‖ higher)) by compareBytes.
// req: CRYPTO-SID-2 — symmetric; equal IDs are not an error.
export function sessionId(publicIdA: Uint8Array, publicIdB: Uint8Array): Uint8Array {
  // req: CRYPTO-SID-3 — a, then b.
  const a = checkBytes(publicIdA, 'publicIdA', 32, 'PUBLIC_ID_LENGTH');
  const b = checkBytes(publicIdB, 'publicIdB', 32, 'PUBLIC_ID_LENGTH');
  const [lower, higher] = compareBytes(a, b) <= 0 ? [a, b] : [b, a];
  return sha256(sha256(concatBytes([PROT0, lower, higher])));
}

// req: CRYPTO-CMP-1 — checks a, then b; then compareBytes.
export function comparePublicIds(a: Uint8Array, b: Uint8Array): -1 | 0 | 1 {
  const x = checkBytes(a, 'a', 32, 'PUBLIC_ID_LENGTH');
  const y = checkBytes(b, 'b', 32, 'PUBLIC_ID_LENGTH');
  return compareBytes(x, y);
}

// req: CRYPTO-GIFT-1 — 32 bytes from random, as a new plain array (never the source's array).
export function generateGiftId(random?: RandomSource): Uint8Array {
  const source = resolveRandom(random);
  return freshCopy(obtain32(source));
}
