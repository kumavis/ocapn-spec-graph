import { createHash, createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { CryptoError } from './errors.ts';
import { checkBytes, concatBytes, freshCopy, hexToBytes } from './bytes.ts';
import { obtain32, resolveRandom, type RandomSource } from './random.ts';

interface KeyState {
  readonly keyObject: KeyObject;
  readonly publicKey: Uint8Array;
}

const PKCS8_ED25519_PREFIX = hexToBytes('302e020100300506032b657004220420');
const SPKI_ED25519_PREFIX = hexToBytes('302a300506032b6570032100');

let minting: KeyState | undefined;
let mint: (state: KeyState) => PrivateKey;
let stateOf: (value: unknown) => KeyState | undefined;

/**
 * An opaque Ed25519 private key. Its key material lives only in #private state, which no
 * property, JSON, structuredClone, util.inspect or syrup encode can reach.
 */
// req: CRYPTO-PRIV-2 — no own properties; structuredClone yields an empty object.
// req: CRYPTO-PRIV-4 — #private state is never rendered by util.inspect / format / String.
// req: CRYPTO-PRIV-5 — a class instance is not a SyrupValue shape, so encode rejects it.
export class PrivateKey {
  #state: KeyState;

  private constructor() {
    // req: CRYPTO-PRIV-1 — only keyPairFromSeed / generateKeyPair create instances.
    if (minting === undefined) throw new TypeError('PrivateKey cannot be constructed directly');
    this.#state = minting;
    minting = undefined;
  }

  // req: CRYPTO-PRIV-3 — serialising a private key always throws.
  toJSON(): never {
    throw new CryptoError('PRIVATE_KEY_EXPORT', 'a PrivateKey cannot be serialised');
  }

  static {
    mint = (state: KeyState): PrivateKey => {
      minting = state;
      try {
        const key = new PrivateKey();
        Object.freeze(key);
        return key;
      } finally {
        minting = undefined;
      }
    };
    stateOf = (value: unknown): KeyState | undefined =>
      typeof value === 'object' && value !== null && #state in value ? value.#state : undefined;
  }
}

/** The state of a genuine PrivateKey; TypeError otherwise. */
// req: CRYPTO-PRIV-1 — anything but a genuine key (e.g. {}, null, a structuredClone) is a TypeError.
export function genuineState(privateKey: unknown): KeyState {
  const state = stateOf(privateKey);
  if (state === undefined) throw new TypeError('privateKey must be a genuine PrivateKey');
  return state;
}

export interface KeyPair {
  readonly publicKey: Uint8Array;
  readonly privateKey: PrivateKey;
}

// req: CRYPTO-KEY-1 — RFC 8032 section 5.1.5 derivation from the 32 seed bytes (via node:crypto).
function derive(seed: Uint8Array): KeyPair {
  const keyObject = createPrivateKey({
    key: Buffer.from(concatBytes([PKCS8_ED25519_PREFIX, seed])),
    format: 'der',
    type: 'pkcs8',
  });
  const spki = createPublicKey(keyObject).export({ format: 'der', type: 'spki' });
  // req: CRYPTO-KEY-4 — the key keeps its own copy of the public key.
  const publicKey = freshCopy(spki.subarray(SPKI_ED25519_PREFIX.length));
  const privateKey = mint({ keyObject, publicKey });
  // req: CRYPTO-KEY-3 — a new frozen object with exactly publicKey and privateKey.
  return Object.freeze({ publicKey: freshCopy(publicKey), privateKey });
}

export function keyPairFromSeed(seed: Uint8Array): KeyPair {
  // req: CRYPTO-KEY-2
  const s = checkBytes(seed, 'seed', 32, 'SEED_LENGTH');
  // req: CRYPTO-KEY-4 — copy the seed before use; later mutation has no effect.
  return derive(freshCopy(s));
}

// req: CRYPTO-KEY-6 — keyPairFromSeed(random(32)); default systemRandom.
export function generateKeyPair(random?: RandomSource): KeyPair {
  const source = resolveRandom(random);
  return derive(obtain32(source));
}

// req: CRYPTO-KEY-5 — a new 32-byte copy of the key pair's public key.
export function publicKeyOf(privateKey: PrivateKey): Uint8Array {
  return freshCopy(genuineState(privateKey).publicKey);
}

/** SHA-256 into a fresh plain array. */
export function sha256(data: Uint8Array): Uint8Array {
  return freshCopy(createHash('sha256').update(data).digest());
}

export function spkiFor(publicKey: Uint8Array): Buffer {
  return Buffer.from(concatBytes([SPKI_ED25519_PREFIX, publicKey]));
}
