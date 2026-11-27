---
id: ordering-termination-check
kind: decision
status: convention
affects: [ORD-TERM-1, ORD-DONE-1, ORD-DONE-2]
sources: []
---
# "Every message is eventually delivered" is checked as termination, not as a temporal property

## Decision

Every workload's state graph is finite, and every step except `Terminating`
consumes or creates a bounded amount of work (a send of a workload message, a
wire message received, a run-queue item delivered, a resolver created), so
the graph has no cycle other than the stuttering of `Terminating`. A
behaviour therefore always reaches a state with no step but stuttering. The
node defines `Done` (every workload message sent, every session and every run
queue empty) and the action `Terminating` (enabled exactly in `Done` states,
changing nothing), and checks two safety properties instead of a liveness
property: no state other than a `Done` state lacks a successor (TLC deadlock
checking on, ORD-DONE-2), and in a `Done` state every workload message has
been delivered (ORD-DONE-1). Together, on an acyclic finite graph, they imply
that every sent message is eventually delivered in every complete behaviour,
without fairness. `Spec` therefore carries no fairness.

Why: TLC checks safety far faster than liveness, and the cfgs use a `VIEW`
that leaves out the history (decision `ordering-history-outside-view`),
which TLC's liveness checking does not support soundly.

Triage: convention — a way of checking, equivalent here to the liveness
statement.

## Alternatives

- **Weak fairness on every action and a `PROPERTY` `<>(Done)` or
  `m sent ~> m delivered`**: the same conclusion; slower, and incompatible
  with the history `VIEW`.
