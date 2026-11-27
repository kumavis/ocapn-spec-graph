---
id: ordering-flush-mechanics
kind: decision
status: convention
affects: [ORD-FL-2, ORD-FL-3, ORD-FL-4, ORD-PROM-5, ORD-DLV-2, ORD-E2E-1, ORD-WL-1]
sources: [upstream:captp-pr277-shortening-holder, upstream:captp-pr277-op-flush]
---
# How the `ordering` model carries out `op:flush` where PR #277 leaves a choice

## Decision

The coordinator's rulings on the design's open choices (research note
`flush-design.md` §8), recorded as conventions. Each fills a gap in PR #277
without changing what goes on the wire:

- **O1 — both settings checked.** The model keeps the pinned draft as
  `Flush = FALSE`. The existing checks, the expected violations of ORD-E2E-1
  and the witnesses ORD-SCN-1 to ORD-SCN-21 among them, run with flush off,
  so the same model shows both the reordering and its repair.
- **O5 — the Holder handles `op:flush` as a run-queue turn** (ORD-FL-2,
  ORD-FL-3). "Fulfill the target resolver" is a delivery to an object, and
  every delivery is a turn (ORD-VAT-1).
- **O6 — the hold option stays at the Holder's new promise.** When the
  Shortener's final value is an unresolved promise, the Holder may keep its
  new promise pending (ORD-PROM-5). Its own listener's resolver is then the
  new resolver it sent the Shortener (`<<"res", v, fp>>`), the one cell
  serving both roles. ORD-DLV-2 resolves the promise again whenever that
  resolver runs.
- **O8 — `confirm-desc` is emitted as `desc:import-object`** (decision
  `op-flush-pr277`: both are accepted on decode).
- **O4 — at the confirmation, pass `End` of the committed target, no
  defer** (ORD-FL-4; decision `ordering-flush-concurrent-shortening`).
- **Model devices.** The Shortener's flush is a cell (`"flush"`) holding the
  listener and the committed target. The confirmation turns it into a
  `"fwd"` cell to the presence of the Holder's new resolver, so ORD-DONE-3
  (every resolver's cell resolved in a `Done` state) also says that every
  flush was confirmed. The Holder's new promise is the cell `<<"fp", v,
  r>>`.
- **O13 — workloads.** `pingpong` (two flushes on one path, each vat the
  other's Shortener; a Terminator that is also a Shortener), `pingpong3`
  (three chained flushes over two vats, where PR #277's concurrent rule
  fails) and `bounceq` (an answer-requesting message sent on a promise and
  then pipelined on). A cycle workload was not cheap: a promise cycle closes
  on a chain of one vat's own cells, where `End` does not terminate, with
  flush on and also off. Handling that needs a rule the model lacks (a break
  on a detected cycle, ORD-OMIT-1). It is an open question of the node.

## Alternatives

- **O1: replace the rules** (no `Flush` constant): the reordering would no
  longer be demonstrated by the same model.
- **O5: handle `op:flush` at receipt**: one fewer interleaving point; not
  how the draft treats deliveries to objects.
- **O6: forbid the hold at the Holder's new promise**, or give its own
  listener a distinct resolver: fewer states; hides an Endo-like behaviour.
- **O8: emit `desc:import-promise`**: allowed by PR #277's grammar comment;
  no effect on ordering.
