---
id: ordering-0030
kind: hole
about: [ORD-SCN-26]
found-by: adversary-code
class: check-gap
status: resolved
evidence: [spec/holes/evidence/ordering/adv-2026-12-07/witnesses/extra.tla.part, spec/holes/evidence/ordering/adv-2026-12-07/witnesses/OrderingProps.pingpong.on.scn26.cfg, spec/holes/evidence/ordering/adv-2026-12-07/witnesses/OrderingProps.pingpong.on.scn26.cfg.out]
---
# The witness of ORD-SCN-26 is met by a state that is ORD-SCN-23, not a Holder's message waiting at its Shortener's new promise

ORD-SCN-26 is titled "A Holder's messages wait at its Shortener's new
promise" and cites vector V11, whose step 6 has A's `z` queued in B's new
promise while B's flush to A is outstanding. Its formula asks only for a
state as in ORD-SCN-25 in which the new promise `c` is pending with a
non-empty queue. The trace the unit's witness saves for it in `pingpong` has
A's own `z` queued in A's own new promise for `x`: that is the state of
ORD-SCN-23 (a Holder queues its own later sends), and no Holder's message
waits at a Shortener.

The adversary's stronger witness, `NoHolderMsgAtShortenersFp`
(`witnesses/extra.tla.part`), denies a state with a cell `fl` of kind
`"flush"` and a pending cell `c = <<"fp", …>>` of the same vat whose queue
holds a message sent by the vat `cells[fl].lis[1]`, the Holder of that
flush. TLC finds the state in `pingpong` with `Flush = TRUE` in 10 states,
and the trace is V11 steps 1 to 6.

## Resolution

Resolved (2026-12-07): `NoHolderMsgAtShortenersFp` is ported without a change to its definition
into the property module `gen/ordering/check/OrderingAdv.tla` and run by
`OrderingAdv.adv-flush.pingpong.on.witness.cfg`, where TLC finds the state (10 states). It is an `adv-` check, written by an agent that saw the model: the
node's next revision is to restate ORD-SCN-26 with that condition, so that the next generation of the
checks derives it from the node.
