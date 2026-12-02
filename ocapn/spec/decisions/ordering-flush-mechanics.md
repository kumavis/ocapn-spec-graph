---
id: ordering-flush-mechanics
kind: decision
status: convention
affects: [ORD-FL-2, ORD-FL-3, ORD-FL-4, ORD-PROM-5, ORD-DLV-2, ORD-E2E-1, ORD-WL-1]
sources: [upstream:captp-pr277-shortening-holder, upstream:captp-pr277-op-flush]
---
# The Holder handles `op:flush` in a run-queue turn, may hold its new promise, and confirms with `desc:import-object`; both values of `Flush` are checked

## Decision

Where PR #277 leaves the model a choice, it takes these, none of which
changes what goes on the wire beyond decision `op-flush-pr277`:

- **Both settings are checked.** Every workload is checked with
  `Flush = FALSE` (the pinned draft: ORD-E2E-1's expected violations and the
  witnesses ORD-SCN-1 to ORD-SCN-21) and with `Flush = TRUE` (ORD-E2E-1
  passing, the witnesses ORD-SCN-22 to ORD-SCN-31).
- **The Holder's flush is a turn** (ORD-FL-2, ORD-FL-3). Receiving
  `op:flush` appends a `"flush"` item to the Holder's run queue; when it
  reaches the head, the Holder's `Deliver` turn creates its new promise `fp
  = <<"fp", v, r>>` (pending) and resolver `r2 = <<"res", v, fp>>`, resolves
  the flushed cell to `fp` by ORD-PROM-3 (notifying that cell's listeners
  with `fp`), and sends the confirmation, a `fulfill` of the Shortener's
  `confirm` resolver.
- **The confirmation is `desc:import-object`** of `r2` (ORD-FL-3).
- **The Holder may hold its new promise** (ORD-PROM-5). When the Shortener
  notifies `r2` with a value whose `End` is an unresolved promise, the
  Holder may keep `fp` pending, its queue kept, and register `r2` itself as
  `fp`'s listener on that promise: one resolver serves both roles. Each time
  `r2` runs, ORD-DLV-2 resolves `fp` again, with the same choice; `r2` is
  thus run once from the wire and possibly again by ORD-RES-6. ORD-SCN-29
  witnesses the hold in `handoff`.
- **Model devices.** The Shortener's outstanding flush is a cell `<<"fl", v,
  u, r>>` of kind `"flush"` holding the listener and the committed target
  (ORD-FL-1). The confirmation turns it into a `"fwd"` cell to the presence
  of `r2` (ORD-FL-4), so ORD-DONE-3 (every resolver's cell resolved in a
  `Done` state) also says that every flush was confirmed. What the
  confirmation passes is the choice of record
  `ordering-flush-concurrent-shortening`.
- **Workloads** (ORD-WL-1): `pingpong` (two flushes at once on one path,
  each vat the other's Shortener and Terminator), `pingpong3` (three chained
  shortenings over two vats) and `bounceq` (an answer-requesting message
  sent on a promise, then pipelined on). A promise cycle is not a workload:
  with flush on and off it closes on a chain of one vat's own cells, on which
  `End` does not terminate, and handling it needs a rule for a detected
  cycle (a `break`), which ORD-OMIT-1 leaves out.

Reason, for each:

- Both settings: the same model shows the reordering and its repair, so
  the `Flush = FALSE` violations show that the properties detect what
  `op:flush` removes, and a property that passed vacuously would be noticed.
- The turn: PR #277's Holder "creates a new promise-resolver pair and
  fulfills the target resolver of the `op:flush` with the new promise"
  (record `captp-pr277-shortening-holder`); fulfilling a resolver is a
  delivery to an object, and every delivery is a turn (ORD-VAT-1), so the
  diversion runs after deliveries already queued ahead of it, as in a vat.
- The confirmation's descriptor: the PR's grammar comment allows
  `<desc:import-object> | <desc:import-promise>` and its text says
  `confirm-desc` "MUST be a `desc:import` representing a resolver on the
  sender's side" (record `captp-pr277-op-flush`); a resolver is an object.
  The choice has no effect on ordering, and the `messages` codec accepts
  both (decision `op-flush-pr277`).
- The hold: the PR says that once the Shortener fulfills the new resolver,
  "any messages sent to the Holder's promise since receiving the `op:flush`
  message are promise pipelined on the shorter promise reference" (record
  `captp-pr277-shortening-holder`). With the hold, when that reference is
  itself an unresolved promise, they are sent on only once it has resolved
  further. The model allows the hold at every other promise (ORD-PROM-5,
  decision `ordering-silence-is-nondeterminism`); allowing it at `fp` too
  keeps the checks covering implementations that hold until a chain
  settles.
- The workloads: without them ORD-FL-5, ORD-FL-4's passing of a target that
  has resolved since the flush, and ORD-REF-6 would have no witness
  (ORD-SCN-25 to ORD-SCN-27, ORD-SCN-30, ORD-SCN-31); `pingpong3` is the
  workload in which, by the unconfirmed prototype results that decision
  `ordering-flush-concurrent-shortening` reports, PR #277's concurrent rule
  and ORD-FL-5 are told apart.

## Alternatives

- **Check `Flush = TRUE` only** (the flush rules replace the draft's): the
  Contract loses `Flush`, and ORD-E2E-1's expected violations and the
  witnesses ORD-SCN-1 to ORD-SCN-21 go. The model would no longer show that
  its properties detect the reordering the flush repairs.
- **Handle `op:flush` at receipt**: ORD-FL-2 does ORD-FL-3's work, and
  `ItemKinds` loses `"flush"`. One fewer interleaving point, but the Holder
  would divert the flushed cell before running deliveries already in its run
  queue, which a vat that delivers to objects only in turns does not do.
- **No hold at the Holder's new promise, or a separate resolver for its own
  listener**: ORD-PROM-5's case for `fp` and ORD-SCN-29 change. Fewer
  states, but the checks would exclude, at `fp`, the hold they allow at
  every other promise.
- **Confirm with `desc:import-promise`**: ORD-FL-3's value and ORD-REF-5's
  case for a resolver position change. Allowed by the PR's grammar comment;
  it would describe an object as a promise, with no effect on ordering.
