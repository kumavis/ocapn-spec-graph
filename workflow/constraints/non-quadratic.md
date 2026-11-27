---
id: non-quadratic
kind: constraint
scope: all
check: scaling-test
---
# No quadratic behaviour

- **NQ-1** Time and memory are O(n log n) or better in the size of any input
  that a remote peer controls (bytes received, element counts, nesting depth),
  unless the node's contract states a different bound.
- **NQ-2** Recursion depth driven by remote input is bounded by an explicit
  limit stated in the node's contract; exceeding it is a reported error, not a
  stack overflow.

Check: each unit's checks include a scaling test for its remote-controlled
inputs — run at n and 8n, assert the time ratio is below 24 — named `NQ-1: ...`.
