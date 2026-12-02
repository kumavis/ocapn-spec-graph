---
id: ordering-flush-concurrent-shortening
kind: decision
status: needs-owner
affects: [ORD-FL-4, ORD-FL-5, ORD-FLG-3, ORD-E2E-1, ORD-SCN-25, ORD-SCN-26, ORD-SCN-27]
sources: [upstream:captp-pr277-shortening-shortener, upstream:captp-pr277-shortening-holder]
---
# A Shortener with a flush outstanding confirms a second `op:flush` at once, then queues its own Holder's messages too, and at its confirmation passes `End` of its committed target

## Decision

Concurrent shortening, with `Flush = TRUE`: vat `v` has an outstanding
flush to its Holder `u` (ORD-FL-1: the cell `fl` with `cells[fl].k =
"flush"`, committed to `v`'s remote cell `tgt`) when it receives an
`op:flush` from a vat `s` for which `v` is the Holder (a second Shortener).

- **The second flush is confirmed at once** (ORD-FL-5). `v` handles it by
  ORD-FL-2 and ORD-FL-3 like any other: in its flush turn it creates its new
  promise `fp` and resolver `r2`, resolves the flushed cell to `fp`, and
  sends the confirmation to `s` in the same turn. Nothing is parked, and no
  step is enabled only after another vat's flush completes.
- **No forwarding after that turn** (ORD-FL-5). From then on `v` routes
  every message on the diverted cell, or on a cell resolved to it, into
  `fp`'s queue (ORD-REF-3), including the messages its own Holder `u` sends.
  No rule sends `u`'s messages on to `s`.
- **The confirmation passes `End` of the committed target** (ORD-FL-4).
  When `u`'s confirmation runs at `v`, `v` notifies `u`'s new resolver with
  `End(cells, tgt)` taken in that step, by ORD-RES-1, by ORD-RES-2's
  `import-promise` option, or by ORD-RES-3 or ORD-RES-4, and never by
  ORD-FL-1 or a defer. That is `tgt` itself unless `tgt` has resolved since
  the flush was sent: then it is `v`'s presence of another cell of the same
  host, or `v`'s new promise `fp` (still pending: passed as
  `import-promise`, so `u` keeps pipelining through `v`), or what `fp` has
  resolved to since, which may be shorter than `tgt`.

ORD-FLG-3 is the property this relies on, checked in every workload: once a
Holder `h` has put its confirmation on the session `h`→`s`, no later message
on that session is a `deliver` addressed as the flushed reference. Witnesses:
ORD-SCN-25 (a second flush answered while the first is outstanding, in
`pingpong` and `pingpong3`), ORD-SCN-26 (a Holder's messages wait at its
Shortener's new promise, `pingpong`), ORD-SCN-27 (the confirmation passes a
target that has resolved since the flush, `pingpong`). Vector V11 is a
behaviour of `pingpong` under this rule; N4 is the step this rule excludes.

Reason. The pinned text is PR #277 at 054a400, section "Promise shortening
from the Shortener's perspective" (record
`captp-pr277-shortening-shortener`):

> In that case the first Shortener MUST continue to forward any messages
> from the Holder to the second Shortener until the first Shortener receives
> the flush response from the Holder. Upon receiving the flush response from
> the Holder, the first Shortener MUST pass the reference to the second
> Shortener, even if it has access to an even shorter promise.
>
> While the first Shortener still forwards messages from the Holder to the
> second Shortener during flushing, the first Shortener MUST still prevent
> any other messages from being sent through to the second Shortener.

