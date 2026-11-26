---
id: locators-0014
kind: hole
about: [LOC-SYR-7]
found-by: spec-author
class: decision
status: open
blocks: true
evidence: []
---
# The locators node admits bare peer locators as values; the decision now admits only sturdyrefs

Decision `locator-passable-extension` was settled by the owner's standing rule
`match-endo-ocapn`: Endo admits only `ocapn-sturdyref` records as values in
passable positions and rejects a bare `ocapn-peer` record there ("Unexpected
record type"). The node's `locatorFromSyrup` (LOC-SYR-7) still dispatches on
both labels for that purpose.

## Resolution

Proposed: keep `locatorFromSyrup` for callers that hold a record of either
kind, but state in LOC-SYR-7 and its decision note that only sturdyrefs are
passable values; the restriction itself belongs to the future passable-value
node. Add a vector there: a bare `ocapn-peer` record in message arguments is
rejected.
