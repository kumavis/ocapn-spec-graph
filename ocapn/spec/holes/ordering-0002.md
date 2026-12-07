---
id: ordering-0002
kind: hole
about: [ORD-E2E-1, ORD-SCN-1, ORD-SCN-2, ORD-SCN-3, ORD-PROM-1, ORD-PROM-3, ORD-RES-3, ORD-RES-4, ORD-GIFT-2, ORD-SCN-9, ORD-SCN-10, ORD-SCN-16]
found-by: spec-author
class: contradiction
status: resolved
evidence: []
---
# End-to-end reference FIFO does not hold under the pinned draft's rules

ORD-E2E-1 (the guarantee) cannot be met by the rules of the node, which
model the pinned draft with no ordering fix (decision
`ordering-pinned-draft-no-flush`). When a promise that a vat has pipelined
messages on resolves to a reference the vat reaches by another path, a
message it sends after learning of the resolution can reach the target
before an earlier one still travelling through the promise's host:

- Scenario A (ORD-SCN-1, workload `handoff`, three vats): resolution to an
  object on a third vat through a handoff; `w` goes A→C on the withdraw
  answer and is delivered to `carol` while `z` is still on A→B or B→C.
- Scenario B (ORD-SCN-2, workload `bounce`, two vats): resolution to an
  object of the holder's own vat; `w` is delivered locally to `a` while `z`
  is still on A→B or B→A.
- Scenario A with a promise chain (ORD-SCN-3, workload `chain`).

The node's vectors V1 and V2 give the step sequences. A prototype model
written by the spec author while writing the node found each violation within
under 6 000 distinct states.

## Resolution

Resolved by adding `op:flush` to the node. The node has a constant
`Flush`, and ORD-E2E-1 is now stated for each setting, so no requirement
promises what the rules cannot meet:

- `Flush = TRUE`: the rules ORD-FL-1 to ORD-FL-5 (decisions
  `ordering-flush-gating`, `ordering-flush-trigger`,
  `ordering-flush-concurrent-shortening`, `ordering-flush-mechanics`) meet
  ORD-E2E-1 in all twelve workloads. It is an ordinary passing check there,
  in an unsaved prototype of the model and in the checks the node asks for.
- `Flush = FALSE` (the pinned draft as it is): what remains is by design.
  ORD-E2E-1 is expected to be violated in `bounce`, `bounce3`, `handoff`,
  `chain`, `handoffp`, `bouncep`, `pingpong`, `pingpong3` and `bounceq`
  (shortest counterexamples of 8, 8, 13, 15, 16, 11, 12, 14 and 12 steps),
  checked as `expect: violation` cfgs with the witnesses ORD-SCN-1, -2, -3,
  -9, -10 and -16. It holds in `local`, `localchain` and `twolisten`. The
  same reorderings are what a deployment gets on any path where a Shortener
  has flush disabled toward its Holder (decision `ordering-flush-gating`).

The rule for concurrent shortening departs from PR #277 (decision
`ordering-flush-concurrent-shortening`; hole `ordering-0025`).
