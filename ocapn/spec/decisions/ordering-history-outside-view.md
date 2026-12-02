---
id: ordering-history-outside-view
kind: decision
status: convention
affects: [ORD-HIST-1, ORD-HIST-2, ORD-E2E-1]
sources: []
---
# The history variable is left out of the checked view, and only the history checks of ORD-HIST-2 read it

## Decision

The model keeps `history`, the records of every send, receipt, routing and
delivery from which the space-time diagram of a counterexample is drawn
(ORD-HIST-1). It defines `View` as the tuple of every variable but
`history`, and every cfg declares `VIEW View`: TLC treats two states that
differ only in their histories as one state, and keeps one history for it.

The properties that need order read variables in the view: ORD-E2E-1 and
the other guarantees read `sent` and `delivered`. The only properties that
read `history` are those of ORD-HIST-2: every `"deliver"` record is preceded
by a `"send"` record with the same `msg`; no two `"send"` records have the
same `msg`; every `"send"` or `"deliver"` record of an `op:deliver` carries
`flow` equal to `F(msg[3].msg)`. Under the view they are checked on the one
history TLC keeps for each state.

Reason. Without the view, two behaviours that reach the same protocol state
by different interleavings are different states, and the state graph grows
toward a tree of all interleavings: with the view the `handoff` workload has
2 068 distinct states with `Flush = FALSE`, and without it the same space
did not finish in two minutes (measured on a prototype of the model that is
not saved as evidence). The view loses nothing a verdict depends on, since
every property except ORD-HIST-2 reads only variables in the view. ORD-HIST-2
on one representative history per state still fails for a model that writes
its history records wrongly in every behaviour (a receipt record with no
send record, a wrong `flow`), which would otherwise only mislead the
diagrams.

## Alternatives

- **No view**: `history` becomes part of every state; state spaces grow by
  the number of distinct histories, as the `handoff` measurement shows, and
  ORD-HIST-2 would be checked on every history.
- **No history variable**: the Contract loses `history`, ORD-HIST-1 and
  ORD-HIST-2 are withdrawn, and counterexamples have no space-time diagram.
- **No history checks** (ORD-HIST-2 withdrawn): a model that writes wrong
  history records passes every check, and the diagrams of its
  counterexamples are wrong.
