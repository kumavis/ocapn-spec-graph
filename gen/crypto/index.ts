// Crypto unit: Ed25519 keys and signatures, Public Identifiers, Session IDs, gift IDs.

// req-none: CRYPTO-VER-5 — a consequence of sign/verify (CRYPTO-SIGN-1, CRYPTO-VER-1) and of signValue/verifyValue encoding canonically (CRYPTO-SIGN-3, CRYPTO-VER-4); no code of its own.
// req-none: CRYPTO-DET-1 — every function is a pure function of its argument bytes; only systemRandom (random.ts) reads the CSPRNG and nothing reads the clock.
// req-none: CRYPTO-OUT-3 — no function writes to an argument; arguments are copied (copyBytes in errors.ts) before any later use.

// req: CRYPTO-CONST-1
export const PUBLIC_KEY_LENGTH = 32 as const;
export const SIGNATURE_LENGTH = 64 as const;
export const SEED_LENGTH = 32 as const;
export const PUBLIC_ID_LENGTH = 32 as const;
export const SESSION_ID_LENGTH = 32 as const;
export const GIFT_ID_LENGTH = 32 as const;

export { CryptoError, type CryptoErrorCode } from './errors.ts';
export { systemRandom, type RandomSource } from './random.ts';
export { PrivateKey, keyPairFromSeed, generateKeyPair, publicKeyOf, type KeyPair } from './keys.ts';
export { sign, verify, signValue, verifyValue } from './sign.ts';
export { publicId, sessionId, comparePublicIds, generateGiftId } from './ids.ts';
