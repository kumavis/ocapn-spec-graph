---
id: ordering-history-outside-view
kind: decision
status: convention
affects: [ORD-HIST-1, ORD-E2E-1]
sources: []
---
# The history variable is for diagrams only and is left out of the checked view

## Decision

The model keeps `history` (the space-time diagram's events, ORD-HIST-1), but
two behaviours that reach the same protocol state with different histories
would otherwise be different states, turning the state graph into a tree of
all interleavings. The model defines `View`, the tuple of every variable but
`history`, and every cfg declares `VIEW View`. No property reads `history`:
under the view, TLC keeps one history per protocol state, so a property of
the history would be checked on one representative only. What the
properties need about order is kept in variables of their own (`sent`,
`delivered`), which are in the view.

A spec author's prototype measured the effect on the handoff workload: about
2 000 distinct states with the view, and more than two minutes without
finishing without it.

Dedicated history checks (the generation-2 review's `HistFlow`: route
records carry the right `flow`; `HistBalanced`: every receipt is recorded;
hole `ordering-0021`) were considered and not adopted for now. Under the
view they would check one representative history per state, which still
catches a model that writes every history wrongly; but the Contract states
that no property reads `history`, and changing that closes the selective
path, for a defect that can only mislead a diagram, never a verdict. To be
reconsidered at the next change of the node's Contract.

Triage: convention — a model-checking device.

## Alternatives

- **No view**: exponentially larger state spaces.
- **No history variable**: no diagrams of the counterexamples.
