---
id: crypto-0007
kind: hole
about: [CRYPTO-VER-1, CRYPTO-VER-2]
found-by: spec-author
class: upstream-gap
status: open
blocks: false
evidence: []
---
# Which Ed25519 verification rule does OCapN use?

This is Q2 of the crypto node. We verify strictly: RFC 8032 cofactorless,
strict key decoding, and S < L. Other implementations may use cofactored
verification, ZIP-215, or lenient key decoding. Their libraries were not
surveyed. Upstream does not pin a rule, so a signature that one peer accepts
may be rejected by another. Only adversarially constructed signatures are
affected.

The inputs that tell the rules apart are vectors N19–N22 and N25:
- a non-canonical S (S ≥ L);
- a non-canonical R or A encoding;
- a signature that only the cofactored equation accepts.

Each of these is `false` here and may be `true` under ZIP-215.

## Resolution

The owner asks upstream to pin one rule, and records a decision node that
affects CRYPTO-VER-1 and CRYPTO-VER-2. Keep N19–N22 and N25 as the
distinguishing vectors, flipped as the rule requires. P1–P5 may also change.
