---
id: ordering-0015
kind: hole
about: [ordering, ORD-TYPE-1, ORD-REF-4, ORD-PROM-4]
found-by: checker
class: clarification
status: resolved
evidence: []
---
# The Contract lacked type sets, a naming rule for rule-level names, and IDs for two invariants

Reported by the property writer of generation 1: no type sets to write a
type invariant with; `Route` and `NameStr`, used by the rules, were not
said to be model-internal, so a property module could clash with them; "the
domain of cells only grows" and "no rule changes a fwd cell" were Contract
statements without requirement IDs.

## Resolution

Contract: `CellKinds`, `WireOps`, `ItemKinds`; the naming rule now covers
`Route` and `NameStr` (`OrdRoute`, `OrdNameStr`) and forbids property
modules to redefine Contract names. New guarantees ORD-TYPE-1 (shapes),
ORD-REF-4 (domain only grows) and ORD-PROM-4 (a `"fwd"` cell never
changes), the last two as action properties.
