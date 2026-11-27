---
id: ordering-check-message-order
kind: decision
status: decided
affects: [ORD-E2E-1, ORD-SCN-1, ORD-SCN-2, ORD-SCN-3]
sources: [upstream:captp-d05-overview, upstream:netlayers-d05-properties]
---
# Check the message-ordering guarantee with a model checker

## Decision

Said by the owner (relayed by the coordinator, 2026-11-27): check the
message-ordering guarantee. The guarantee checked is end-to-end reference FIFO
(ORD-E2E-1; its wording is decision `e2e-reference-fifo`), over all
interleavings that the model's rules allow within the node's workloads, as a
property TLC verifies rather than a property built into the model.

## Alternatives

- **Example tests in the TypeScript runtime only**: a test fixes one
  interleaving; the reorderings of Scenarios A and B need particular
  interleavings across three sessions. Not chosen by the owner.
