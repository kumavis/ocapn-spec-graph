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

Triage: convention — a model-checking device.

## Alternatives

- **No view**: exponentially larger state spaces.
- **No history variable**: no diagrams of the counterexamples.
