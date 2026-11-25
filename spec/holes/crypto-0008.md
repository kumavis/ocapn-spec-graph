---
id: crypto-0008
kind: hole
about: [CRYPTO-VER-1, CRYPTO-VER-2]
found-by: spec-author
class: decision
status: open
blocks: false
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

The owner decides, and records a decision node that affects CRYPTO-VER-1 and
CRYPTO-VER-2 (or the session node). The distinguishing vector is
`verify(01‖00×31, any message, 01‖00×31‖00×32)`: today `true`, and `false` if
this node rejects small-order keys.
