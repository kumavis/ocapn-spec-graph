---
id: injected-randomness
kind: decision
status: convention
affects: [CRYPTO-RAND-1, CRYPTO-RAND-2, CRYPTO-RAND-3, CRYPTO-KEY-6, CRYPTO-GIFT-1, CRYPTO-DET-1]
sources: []
---
# Randomness reaches the crypto unit through a RandomSource argument, and key generation is derivation from 32 random bytes

## Decision

A `RandomSource` is a function `(length) => Uint8Array`. `systemRandom` is
the one `RandomSource` that calls the platform CSPRNG: for an integer n from
0 to 65536 it returns n fresh random bytes, and for any other `number` it
throws `RangeError` (CRYPTO-RAND-1; vectors G12, G13). `generateKeyPair` and
`generateGiftId` take an optional `random`: omitted or `undefined` means
`systemRandom`, a function is used as given, anything else throws
`TypeError` (CRYPTO-RAND-2; G5). Each calls `random` exactly once, with 32,
propagates whatever it throws, rejects a result that is not a 32-byte
`Uint8Array` with `RANDOM_SOURCE`, and copies the 32 bytes
(CRYPTO-RAND-3; G2 to G4, G7 to G9). `generateKeyPair(random)` is then
`keyPairFromSeed` of those bytes (CRYPTO-KEY-6; G1), and `generateGiftId`
returns a fresh copy of them (CRYPTO-GIFT-1; G6, G10). Given sources that
return the same bytes, both give the same results (CRYPTO-DET-1).

Reason: DET-2 requires randomness to arrive through the contract as an
injected parameter, and only a node marked `randomness: true` may call the
CSPRNG; with one such call site, every other function is deterministic in
its arguments. Tests then reproduce key pairs and gift IDs from fixed bytes:
G1 derives RFC 8032's TEST 1 key pair from its seed through
`generateKeyPair`. Production callers omit `random` and get the system
CSPRNG, so the bytes used are the same kind either way; the choice is the
shape of the API, not what a peer receives.

## Alternatives

- **Platform key generation (`generateKeyPairSync`)**: CRYPTO-KEY-6 changes
  and G1 cannot be written; key generation could not be tested with fixed
  seeds, and the unit would have a second call site of the CSPRNG.
