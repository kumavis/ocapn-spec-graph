---
id: ordering-0034
kind: hole
about: [ORD-LSN-2, ORD-FL-4, ORD-FL-1, ORD-RES-2, ORD-HIST-1, ORD-SCN-4, ORD-SCN-31, ORD-FLG-2, ORD-FLG-3, ORD-DLV-2, ORD-TYPE-1]
found-by: adversary-code
class: clarification
status: resolved
evidence: [spec/holes/evidence/ordering/adv-2026-12-07/witnesses/extra4.tla.part]
---
# Readings the model author and the property writer had to choose, and the ruling on each

The two authors of generation 3 each reported places where they chose a
reading. The model adversary examined each against the node.

| Requirement | What the text leaves open | Reading taken | Ruling |
|---|---|---|---|
| ORD-LSN-2 | "If `e = t`, `t` is a pending promise" says nothing for a cell of another kind | the model adds the listener when `t` is pending or remote, and the step is disabled for any other kind | No workload reaches either case: `ListenTargetsPromise` (`witnesses/extra4.tla.part`) holds in `chain`, `bouncep`, `pingpong` and `localchain` with `Flush = TRUE` and in `handoff` and `twolisten` with `Flush = FALSE`. A disabled step would show as a deadlock, and none occurs. ORD-LSN-2 already says that `t` is a pending promise when `e = t`; the model's branch for a remote `t` is dead. |
| ORD-FL-4 | `u` is given twice: in `c = <<"imp", v, u, r2>>` and in `<<u, r>> = cells[fl].lis` | `u` from the listener, `r2` from `c`, no check that they agree | The confirmation can come only from the listener's vat, so the two always agree. |
| ORD-FL-1, ORD-RES-2 | whether a vat may defer instead of flushing | for a remote cell that is not a promise the vat always flushes; for a remote promise it may flush or defer | ORD-RES-2 allows a defer only for a promise: the only reading. |
| ORD-HIST-1 | when `N(m)` is computed; the labels of wire messages other than `"deliver"` beyond their first word | from `sent` when the record is appended; the author's own wording | `sent` only grows, so `N(m)` does not change; the rest of a label is outside the Contract. |
| ORD-SCN-4, ORD-SCN-31 | neither names a value of `Flush` | ORD-SCN-4 with `Flush = FALSE`, ORD-SCN-31 with `Flush = TRUE` | The node's rule for ORD-SCN-1 to -21 and -22 to -31 fixes both. |
| ORD-FLG-3 | its formula uses `cells[r].for`, which needs `r` to exist and be a resolver | the property requires that too | Correct: a model lacking `r` then fails the check instead of stopping it. |
| ORD-FLG-2 | whether it is claimed with `Flush = FALSE` | checked with `Flush = TRUE` only; "no flush when off" is the property `NoFlushWhenOff`, cited as ORD-FL-1 | Correct. |
| ORD-DLV-2 | whether its cases are exhaustive | the property `ResolveTargetUnresolved` requires that a `"resolve"` item never targets a resolver whose cell is already `"fwd"` | Stricter than the text, supported by "does not arise"; it holds in every workload. |
| ORD-TYPE-1 | whether a `"remote"` cell with `to.t = "answer"` has `isProm = TRUE` | the property `FieldTypes` requires it | Stricter than ORD-TYPE-1, supported by the Contract's cell-record row. |

The adversary also measured the cost of `HistoryWellFormed` (ORD-HIST-2),
which scans `history` in every state: `pingpong3` with `Flush = TRUE` took
2 min 09 s with it and 2 min 14 s without it (412,431 distinct states).

## Resolution

Resolved (2026-12-07): every reading taken stands. At the node's next
revision ORD-LSN-2 states that when `e = t` no kind of `t` other than
`"pending"` arises, a remote cell included (the adjudication review
corrected an earlier wording of this line), ORD-FL-4 names `u` once, and ORD-DLV-2 and
ORD-TYPE-1 state what the two stricter properties assume.
