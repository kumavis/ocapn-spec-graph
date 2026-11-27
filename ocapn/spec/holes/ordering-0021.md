---
id: ordering-0021
kind: hole
about: [ORD-HIST-1, ORD-RECV-4]
found-by: adversary-checks
class: check-gap
status: resolved
evidence: [research/reviews/ordering-gen2-witnesses/Adv.tla, research/reviews/ordering-gen2-witnesses/MUTANT-SUMMARY.txt]
---
# Wrong history records pass the checks

Mutants M54 (route records carry the wrong `flow`) and M55 (receipt records
not appended) survive: no property reads `history` (decision
`ordering-history-outside-view`). The reviewer's `HistFlow` and
`HistBalanced` kill them.

## Resolution

Ruling (spec reviser, under the coordinator's extension): not adopted in this
revision. The Contract states that no property reads `history`; allowing
dedicated history checks changes the Contract and closes the selective path
for a defect that can only mislead a diagram, never a verdict (every
property reads the variables in the view). Such checks would be sound under
the view as checks of one representative history per state, which still
catches a model that writes every history wrongly, as M54 and M55 do. The
decision record now says so and that the question is reopened at the next
change of the Contract; Open question Q6 of the node names it. ORD-HIST-1
is checked by reading the diagrams until then.
