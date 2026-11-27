---
id: ordering-0024
kind: hole
about: [ORD-HIST-1, ORD-LSN-2, ORD-RES-2]
found-by: adversary-checks
class: clarification
status: resolved
evidence: []
---
# Three text defects in ORD-HIST-1, ORD-LSN-2 and ORD-RES-2

ORD-HIST-1's list of routings that append a `"route"` record omitted the
receipt of a `deliver` with an answer (ORD-RECV-1), which also puts a
message on a run queue. ORD-LSN-2's case `e = t` did not say what `t`
is then. ORD-RES-2's paraphrase of CapTP:696-699 dropped "on the same
peer", and did not cite CapTP:664 (case 4, "eventually fulfilled with a
promise on a third peer") for the remote case.

## Resolution

Clarifications, no change of behaviour: ORD-HIST-1 lists ORD-RECV-1's
answer case; ORD-LSN-2 says `t` is then a pending promise (checked by an
assertion in a scratch prototype over all nine workloads); ORD-RES-2 quotes
"on the same peer" and cites CapTP:664 for a promise on another vat.
