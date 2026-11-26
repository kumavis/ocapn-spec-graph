---
id: locators-0014
kind: hole
about: [LOC-SYR-7]
found-by: spec-author
class: decision
status: resolved
blocks: true
evidence: []
---
# The locators node offers `locatorFromSyrup` for a use that does not exist

The owner decided that peer locators are not passable values (decision
`locator-passable-extension`). `locatorFromSyrup` (LOC-SYR-7) exists only to
decode "a locator found in a passable position" by dispatching on the record
label. Every real use knows which record it expects: `peerFromSyrup` for the
two protocol fields, `sturdyRefFromSyrup` for a sturdyref.

## Resolution

Proposed: remove `locatorFromSyrup` and LOC-SYR-7 from the node (a contract
change, so `messages` is re-checked; it does not use the function). Whether a
sturdyref record may be a message argument is settled in the passable-value
node, not here.

Resolved (2026-11-26) by decision `locator-passable-extension`: `locatorFromSyrup` is removed from the contract and LOC-SYR-7 is withdrawn. Vectors F40–F43 are retired; table U's column (d) now uses `peerFromSyrup` or `sturdyRefFromSyrup`, and LOC-RT-1/LOC-RT-2 no longer mention `locatorFromSyrup`. The sturdyref-as-passable requirement belongs to the future passable-value node (node D18). `messages` does not use the function.
