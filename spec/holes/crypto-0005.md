---
id: crypto-0005
kind: hole
about: [crypto, CRYPTO-DET-1]
found-by: implementer
class: clarification
status: open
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

Rewrite the sentence: "every function except `systemRandom`, and
`generateKeyPair` and `generateGiftId` when called without a `random`, is
deterministic given its arguments." The existing G vectors (same source,
same bytes) already tell the readings apart. This edit adds no new vector,
because the text is not normative. The README rule that a resolved hole adds
a vector does not fit an edit to prose alone.
