---
id: reject-small-order-keys
kind: decision
status: decided
affects: [CRYPTO-VER-1, CRYPTO-VER-2]
sources: [crypto#D3, crypto#Q3]
---
# Small-order public keys are rejected

## Decision

Decided by the owner: reject small-order public keys, and keep requiring the
key length (32 bytes). This reverses the crypto author's working choice (D3),
which accepted them because RFC 8032 does not require the check and
`node:crypto` does not offer it. With the identity key, R = identity and S = 0
verifies every message.

The crypto node does NOT yet reflect this decision: CRYPTO-VER-1 and
CRYPTO-VER-2 still accept small-order keys, and vectors P1-P5 expect `true`.
See hole crypto-0008.

Not yet settled by the owner: whether mixed-order keys (a prime-order point
plus a small-order component) are also rejected, and whether the check lives
in `verify` or where a session starts.

## Alternatives

- **Accept small-order keys (the previous working choice)**: no change to the
  current node. Rejected by the owner.
- **Reject only the 8 small-order points**: a byte comparison against their
  canonical encodings; no arithmetic.
- **Also reject mixed-order keys**: needs multiplication by the group order L,
  so BigInt point arithmetic in the unit.
- **Reject at op:start-session instead of in `verify`**: no crypto requirement
  changes; a future session requirement is added.
