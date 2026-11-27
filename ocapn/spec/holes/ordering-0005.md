---
id: ordering-0005
kind: hole
about: [ORD-RES-2, ORD-LSN-2]
found-by: spec-author
class: upstream-gap
status: open
evidence: []
---
# When is a listener notified of a resolution to another promise?

CapTP:658-664 lists, among the notifications of `op:listen`, "3. Eventually
fulfilled with a promise on our peer" and "4. Eventually fulfilled with a
promise on a third peer"; CapTP:696-699 says a listener "should NOT be
notified when the promise is fulfilled with another promise on the same peer
unless that promise has been settled". "Our peer" and "the same peer" are
not defined relative to the listener or the host, and the draft does not say
whether a `resolve-me-desc` resolver (CapTP:620-623, 641-642) follows the
same rule. Readings: (1) notify only when settled (an object); (2) notify at
each resolution, with the promise; (3) either, implementation's choice.

A behaviour that tells them apart: workload `chain`, where bob's answer
resolves to B's question for `y`; under (1) A is notified only after C
fulfills that question, under (2) A is notified at once with a promise
exported by B.

## Resolution

Proposed: the model takes reading (3) (decision
`ordering-silence-is-nondeterminism`, ORD-RES-2): a host whose promise
resolves to a promise may notify now or defer until that promise resolves.
