---
id: accept-small-order-keys
kind: decision
status: default
affects: [CRYPTO-VER-1, CRYPTO-VER-2]
sources: [crypto#D3, crypto#Q3]
---
# Small-order and mixed-order public keys are not rejected by verify

## Decision

There is no prime-order check: with the identity key, R = identity and S = 0
verifies every message. Chosen by the crypto author (D3): RFC 8032 does not
require the check and `node:crypto` does not offer it. A peer using such a key
only makes its own signatures forgeable.

## Alternatives

- **Reject small-order keys in `verify`**: CRYPTO-VER-1/2 change (needs an
  order-8 test by BigInt or the 8 known encodings; mixed order needs
  multiplication by L); vectors P1-P5 flip. Not chosen yet.
- **Reject them in the session node at op:start-session**: no crypto
  requirement changes; a future session requirement is added. Open.
