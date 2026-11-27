---
id: injected-randomness
kind: decision
status: convention
affects: [CRYPTO-RAND-1, CRYPTO-RAND-2, CRYPTO-RAND-3, CRYPTO-KEY-6, CRYPTO-GIFT-1, CRYPTO-DET-1]
sources: [crypto#D9]
---
# Randomness is injected through a RandomSource; key generation is seed derivation

## Decision

`systemRandom` is the unit's only CSPRNG call; `generateKeyPair(random)` is
`keyPairFromSeed(random(32))` and `generateGiftId` copies `random(32)`, so both
are deterministic under test (DET-2). Chosen by the crypto author (D9).

Triage: convention — internal testability seam; the same CSPRNG output either way.

## Alternatives

- **Platform key generation (`generateKeyPairSync`)**: CRYPTO-KEY-6 changes and
  key generation becomes untestable by fixed seeds. Not chosen.
