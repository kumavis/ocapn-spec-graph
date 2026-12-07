---
id: ordering-0032
kind: hole
about: [ORD-SCN-25]
found-by: adversary-code
class: check-gap
status: open
evidence: [spec/holes/evidence/ordering/adv-2026-12-07/witnesses/extra.tla.part, spec/holes/evidence/ordering/adv-2026-12-07/witnesses/OrderingProps.pingpong.on.NoConfirmWhileOwnFlush.cfg, spec/holes/evidence/ordering/adv-2026-12-07/witnesses/OrderingProps.pingpong3.on.NoConfirmWhileOwnFlush.cfg]
---
# The witness of ORD-SCN-25 does not require that the second flush was answered while the first was outstanding

ORD-SCN-25 is the concurrent case: a second flush answered while the
first is outstanding. Its formula asks for a state in which a vat has both
an outstanding flush and a new promise, without requiring that the new
promise was created while that flush was outstanding. The traces the unit's
witness saves for `pingpong` and `pingpong3` do show the real case, so this
is a weakness of the formula, not of the present evidence.

The adversary's stronger witness, `NoConfirmWhileOwnFlush`
(`witnesses/extra.tla.part`), also requires the confirmation naming the new
promise's resolver to be on a session from that vat. TLC finds the state in
8 states in `pingpong` and in `pingpong3` with `Flush = TRUE`.

## Resolution

Partly done (2026-12-07): `NoConfirmWhileOwnFlush` is ported into the
property module `gen/ordering/check/OrderingAdv.tla` and run by
`OrderingAdv.adv-flush.pingpong.on.witness.cfg` and
`OrderingAdv.adv-flush.pingpong3.on.witness.cfg`, where TLC finds the state
(8 states in each), and the saved traces are the real case (V11 steps 1 to
5).

The adjudication review found the ported condition still too weak: it holds
also when a vat answered the other flush first and then sent its own while
that confirmation was still on the wire, because nothing in it orders the
new promise's creation after the vat's own flush. What ORD-FL-5 describes is
a step: one that creates a cell `<<"fp", v, r>>` while some cell `fl` with
`fl[2] = v` has `cells[fl].k = "flush"`.

Proposed, for the node's next revision: ORD-SCN-25 is restated as that
action property being violated in `pingpong` and `pingpong3`, and the
witness is regenerated from it.
