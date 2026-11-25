// Public Identifiers, Session IDs, ID comparison and gift IDs.

import { createHash } from 'node:crypto';
import { compareBytes } from '../syrup/index.ts';
import { checkBytes, copyBytes } from './errors.ts';
import { obtain32, resolveRandom, type RandomSource } from './random.ts';

// Syrup ByteArray length prefix of a 32-byte value: ASCII "32:".
const BYTES32_PREFIX = Uint8Array.of(0x33, 0x32, 0x3a);
// ASCII "prot0", raw (no Syrup length prefix).
const PROT0 = Uint8Array.of(0x70, 0x72, 0x6f, 0x74, 0x30);

function sha256d(parts: readonly Uint8Array[]): Uint8Array {
  const inner = createHash('sha256');
  for (const part of parts) inner.update(part);
  const outer = createHash('sha256').update(inner.digest()).digest();
  return copyBytes(outer);
}

// req: CRYPTO-ID-1 — SHA-256(SHA-256("32:" ‖ key)), i.e. of syrup encode(publicKey).
// req: CRYPTO-ID-2 — no point validation: any 32 bytes have an identifier.
export function publicId(publicKey: Uint8Array): Uint8Array {
  const key = copyBytes(checkBytes(publicKey, 'publicKey', 32, 'PUBLIC_KEY_LENGTH'));
  return sha256d([BYTES32_PREFIX, key]);
}

// req: CRYPTO-SID-1, CRYPTO-SID-2 — "prot0" ‖ lower ‖ higher; equal IDs are allowed.
export function sessionId(publicIdA: Uint8Array, publicIdB: Uint8Array): Uint8Array {
  // req: CRYPTO-SID-3 — a, then b.
  const a = copyBytes(checkBytes(publicIdA, 'publicIdA', 32, 'PUBLIC_ID_LENGTH'));
  const b = copyBytes(checkBytes(publicIdB, 'publicIdB', 32, 'PUBLIC_ID_LENGTH'));
  const [lower, higher] = compareBytes(a, b) <= 0 ? [a, b] : [b, a];
  return sha256d([PROT0, lower, higher]);
}

// req: CRYPTO-CMP-1
export function comparePublicIds(a: Uint8Array, b: Uint8Array): -1 | 0 | 1 {
  const x = copyBytes(checkBytes(a, 'a', 32, 'PUBLIC_ID_LENGTH'));
  const y = copyBytes(checkBytes(b, 'b', 32, 'PUBLIC_ID_LENGTH'));
  return compareBytes(x, y);
}

// req: CRYPTO-GIFT-1
export function generateGiftId(random?: RandomSource): Uint8Array {
  return obtain32(resolveRandom(random));
}
