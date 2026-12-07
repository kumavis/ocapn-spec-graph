---
id: ordering-0029
kind: hole
about: [ORD-FLG-3]
found-by: adversary-code
class: check-gap
status: resolved
evidence: [spec/holes/evidence/ordering/adv-2026-12-07/variants/Ordering.prlate.tla, spec/holes/evidence/ordering/adv-2026-12-07/variants/mklate.py, spec/holes/evidence/ordering/adv-2026-12-07/traces/prlate_pingpong_E2EFifo_FLG3misses.txt, spec/holes/evidence/ordering/adv-2026-12-07/witnesses/extra3.tla.part]
---
# The check of ORD-FLG-3 accepts a Holder that sends on the old path after its confirmation has been received

ORD-FLG-3's formula forbids a `"deliver"` addressed by the diverted cell's
descriptor `D` only while it sits on `chan[<<h, s>>]` behind the Holder's
confirmation, that is, while both are still on the wire. Its title, "A Holder
leaves the old path", and decision `ordering-flush-concurrent-shortening`
("no later message on that session is a `deliver` addressed as the flushed
reference") say more: the Holder never sends such a message again.

A model that nothing in the node allows shows the difference
(`variants/Ordering.prlate.tla`, made by `variants/mklate.py`): a first
Shortener that forwards its Holder's message to the second Shortener only
after the second Shortener has received the confirmation. In `pingpong` with
`Flush = TRUE` it passes every property of the unit's cfg other than
`E2EFifo`, `HolderLeavesOldPath` (ORD-FLG-3) included (5,961 distinct
states); with `E2EFifo` it is caught by a 17-state trace
(`traces/prlate_pingpong_E2EFifo_FLG3misses.txt`). So the fault is caught in
this workload, but not by the property that states the rule it breaks.

The adversary's stronger property, `HolderNeverResendsOldPath`
(`witnesses/extra3.tla.part`), is an action property: once a cell
`<<"fp", h, r>>` exists, no step appends to a session from `h` a `"deliver"`
addressed by `D`. It rejects the faulty model in 11 states and holds for the
unit's model in `pingpong`, `bounce`, `handoff`, `bounceq`, `chain` and
`bouncep` with `Flush = TRUE`.

## Resolution

Resolved (2026-12-07): `HolderNeverResendsOldPath` is ported without a change to its definition
into the property module `gen/ordering/check/OrderingAdv.tla` and run by
the twelve cfgs `OrderingAdv.adv-flush.<workload>.on.cfg`, where it holds in every workload with `Flush = TRUE` (`pingpong3`: 412,431 distinct states; `handoffp`: 169,396). It is an `adv-` check, written by an agent that saw the model: the
node's next revision is to restate ORD-FLG-3 as that action property, so that the next generation of the
checks derives it from the node.
