---
id: crypto-0008
kind: hole
about: [CRYPTO-VER-1, CRYPTO-VER-2]
found-by: spec-author
class: decision
status: resolved
blocks: true
evidence: []
---
# Should verify reject small-order and mixed-order public keys?

This is Q3 of the crypto node. `verify` accepts a small-order public key
whenever the cofactorless equation holds (vectors P1–P5). With the identity
key `01 00…00`, the signature with R = identity and S = 0 verifies every
message. Honest key generation never produces such a key. A peer that uses
one makes only its own signatures forgeable, for example the
`desc:handoff-receive` that its `receiver-key` authorises.

**This question is security-relevant.** The README's class table lets a
security-relevant decision block. Per the migration brief, `blocks` is false,
and the owner should weigh that.

The options:
- this node rejects small-order keys in `verify`, which needs an order-8
  check, done with BigInt arithmetic or a comparison against the 8 known
  encodings;
- the session node rejects them at `op:start-session`;
- neither rejects them.

Rejecting mixed-order keys too would need a full scalar multiplication by L.

## Resolution

Settled by decision `reject-small-order-keys` (final Ruling 2026-11-26). CRYPTO-VER-1 gains condition 1 (the key is none of the 8 canonical small-order encodings Z1–Z8, listed in the node); CRYPTO-VER-2 lists it. P1–P4 flipped to `false` and P6–P10 added (the other small-order points, each with a signature the equation accepts). Mixed-order keys still pass `verify` (P5) and are rejected by the new `isValidPublicKey` (CRYPTO-PKV-1 to CRYPTO-PKV-3, vectors V1–V35, G11), meant to run once per received key. The distinguishing vector `verify(01‖00×31, any message, 01‖00×31‖00×32)` is P1/P2, now `false`. Node D3, D4.

## Owner ruling (2026-11-25)

Reject small-order keys; keep the 32-byte length requirement. Recorded as
decision `reject-small-order-keys`. This hole stays open and now blocks,
because the crypto node still says the opposite: CRYPTO-VER-1/2 and vectors
P1-P5 must change, then the checks for those two requirements are regenerated
and the code re-checked. Still to settle: mixed-order keys, and whether the
check is in `verify` or at session start.
