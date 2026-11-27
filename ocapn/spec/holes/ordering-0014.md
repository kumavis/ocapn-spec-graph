---
id: ordering-0014
kind: hole
about: [ORD-PROM-2, ORD-SCN-15]
found-by: adversary-checks
class: check-gap
status: resolved
evidence: [research/reviews/ordering-gen1-witnesses/Adv.tla, research/reviews/ordering-gen1-witnesses/Adv.b-ntr.cfg, research/reviews/ordering-gen1-witnesses/Adv.b-rtn.cfg]
---
# ORD-PROM-2's options could each be removed without a check failing

Found by the model adversary of generation 1: a model that only routed
first, or only notified first, passed every check.

## Resolution

Coordinator's ruling: near-equivalent in these workloads, no ordering
impact; a sentence in ORD-PROM-2. Applied, and in addition (the reviewer's
`NotifyThenRoute` and `RouteThenNotify` are witnesses to promote, and do
tell the two orders apart by the contents of B→A in `bounce`) promoted as
ORD-SCN-15, so removing either order now fails a witness. The order of
several listeners is not witnessed separately (ORD-PROM-2 says why).
