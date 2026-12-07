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

Port `NoConfirmWhileOwnFlush` into `gen/ordering/check/` as an `adv-`
witness cfg for `pingpong` and `pingpong3`. At the node's next revision,
restate ORD-SCN-25 with that condition.
