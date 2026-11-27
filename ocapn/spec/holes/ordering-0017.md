---
id: ordering-0017
kind: hole
about: [ORD-RES-3, ORD-REF-2, ORD-RECV-3]
found-by: spec-author
class: upstream-gap
status: open
evidence: []
---
# How the draft's deposit-gift describes the gift is inconsistent; the question-as-gift reading awaits confirmation

CapTP:334 says "The gift is simply the imported Reference that the Gifter
holds" (from the Exporter's side, a `desc:export`), and CapTP:448-449 "A
Reference which has been exported within the given CapTP session"; the
examples at CapTP:343-350 and 455-462 give the gift as
`<desc:import-object ...>`, which by CapTP:872-889 is the Gifter's own
export. The draft defines `desc:answer` only as a message target
(CapTP:917-925). Under the coordinator's reading of the owner's ruling
(decision `ordering-answers-as-gifts`), a question is deposited as the
Gifter's fresh export, `desc:import-promise`, so the Exporter's gift is a
presence of the Gifter's promise, and messages the Receiver sends on it go
Receiver→Exporter→Gifter→Exporter. The alternative reading (the deposit
names the Exporter's answer by `desc:answer` on the session that created
it) sends them Receiver→Exporter only. The two are told apart in `chain`
by ORD-SCN-17's state: `deposits["C"]` holds `<<"imp", "C", "B", …>>`
under the first, `<<"ans", "C", "B", <<"m", "y">>>>` under the second.

## Resolution

Proposed: the owner confirms the coordinator's reading (the node's current
rules, ORD-RES-3, V7) or picks the alternative, which would change ORD-RES-3,
ORD-RECV-3, ORD-SCN-17 and V7.
