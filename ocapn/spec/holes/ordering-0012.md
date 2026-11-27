---
id: ordering-0012
kind: hole
about: [ORD-RES-2]
found-by: adversary-checks
class: clarification
status: resolved
evidence: []
---
# ORD-RES-2 allows what CapTP:696-699 says "should NOT" happen without saying so

Found by the model adversary of generation 1. ORD-RES-2 lets a host notify a
listener with `import-promise` of a pending promise, while CapTP:696-699
says a listener "should NOT be notified when the promise is fulfilled with
another promise on the same peer unless that promise has been settled".

## Resolution

Ruling (coordinator): keep the option. A SHOULD NOT permits it, and keeping
both options is the conservative model (decision
`ordering-silence-is-nondeterminism`). ORD-RES-2 now cites the passage and
says so. Both options are witnessed in `localchain` (ORD-SCN-11).