This choice keeps what makes that paragraph wait-free: the first Shortener
answers the second flush as the PR's Holder section says any Holder does
(record `captp-pr277-shortening-holder`: it "creates a new promise-resolver
pair and fulfills the target resolver ... The Holder then sends the new
resolver"). It departs from the paragraph in two places. It does not keep
forwarding the Holder's messages to the second Shortener (ORD-FL-5), so the
"MUST still prevent any other messages" sentence has nothing left to
restrict: every message is held back in `fp`'s queue. And it passes `End` of
the committed target, not "the reference to the second Shortener, even if
it has access to an even shorter promise" (ORD-FL-4). A peer that
implements the PR's paragraph observes both: messages it sends after its
confirmation are queued at the first Shortener rather than sent on, and it
may be handed the first Shortener's new promise, or a reference shorter
than the second Shortener's.

Why the forwarding is dropped: a flush keeps order because a Holder sends
nothing on the old path after its confirmation. The Shortener receives, on
the FIFO session, everything the Holder sent there before the confirmation,
routes it, and only then passes the shorter reference. A first Shortener
that keeps forwarding its Holder's messages to the second Shortener after
confirming the second Shortener's flush is that second Shortener's Holder
sending on the old path after its confirmation. Those messages can reach the
second Shortener after it has passed its shorter reference, while the first
Shortener's diverted queue, released along that reference, overtakes them.

Model-checking results. These come from a prototype of the model with each
variant below, run with TLC 2.19 under `VIEW View` with `Flush = TRUE` on
the fixed programs named; the prototype is not saved as evidence, so no one
can re-run them, and they are unconfirmed. The "all-promise chain" is a
two-vat program: A sends `x` to `bob` asking for an answer; bob's turn sends
`y` to `a`, a's turn sends `y2` to `bob`, bob's turn sends `y3` to `a2`,
which returns itself; each answer resolves to the next, and A sends `z`
then `w` on `x`'s answer.

| Forward the Holder's messages to the second Shortener? | At the confirmation, pass | Reported result |
|---|---|---|
| yes, until the flush response (PR #277) | the committed target (PR #277) | ORD-E2E-1 violated in `pingpong3` (28 steps) and the all-promise chain (32 steps) |
| yes, until the flush response | `End` of the committed target | violated in `pingpong3` and the all-promise chain |
| yes, also after the flush response | the committed target | violated in `pingpong3` (28 steps) |
| no | the committed target | violated in `pingpong` (22 steps) |
| no (this choice) | `End` of the committed target | every guarantee holds in the twelve workloads of ORD-WL-1 and in the all-promise chain (4 686 906 distinct states) |

What the choice costs: a Holder whose Shortener received a second flush
before the Holder's confirmation may be given the Shortener's new promise
and keep pipelining through the Shortener. It reaches the shorter reference
later, by another flush, once that promise resolves and the Holder listens
on it or holds (ORD-PROM-5): shortening is delayed, not lost. No step waits
on another vat's flush, so the rule adds no deadlock; ORD-DONE-2 is checked
in every workload with both values of `Flush`.

## Alternatives

- **PR #277's paragraph as written**: ORD-FL-5 gains a rule that forwards
  every message received from the Holder whose chain passes through the
  diverted cell to the second Shortener, addressed as that cell was, until
  the Holder's confirmation runs, and routes every other such message into
  `fp`'s queue; ORD-FL-4 passes the committed target's address instead of
  `End`. In V11 B sends `z` on to A addressed to `y`'s answer at step 6
  (the step N4 forbids) and passes its question for `y`, not `fp_B`, at
  step 8; ORD-SCN-27's resolved target is no longer what is passed; N4 is
  withdrawn and ORD-FLG-3 is no longer a guarantee. By the unconfirmed prototype result above, ORD-E2E-1 and
  ORD-FLG-3 would then be stated as expected violations in `pingpong3`.
- **Park the second `op:flush`** until the first flush's confirmation:
  ORD-FL-5 gains a parked set and an unparking step, and V11 changes from
  step 5 on (B parks A's flush instead of confirming it). A parked flush waits on another vat's confirmation; when
  two vats each shorten to the other's promise (a promise cycle), each parks
  the other's flush and neither ever confirms. PR #277's earlier text, at its
  commit 5baffee, had such a wait ("the Shortener MUST wait until it
  receives the yet-shorter promise and then pass that promise"); its commit
  7db1e2f replaced it with the paragraph quoted above.
- **Delay the confirmation of the second flush until the first flush's
  confirmation arrives**: the same wait, with the same deadlock on a promise
  cycle.
