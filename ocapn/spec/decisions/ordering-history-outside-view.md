---
id: ordering-history-outside-view
kind: decision
status: convention
affects: [ORD-HIST-1, ORD-HIST-2, ORD-E2E-1]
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

Dedicated history checks were deferred to the next change of the node's
Contract (hole `ordering-0021`). That change (the `op:flush` revision,
2026-11-27) adopts them as ORD-HIST-2: every receipt record has an earlier
send record of the same message, no wire message is sent twice, and every
send or receipt record of an `op:deliver` carries its flow (the
generation-2 review's `HistBalanced` and `HistFlow`). These are the only
properties that read `history`. Under the view they are checked on the one
history TLC keeps for each state, which still catches a model that writes
every history wrongly, as mutants M54 and M55 did. A scratch prototype
measured no change in distinct states and no measurable cost.

Triage: convention — a model-checking device.

## Alternatives

- **No view**: exponentially larger state spaces.
- **No history variable**: no diagrams of the counterexamples.
