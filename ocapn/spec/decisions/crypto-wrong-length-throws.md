---
id: crypto-wrong-length-throws
kind: decision
status: convention
affects: [CRYPTO-KEY-2, CRYPTO-VER-3, CRYPTO-VER-4, CRYPTO-ID-2, CRYPTO-SID-3, CRYPTO-CMP-1, CRYPTO-RAND-3, CRYPTO-PKV-3, CRYPTO-WIRE-1, CRYPTO-WIRE-3]
sources: []
---
# A crypto byte argument of the wrong length throws a CryptoError; a well-sized but invalid key or signature makes verify return false

## Decision

Every fixed-size byte argument is checked for its length, after its kind,
and a wrong length throws `CryptoError` with the code for that argument:

- a seed that is not 32 bytes: `SEED_LENGTH` (CRYPTO-KEY-2; vector T12);
- a public key that is not 32 bytes: `PUBLIC_KEY_LENGTH`, in `verify`,
  `verifyValue`, `publicId`, `isValidPublicKey` and `publicKeyToSyrup`
  (CRYPTO-VER-3, CRYPTO-VER-4, CRYPTO-ID-2, CRYPTO-PKV-3, CRYPTO-WIRE-1;
  T1 to T3, T7, T14, V35, W8);
- a signature that is not 64 bytes: `SIGNATURE_LENGTH`, in `verify`,
  `verifyValue` and `signatureToSyrup` (CRYPTO-VER-3, CRYPTO-VER-4,
  CRYPTO-WIRE-3; T4 to T6, W9);
- a Public Identifier that is not 32 bytes: `PUBLIC_ID_LENGTH`, in
  `sessionId` and `comparePublicIds` (CRYPTO-SID-3, CRYPTO-CMP-1; T15 to
  T17);
- a `RandomSource` result that is not a 32-byte `Uint8Array`:
  `RANDOM_SOURCE` (CRYPTO-RAND-3; G2, G3, G9).

For arguments of the right kind and length, `verify` and `isValidPublicKey`
never throw: an invalid key or signature gives `false` (CRYPTO-VER-3;
tables N, P and V). `publicId` accepts every 32-byte string, whether or not
it encodes a valid point (CRYPTO-ID-2; I9).

Reason: these lengths are fixed by the wire format. The pinned CapTP draft
(upstream `captp-public-key`, `captp-signature`, `captp-public-identifier`)
says the key's "`q_value` is a [ByteArray][Model-ByteArray] value of 32
bytes", that "the `r_value` and `s_value` are [ByteArray][Model-ByteArray]
values each of 32 bytes", and that "The Public Identifier for a peer is a
[ByteArray][Model-ByteArray] of length 32". A wrong length is a malformed
message, which the caller handles differently from a signature that fails,
and once lengths are right a forged or garbage signature is always `false`,
never an exception. `node:crypto` alone returns `false` for a 63-byte
signature (T4), so the length check is made here. Point validity is
`isValidPublicKey`'s question, asked once per received key, so `publicId`
can name any key that arrives. Both outcomes reject the same wire inputs;
the choice is which form the rejection takes in the JS API.

## Alternatives

- **`verify` returns `false` for wrong lengths too**: CRYPTO-VER-3 and
  CRYPTO-VER-4 lose their length errors and T1 to T7 return `false`.
  `publicId`, `sessionId` and the wire functions have no `false` to return,
  so they would still throw, and the unit would have two rules for one
  fault.
- **`publicId` rejects keys that are not valid points**: CRYPTO-ID-2
  changes and I9 throws. Every Public Identifier computation would cost a
  point decoding, and a key could not be named before it is validated.
