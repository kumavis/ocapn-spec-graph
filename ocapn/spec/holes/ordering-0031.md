---
id: ordering-0031
kind: hole
about: [ORD-E2E-1, ORD-SCN-4]
found-by: adversary-code
class: check-gap
status: resolved
evidence: [spec/holes/evidence/ordering/adv-2026-12-07/witnesses/extra2.tla.part, spec/holes/evidence/ordering/adv-2026-12-07/witnesses/OrderingProps.pingpong.on.e2ewit.cfg, spec/holes/evidence/ordering/adv-2026-12-07/witnesses/OrderingProps.bounce.on.e2ewit.cfg]
---
# With Flush = TRUE no check shows that the state ORD-E2E-1 is about is reachable

ORD-E2E-1 holds in every workload with `Flush = TRUE`. The checks do not
show that this is more than vacuous there: the witness that a later message
on a reference travels a different path from an earlier one and is delivered
(ORD-SCN-4) is run with `Flush = FALSE` only, as the node's rule for
ORD-SCN-1 to ORD-SCN-21 says.

The adversary's witness, `NoShortenedDelivery`
(`witnesses/extra2.tla.part`), denies a state in which some vat has sent two
messages on one reference, the later one through a cell other than the
earlier one's and other than a new promise of ORD-FL-3, and the later one
has been delivered. TLC finds the state with `Flush = TRUE` in `bounce`,
`bounce3`, `handoff`, `chain`, `bouncep`, `pingpong` and `bounceq` (traces of
14 to 23 states).

## Resolution

Resolved (2026-12-07): `NoShortenedDelivery` is ported without a change to its definition
into the property module `gen/ordering/check/OrderingAdv.tla` and run by
the cfgs `OrderingAdv.adv-flush.<workload>.on.witness.cfg` of `bounce`, `bounce3`, `handoff`, `chain`, `bouncep`, `pingpong` and `bounceq`, where TLC finds the state in each. It is an `adv-` check, written by an agent that saw the model: the
node's next revision is to add a scenario requirement for it with `Flush = TRUE`, so that the next generation of the
checks derives it from the node.
