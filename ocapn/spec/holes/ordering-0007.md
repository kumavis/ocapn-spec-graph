---
id: ordering-0007
kind: hole
about: [ORD-RES-2, ORD-RES-3]
found-by: spec-author
class: upstream-gap
status: open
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

Proposed: both, nondeterministically (ORD-RES-2). The model's `chain`
workload reaches both paths.
