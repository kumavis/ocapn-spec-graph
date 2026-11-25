// Ed25519 key pairs: derivation from a seed and the opaque PrivateKey class.

import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { CryptoError, checkBytes, copyBytes } from './errors.ts';
import { obtain32, resolveRandom, type RandomSource } from './random.ts';

// PKCS#8 wrapping of a raw 32-byte Ed25519 seed (RFC 8410).
const PKCS8_PREFIX = Uint8Array.of(
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
);
// SubjectPublicKeyInfo wrapping of a raw 32-byte Ed25519 public key (RFC 8410).
export const SPKI_PREFIX = Uint8Array.of(
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
);

interface KeyMaterial {
  readonly keyObject: KeyObject;
  readonly publicKey: Uint8Array;
}

// Material handed to the constructor by the module-internal factory only.
let pendingMaterial: KeyMaterial | undefined;

let isGenuine: (value: unknown) => value is PrivateKey;
let materialOf: (key: PrivateKey) => KeyMaterial;
let createKey: (material: KeyMaterial) => PrivateKey;

// req: CRYPTO-PRIV-1, CRYPTO-PRIV-2, CRYPTO-PRIV-5 — no own properties, no static members, no `kind`.
export class PrivateKey {
  // req: CRYPTO-PRIV-2 — key material lives only in #private state.
  readonly #material: KeyMaterial;

  private constructor() {
    const material = pendingMaterial;
    pendingMaterial = undefined;
    if (material === undefined) {
      // req: CRYPTO-PRIV-1 — the constructor is not callable from outside.
      throw new TypeError('PrivateKey cannot be constructed directly');
    }
    this.#material = material;
    Object.freeze(this); // req: CRYPTO-PRIV-2
  }

  // req: CRYPTO-PRIV-3
  toJSON(): never {
    throw new CryptoError('PRIVATE_KEY_EXPORT', 'a PrivateKey cannot be serialised');
  }

  // req: CRYPTO-PRIV-4
  get [Symbol.toStringTag](): string {
    return 'PrivateKey';
  }

  // req: CRYPTO-PRIV-4
  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return 'PrivateKey <redacted>';
  }

  static {
    // req: CRYPTO-PRIV-1 — the brand check: only instances that carry #material.
    isGenuine = (value: unknown): value is PrivateKey =>
      typeof value === 'object' && value !== null && #material in value;
    materialOf = (key: PrivateKey): KeyMaterial => key.#material;
    createKey = (material: KeyMaterial): PrivateKey => {
      pendingMaterial = material;
      try {
        return new PrivateKey();
      } finally {
        pendingMaterial = undefined;
      }
    };
  }
}

Object.freeze(PrivateKey.prototype);
Object.freeze(PrivateKey);

// req: CRYPTO-PRIV-1, CRYPTO-SIGN-2, CRYPTO-KEY-5
export function checkPrivateKey(value: unknown): KeyMaterial {
  if (!isGenuine(value)) {
    throw new TypeError('privateKey must be a genuine PrivateKey');
  }
  return materialOf(value);
}

export interface KeyPair {
  readonly publicKey: Uint8Array;
  readonly privateKey: PrivateKey;
}

// req: CRYPTO-KEY-1 — RFC 8032 5.1.5 derivation, done by node:crypto from the seed.
function deriveFromValidSeed(seed: Uint8Array): KeyPair {
  const der = new Uint8Array(PKCS8_PREFIX.length + 32);
  der.set(PKCS8_PREFIX, 0);
  der.set(seed, PKCS8_PREFIX.length);
  const keyObject = createPrivateKey({ key: Buffer.from(der.buffer), format: 'der', type: 'pkcs8' });
  der.fill(0);
  const spki = createPublicKey(keyObject).export({ format: 'der', type: 'spki' });
  const raw = new Uint8Array(32);
  raw.set(spki.subarray(SPKI_PREFIX.length, SPKI_PREFIX.length + 32));
  // req: CRYPTO-KEY-4 — the key keeps its own copy of the public key bytes.
  const privateKey = createKey({ keyObject, publicKey: raw });
  // req: CRYPTO-KEY-3 — frozen plain object, publicKey then privateKey; publicKey is a separate copy.
  return Object.freeze({ publicKey: copyBytes(raw), privateKey });
}

// req: CRYPTO-KEY-2
export function keyPairFromSeed(seed: Uint8Array): KeyPair {
  const valid = checkBytes(seed, 'seed', 32, 'SEED_LENGTH');
  return deriveFromValidSeed(copyBytes(valid));
}

// req: CRYPTO-KEY-6
export function generateKeyPair(random?: RandomSource): KeyPair {
  const source = resolveRandom(random);
  const seed = obtain32(source);
  try {
    return deriveFromValidSeed(seed);
  } finally {
    seed.fill(0);
  }
}

// req: CRYPTO-KEY-5
export function publicKeyOf(privateKey: PrivateKey): Uint8Array {
  return copyBytes(checkPrivateKey(privateKey).publicKey);
}
