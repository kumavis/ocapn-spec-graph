---
id: reject-small-order-keys
kind: decision
status: decided
affects: [CRYPTO-VER-1, CRYPTO-VER-2, CRYPTO-PKV-1, CRYPTO-PKV-2, CRYPTO-PKV-3, MSG-SIG-3]
sources: []
---
# verify returns false for the 8 small-order public keys; isValidPublicKey also rejects mixed-order keys, and is run once when a key is received

## Decision

- **In `verify`.** For a public key `A` equal, byte for byte, to one of the 8
  canonical encodings Z1 to Z8 of the points of order dividing 8, `verify`
  returns `false`, even when the equation holds (CRYPTO-VER-1 condition 1,
  CRYPTO-VER-2; vectors P1 to P4, P6 to P10). Their 6 non-canonical encodings
  already fail strict decoding (`strict-rfc8032-verification`). A
  mixed-order key, a prime-order point plus a small-order point, passes
  `verify` whenever the equation holds (P5).
- **`isValidPublicKey`.** For a 32-byte key it returns `true` if and only if
  the key decodes strictly to a point, that point is not the identity, and
  [L] times it is the identity (CRYPTO-PKV-1): `false` for Z1 to Z8,
  mixed-order keys, off-curve keys and non-canonical encodings (V1 to V25),
  `true` for every key `keyPairFromSeed` derives (CRYPTO-PKV-2; V26 to V34,
  G11). It costs one scalar multiplication by L, about 1.5 ms on Node 22,
  and is meant to be called once, when a key is first received
  (CRYPTO-PKV-3). The messages unit calls it on the key of a received
  `op:start-session` and returns `false` from `verifyStartSession` for a key
  it rejects (MSG-SIG-3); which other received keys must pass it is for the
  session and handoff layers.

Reason: with the identity key, R = identity and S = 0 satisfy the equation
for every message (P1, P2), and for each other small-order key the same
signature verifies every message whose k is a multiple of the key's order
(P3, P4, P6 to P10), so a peer presenting such a key could produce
signatures without a private key. The comparison against 8 fixed byte strings is
cheap enough for every `verify`. Excluding mixed-order keys needs a scalar
multiplication that `node:crypto` does not offer, so that test is a separate
function run once per received key rather than on every signature. Keys a
peer generates honestly pass both. RFC 8032 does not require either check,
and the pinned CapTP draft states none, so a peer presenting such a key is
refused here. Endo at endojs/endo 04974c8 (read from source) has no
small-order or mixed-order check: `@noble/curves` 1.9.0 in ZIP-215 mode
skips its small-order test, and the cofactored equation ignores a torsion
component. So signatures under these keys that Endo accepts are refused
here, and an `op:start-session` carrying such a key, which Endo accepts, is
refused by `verifyStartSession`.

## Alternatives

- **Accept small-order keys**: CRYPTO-VER-1 loses condition 1, P1 to P4 and
  P6 to P10 become `true`, and anyone presenting such a key can make
  signatures without a private key.
- **Reject mixed-order keys inside `verify`**: CRYPTO-VER-1 gains the
  subgroup test and P5 becomes `false`; every `verify` would pay a scalar
  multiplication.
- **No `isValidPublicKey`**: CRYPTO-PKV-1 to CRYPTO-PKV-3 and table V go,
  and MSG-SIG-3 checks only the signature; mixed-order keys are accepted
  everywhere.
- **Check keys only at session start, not in `verify`**: CRYPTO-VER-1 loses
  condition 1 and a session-level requirement takes its place; every other
  caller of `verify`, a handoff's included, would have to remember the
  check.
