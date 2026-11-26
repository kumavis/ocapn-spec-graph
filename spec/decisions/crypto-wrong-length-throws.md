---
id: crypto-wrong-length-throws
kind: decision
status: convention
affects: [CRYPTO-KEY-2, CRYPTO-VER-3, CRYPTO-VER-4, CRYPTO-ID-2, CRYPTO-SID-3, CRYPTO-CMP-1, CRYPTO-RAND-3]
sources: [crypto#D7, divergences#37]
---
# A wrong length throws; wrong content returns false

## Decision

Key, signature, seed and ID lengths are fixed by the wire format, so a wrong
length is a malformed message (CryptoError), while a well-sized but invalid key
or signature makes `verify` return false and never throw. `publicId` accepts
any 32 bytes, valid point or not. Chosen by the crypto author (D7).

Triage: convention — throw versus false is API shape; both reject the same wire inputs.

## Alternatives

- **`verify` returns false for wrong lengths too**: CRYPTO-VER-3/4 change;
  `publicId` still needs an error. Not chosen: one rule for every function.
- **`publicId` rejects off-curve keys**: CRYPTO-ID-2 changes (vector I9). Not
  chosen.
