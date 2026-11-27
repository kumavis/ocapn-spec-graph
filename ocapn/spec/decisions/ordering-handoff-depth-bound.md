---
id: ordering-handoff-depth-bound
kind: decision
status: convention
affects: [ORD-RES-3, ORD-WL-1]
sources: [upstream:captp-d05-handoff-gifter]
---
# A Receiver's gift is not handed off again: a bound that keeps the model finite

## Decision

With questions as gifts (decision `ordering-answers-as-gifts`), the Exporter
holds a presence of the Gifter's promise and may hand the Receiver's
withdraw listener back to the Gifter, which may hand it on again: each round
allocates a fresh withdraw question, so the state space of `chain` is
infinite (a TLC run did not finish in ten minutes). The node bounds it: a
notification of a listener whose resolver is the resolver of a withdraw
question does not take ORD-RES-3; a promise it would hand off is deferred
instead (ORD-RES-3, *Bound*). Under the rules without questions as gifts the
bound removes nothing: in every workload of the previous generation no
listener of a withdraw question was handed off (checked with TLC over the
`handoff`, `chain` and `handoffp` spaces).

The bound is a bound of the check, like the workloads (decision
`ordering-workloads`), and is stated as such in the node's Bounds. What it
leaves out is a second handoff of the same reference to the same Receiver,
which adds hops but no new kind of path.

Triage: convention — check scope; no protocol choice.

## Alternatives

- **A counter of handoffs per behaviour (at most N)**: allows the re-handoff
  for N ≥ 2; larger spaces; a candidate if the owner wants it checked.
