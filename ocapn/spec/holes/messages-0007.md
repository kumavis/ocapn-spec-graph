---
id: messages-0007
kind: hole
about: [MSG-REC-1]
found-by: spec-author
class: decision
status: resolved
blocks: false
evidence: []
---
# Is an empty gift-id valid?

This is Q4 of the messages node. Decision D8 accepts a 0-byte `gift-id`, in
the owner's wording. Item 53 recommended requiring a non-empty one.

The vector that tells the readings apart is DE15: a `desc:handoff-give` with
`giftId: hex('')`. Today it is accepted, with encoding `…303a3e`. Under the
alternative, it throws `BAD_LENGTH`.

## Resolution

The owner confirms D8 or reverses it, in a decision node that affects
MSG-REC-1. DE15 stays as the distinguishing vector, moved to table MF if the
answer is reversed.

Resolved (2026-11-26, messages revision 2): decided by `empty-gift-id-allowed` and `gift-id-length-range` (0..1024 accepted). DE15 stays the distinguishing vector.

## Endo

See decisions/empty-gift-id-allowed: Endo accepts a gift-id of any length including 0 (and sends 16 bytes), verdict same.
