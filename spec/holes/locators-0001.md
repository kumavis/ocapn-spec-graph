---
id: locators-0001
kind: hole
about: [LOC-VAL-8]
found-by: implementer
class: clarification
status: resolved
blocks: false
evidence: []
---
# Whether a top-level `transport` on a sturdyref is read

LOC-VAL-8 lists the properties read as one set for both kinds: `kind`,
`transport`, `designator`, `hints`, `peer` and `swissNum`. Every other
property is ignored. A sturdyref has no `transport` of its own, so the text
does not say what happens to one that carries it:
`sturdyRefToSyrup({ kind: 'sturdyref', transport: 'BAD!', peer: peerLocator('tcp', 'd'), swissNum: new Uint8Array([1]) })`.

- Reading A: the property is ignored, and the result equals that of the same
  object without `transport`.
- Reading B: the property is validated, giving `BAD_TRANSPORT`.

The intent is A: a sturdyref's transport lives in its `peer`. The
pending list says "found by generation 1". The attribution to the implementer
is a guess.

## Resolution

Split the list by kind. For `kind: 'peer'`, the properties read are
`transport`, `designator` and `hints`. For `kind: 'sturdyref'`, they are
`peer` (read as a peer) and `swissNum`. Any other property of either kind is
ignored. Add a C vector with the input above, expecting the same Syrup
value as without `transport`.

Resolved (2026-11-26) as outside the contract (decision `closed-world-contracts`: which properties of an argument are read is not pinned). Reading A follows anyway from the rewritten LOC-VAL-8 and LOC-VAL-7: a sturdyref is validated as its `peer` then its `swissNum`, and the result is computed from its normal form, which has no top-level `transport`. The property list was removed from LOC-VAL-8. No vector is added.
