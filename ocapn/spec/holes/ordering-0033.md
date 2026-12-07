---
id: ordering-0033
kind: hole
about: [ORD-TYPE-1, ORD-HIST-2, ORD-RECV-2, ORD-FL-1]
found-by: adversary-code
class: clarification
status: open
evidence: [spec/holes/evidence/ordering/adv-2026-12-07/typing/OrderingProps.with-AddrOf.tla, spec/holes/evidence/ordering/adv-2026-12-07/traces/typing_pingpong_HistoryWellFormed_error.txt]
---
# The Contract gives the wire-message field `to` two types, so a property that compares wire messages can make TLC stop with an error

In the Contract's wire-message table, the field `to` is a `Desc` (a record
`[t, pos]`) in `"deliver"` and `"listen"` messages and a `CellId` (a tuple)
in `"fulfill"` and `"flush"` messages. TLC compares two records field by
field in the order in which it first met the field names, and it stops with
an error, "Attempted to compare record … with non-record …", when it is
asked whether a record equals a tuple. Which field it meets first depends on
the text of the modules it parses, the property module first.

For the unit as generated the hazard is latent. The model was written so
that it never compares two wire messages. The property `HistoryWellFormed`
(ORD-HIST-2) does compare the `msg` values of history records, and passes
only because the property module happens to mention `.op` before `.to`.
Adding one unused definition as the module's first, `AddrOf(M) == M.to`
(`typing/OrderingProps.with-AddrOf.tla`), makes the cfgs of `pingpong`,
`bouncep` and `bounceq` with `Flush = TRUE` stop with that error in
`HistoryWellFormed`
(`traces/typing_pingpong_HistoryWellFormed_error.txt`); cfgs whose workload
never puts a `"listen"` and a `"fulfill"` on one direction of a session
still pass.

A later change to the property module can therefore turn passing checks
into errors without any change of behaviour. The error is loud: a check
that stops this way does not pass.

## Resolution

Proposed, for the node's next revision: every field name of a wire message
has one type in all message kinds. Either `to` is a `Desc` in `"fulfill"` and
`"flush"` as well (`[t |-> "export", pos |-> r]` for the receiver's resolver
`r`), or that field has another name in those two kinds. Either choice
changes the Contract's wire-message table, the definition of "fulfill with",
ORD-RECV-2, ORD-FL-1 to ORD-FL-4, the label test of ORD-HIST-1, ORD-SCN-24
and ORD-TYPE-1, and with them the model and the properties `FieldTypes` and
`NoConfirmBehindZ`. Because the Contract changes, that revision is followed
by a regeneration of the model and the properties, not by a clarification
lock.
