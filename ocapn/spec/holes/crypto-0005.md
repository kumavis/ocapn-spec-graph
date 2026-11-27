---
id: crypto-0005
kind: hole
about: [crypto, CRYPTO-DET-1]
found-by: implementer
class: clarification
status: resolved
blocks: false
evidence: []
---
# The introduction contradicts the Contract on determinism

The node's introductory paragraph says that "every function except
`systemRandom` is deterministic given its arguments". But `generateKeyPair()`
and `generateGiftId()` with no argument default to `systemRandom`, so they are
not deterministic. The Contract ("Randomness and determinism") and
CRYPTO-DET-1 state the rule correctly. The introduction is not a requirement,
and the normative text agrees with itself, so this is a clarification and not
a contradiction.

## Resolution

Applied: the introduction now says every function is deterministic given its arguments except `systemRandom` and `generateKeyPair` / `generateGiftId` called without a `random`. The contract's Determinism bullet and CRYPTO-DET-1 agree; vectors G1, G6 (same source, same bytes) tell the readings apart.
