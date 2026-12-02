---
id: tla-model-relevant-parts
kind: decision
status: decided
affects: [ordering]
sources: []
---
# A TLA+ unit models only the parts of the system that can change what it checks; the ordering model keeps only what can change the order of deliveries

## Decision

A TLA+ unit is not an implementation: it models the parts of the system
that can affect the properties it checks, and leaves out the rest. The
`ordering` model checks the order in which messages sent on a reference reach
objects, so it keeps sessions, vat turns and run queues, references,
promise pipelining, resolution, listening, shortening, `op:flush` and
third-party handoff, and leaves out everything else. What is left out, and
why each part cannot change the order of deliveries, is ORD-OMIT-1 (decision
`ordering-omitted-mechanisms`); what of handoff is abstracted is ORD-ABS-1
(decision `ordering-handoff-abstraction`).

Reason. Every part modelled adds states that TLC must explore for every
workload. A part that cannot change the order of deliveries adds states
without adding a behaviour in which the guarantee could fail, so leaving it
out makes the state spaces smaller without weakening what the checks show.

## Alternatives

- **Model the whole protocol** (encodings, signatures, GC, aborts, session
  setup): ORD-OMIT-1 and ORD-ABS-1 are withdrawn and the Contract grows by
  those mechanisms. A much larger state space, with no change to the
  property checked.
