---
id: ordering-0002
kind: hole
about: [ORD-E2E-1, ORD-SCN-1, ORD-SCN-2, ORD-SCN-3, ORD-PROM-1, ORD-PROM-3, ORD-RES-3, ORD-RES-4, ORD-GIFT-2, ORD-SCN-9, ORD-SCN-10, ORD-SCN-16]
found-by: spec-author
class: contradiction
status: open
blocks: false
blocks-reason: this generation exists to demonstrate the violation; ORD-E2E-1 is checked with expect: violation, and the later op:flush change resolves it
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

Not resolved in this generation, by design: the property writer checks
ORD-E2E-1 with `\* expect: violation` cfgs, one per scenario, and as an
ordinary passing check on workload `local` (resolution on the promise's own
host), where the rules preserve the order. The contradiction is resolved by
the later change that adds `op:flush` (or another fix) to the rules; that
change turns the `expect: violation` cfgs of ORD-SCN-1 to ORD-SCN-3 into
passing checks of ORD-E2E-1.
