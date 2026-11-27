---
id: ordering-0007
kind: hole
about: [ORD-RES-2, ORD-RES-3, ORD-SCN-17]
found-by: spec-author
class: upstream-gap
status: resolved
evidence: []
---
# A promise resolved to the host's own question to a third vat cannot be handed off

A handoff deposits "a Reference which has been exported within the given
CapTP session" (CapTP:448-449), that is, a reference the Exporter exported
to the Gifter. When bob's answer on B resolves to B's own question to C
(workload `chain`: bob returns the promise of `y`, sent to carol), the
resolution is an answer position of B's on B–C, not an export of C's, so
B cannot deposit it. The draft does not say what B does: export its question
to A as a promise of its own (B then forwards A's messages), or wait until
the question resolves (decision record `ordering-silence-is-nondeterminism`).

## Resolution

Proposed in generation 1: both, nondeterministically. Found again by the
model adversary of generation 1: the draft's "fulfilled with a promise on a
third peer" (CapTP:664) and the deposit of "a Reference which has been
exported within the given CapTP session" (CapTP:448-449) arguably allow
depositing an answer promise too.

Resolved by the owner's ruling, decision `ordering-answers-as-gifts`
(decided): "promises and answers can be gifts". B may now also hand its
question off (ORD-RES-2, ORD-RES-3), depositing its fresh export of the
question as `import-promise` (the coordinator's reading, pending the owner's
confirmation: hole `ordering-0017`); the other two options stay. Witness:
ORD-SCN-17 in `chain`; vector V7. The re-handoff this allows is bounded by
decision `ordering-handoff-depth-bound`.
