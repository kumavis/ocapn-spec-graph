---
id: ordering-0013
kind: hole
about: [ORD-SCN-6, ORD-SCN-8]
found-by: adversary-checks
class: clarification
status: resolved
evidence: [research/reviews/ordering-gen1-witnesses/Adv.tla, research/reviews/ordering-gen1-witnesses/Adv.b-bas.cfg]
---
# ORD-SCN-6 did not say when "via is a remote cell" is read

Found by the model adversary of generation 1. ORD-SCN-6 read `via` being a
`"remote"` cell without saying whether at send time or now; both readings
are reachable in `bounce`.

## Resolution

Split: ORD-SCN-6 (the bounce delivered while A's question is still
`"remote"`: never shortened) and ORD-SCN-8 (a bounce queued for delivery
after A shortened; promoted from the reviewer's `BounceAfterShorten`).
Both name `via = q_x`, A's question, which is `"remote"` when anything
is sent on it, so no field was added to `sent`.
