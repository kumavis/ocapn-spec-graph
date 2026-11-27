// Crypto unit: Ed25519 keys and signatures, wire forms, Public Identifiers, Session IDs, gift IDs.
//
// req-none: CRYPTO-VER-5 — follows from sign/verify being RFC 8032 and signValue/verifyValue
//   both going through syrup encode; no code of its own.
// req-none: CRYPTO-WIRE-5 — round trips follow from CRYPTO-WIRE-1 to CRYPTO-WIRE-4.
// req-none: CRYPTO-PKV-2 — keys derived per CRYPTO-KEY-1 are prime-order points; follows from
//   CRYPTO-KEY-1 and CRYPTO-PKV-1.
// req-none: CRYPTO-DET-1 — every function is a pure function of its argument bytes; no clock,
//   no hidden state beyond the injected RandomSource.
// req-none: CRYPTO-OUT-3 — no function writes to an argument; all inputs are copied
//   (freshCopy) before being retained or returned.

// req: CRYPTO-CONST-1
export const PUBLIC_KEY_LENGTH = 32;
export const SIGNATURE_LENGTH = 64;
export const SEED_LENGTH = 32;
export const PUBLIC_ID_LENGTH = 32;
export const SESSION_ID_LENGTH = 32;
export const GIFT_ID_LENGTH = 32;

export { CryptoError, type CryptoErrorCode } from './errors.ts';
export { systemRandom, type RandomSource } from './random.ts';
export { PrivateKey, keyPairFromSeed, generateKeyPair, publicKeyOf, type KeyPair } from './keys.ts';
export { sign, verify, signValue, verifyValue, isValidPublicKey } from './sign.ts';
export { publicKeyToSyrup, publicKeyFromSyrup, signatureToSyrup, signatureFromSyrup } from './wire.ts';
export { publicId, sessionId, comparePublicIds, generateGiftId } from './ids.ts';
