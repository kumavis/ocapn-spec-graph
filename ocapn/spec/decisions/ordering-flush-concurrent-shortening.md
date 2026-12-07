---
id: ordering-flush-concurrent-shortening
kind: decision
status: decided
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
Shortener's diverted queue, released along that shorter reference, overtakes
them. This needs a vat that forwards a promise's queued messages as soon as
the promise resolves to another unresolved promise, which ORD-PROM-5 permits;
when every vat holds them until the chain settles, the concurrent case is
not reached in the saved model's `pp2` and `pp3` below
(`ws_route_hold_pp2`, `ws_route_hold_pp3`).

What the choice costs: a Holder whose Shortener received a second flush
before the Holder's confirmation may be given the Shortener's new promise
and keep pipelining through the Shortener. It reaches the shorter reference
later, by another flush, once that promise resolves and the Holder listens
on it or holds (ORD-PROM-5): shortening is delayed, not lost. No step waits
on another vat's flush, so the rule adds no wait of its own; ORD-DONE-2 is
checked in every workload of ORD-WL-1 with both values of `Flush`. On a
promise cycle, which no workload exhibits, its liveness is not established
(hole `ordering-0028`).

### Evidence

Every result below is for fixed workloads within the bounds TLC explored;
none is a proof for arbitrary programs.

**Saved and re-runnable: an independent model.** The directory
`research/pr277-blind-check/` holds a model of PR #277's flush rules built
from the PR's text at 054a400 on top of the locked pinned-draft model, its
TLC configurations (`flush/`), traces (`traces/`) and the commands that
re-run them (`REPORT.md`, sections 9 and 10). It compares three rules: the
PR's paragraph as written (`BypassRule=route`), the delayed answer of the
alternatives below (`BypassRule=delay`), and this rule (`BypassRule=none`,
`PassRule=end`). It flushes also when a promise is fulfilled with an object
on another peer (`Scope=wide`), as ORD-FL-1 does. `Policy` sets whether a
promise resolved to another unresolved promise forwards its queue at once
(`forward`), holds it until the chain settles (`hold`), or may do either
(`both`). Its workloads are its own, all between vats A and B, with `z` and
`w` sent by A on its question for `x`: `pp3` is a chain of four answers, `x`
to `bob` on B, `y1` to `a1` on A, `y2` to `b1` on B, `y3` to `a2` on A, each
answer resolved to the next and `a2` returning itself; `pp2` stops at
`y2`, `b1` returning itself; `pp4` adds `y4` to
`b2` on B. `Restrict` narrows `pp4`: every answer-requesting message carries
a resolve-me resolver and no vat listens by choice (ORD-LSN-1 off). `pp3`
is not ORD-WL-1's `pingpong3`, whose chain has three answers and ends at an
object of A. The thirteen small workloads of that model include nine with the same
definitions as in ORD-WL-1: every workload of ORD-WL-1 other than
`pingpong`, `pingpong3` and `bounceq`.

| Rule | Workload | Policy | Run | Result |
|---|---|---|---|---|
| this rule | 13 small workloads incl. `pp3` | each of the three | `c2_<policy>_<workload>_all` | ORD-E2E-1, deadlock freedom, every sent message delivered, every flush completed: all hold; `pp3` under `both` 9 764 154 distinct states |
| this rule | `pp4`, `Restrict` | `forward` | `rs_none_forward_pp4_all` | all hold, 412 259 distinct states |
| this rule | `pp4`, `Restrict` | `both` | `rs_none_both_pp4_all` | all hold, 2 763 912 distinct states |
| this rule | `pp4`, unrestricted | `hold` | `p4_none_hold` | all hold, 3 469 distinct states |
| PR #277 | `pp3` | `both` | `wide_pp3_e2e` | ORD-E2E-1 violated, 31-state trace (`traces/wide_pp3_e2e.txt`) |
| PR #277 | `pp3` | `forward` | `r_forward_end_TRUE_pp3_e2e` | ORD-E2E-1 violated, 31-state trace |
| PR #277 | `pp3` | `hold` | `r_hold_end_TRUE_pp3_e2e`, `ws_route_hold_pp3` | holds; the concurrent case is never reached |
| PR #277 | `pp4`, `Restrict` | `forward` | `rs_route_forward_pp4_e2e` | ORD-E2E-1 violated, 37-state trace |
| delayed answer | 13 small workloads | each of the three | `fixm_<policy>_<workload>` | all hold |
| delayed answer | `pp4`, `Restrict` | `forward` | `rs_delay_forward_pp4_all` | ORD-E2E-1 violated, 32-state trace (`traces/rs_delay_forward_pp4_e2e.txt`) |
| delayed answer | promise cycle `cyc` | `both` | `cyc_delay_both_c` | every flush completed violated: each vat holds back its confirmation until the other's arrives, 12-state trace (`traces/cyc_delay_both_mutualwait.txt`) |

PR #277's violation in `pp3` is found under each of its readings tried
(what is passed at the confirmation: the recorded or the current reference;
deferral of a remote listener allowed or not) with `Policy` `forward` or
`both`. Three of these runs were re-run from the saved files with the same
verdicts and trace lengths: `rs_route_forward_pp4_e2e`,
`rs_delay_forward_pp4_all` and `rs_none_forward_pp4_all`. Not established
for this rule by these runs: liveness on a promise cycle (hole
`ordering-0028`), `pp4` without `Restrict` under `forward` or `both`, and
the concurrent case with three or more vats.

**Reported only, not re-runnable: a prototype of this node's model.** The
following come from a prototype of the node's model with each variant
below, run with TLC 2.19 under `VIEW View` with `Flush = TRUE`; it is not
saved, so they cannot be re-run. The "all-promise chain" is `pp3` above
with `y2` sent to `bob` rather than to `b1`.

| Forward the Holder's messages to the second Shortener? | At the confirmation, pass | Reported result |
|---|---|---|
| yes, until the flush response (PR #277) | the committed target (PR #277) | ORD-E2E-1 violated in `pingpong3` (28 steps) and the all-promise chain (32 steps) |
| yes, until the flush response | `End` of the committed target | violated in `pingpong3` and the all-promise chain |
| yes, also after the flush response | the committed target | violated in `pingpong3` (28 steps) |
| no | the committed target | violated in `pingpong` (22 steps) |
| no (this choice) | `End` of the committed target | every guarantee holds in the twelve workloads of ORD-WL-1 and in the all-promise chain (4 686 906 distinct states) |

Of these, the saved model confirms the first and last rows on its `pp3`,
the all-promise chain's shape, and this rule's row on the nine shared
workloads.

**Saved and re-runnable: variants of the generated model.** The directory
`spec/holes/evidence/ordering/adv-2026-12-07/` holds the model adversary's
variants of the unit's own model (generation 3), made by `variants/mkpr.py`
from `gen/ordering/Ordering.tla`, with the traces TLC found against the
unit's properties and `Flush = TRUE`. They reproduce all four rejected rows
in ORD-WL-1's workloads:

| Forward the Holder's messages to the second Shortener? | At the confirmation, pass | Result in `pingpong` | Result in `pingpong3` |
|---|---|---|---|
| yes, until the flush response (PR #277) | the committed target (PR #277) | ORD-FLG-3 violated, 10 states (the step N4); ORD-E2E-1 holds | ORD-FLG-3 violated, 13 states; ORD-E2E-1 violated, 25 states, 209 468 distinct states (`traces/pr277_pingpong3_E2EFifo.txt`) |
| yes, until the flush response | `End` of the committed target | every property holds | ORD-E2E-1 violated, 25 states |
| yes, also after the flush response | the committed target | every property holds | ORD-E2E-1 violated, 29 states |
| no | the committed target | ORD-E2E-1 violated, 23 states (`traces/nofwd_passCommitted_pingpong_E2EFifo.txt`) | ORD-E2E-1 violated, 25 states |

In `bounceq` the concurrent case does not arise and no variant differs from
this rule. This rule's own row is the unit's check: every guarantee holds in
the twelve workloads of ORD-WL-1 with `Flush = TRUE` (`pingpong3`: 412 431
distinct states). The prototype's step counts differ from these because it
was a different model.

### What would reopen the choice

- PR #277's text for the concurrent case (the paragraph quoted above, or the
  Holder section it relies on) changes.
- A workload in which this rule violates ORD-E2E-1, ORD-FLG-3 or
  ORD-DONE-1 to ORD-DONE-3: in particular a promise cycle, the one known
  region where its liveness is untested (hole `ordering-0028`), `pp4`
  without `Restrict`, or a concurrent shortening involving three or more
  vats.
- Interoperation with a peer that implements the PR's paragraph and depends
  on being sent the forwarded messages, or on being passed the second
  Shortener's reference rather than a shorter one.

## Alternatives

- **PR #277's paragraph as written** (quoted above: keep forwarding the
  Holder's messages to the second Shortener until the Holder's flush
  response, then pass the second Shortener's reference even when a shorter
  one is held, and prevent any other message from going through): ORD-FL-5
  gains a rule that forwards every message received from the Holder whose
  chain passes through the diverted cell to the second Shortener, addressed
  as that cell was, until the Holder's confirmation runs, and routes every
  other such message into `fp`'s queue; ORD-FL-4 passes the committed
  target's address instead of `End`. In V11 B sends `z` on to A addressed to
  `y`'s answer at step 6 (the step N4 forbids) and passes its question for
  `y`, not `fp_B`, at step 8; ORD-SCN-27's resolved target is no longer what
  is passed; N4 is withdrawn and ORD-FLG-3 is no longer a guarantee.
  Rejected because it reorders messages: in the saved model ORD-E2E-1 is
  violated on `pp3` (31-state trace, `wide_pp3_e2e`) and on `pp4` with
  `Restrict` (37 states, `rs_route_forward_pp4_e2e`) whenever vats may
  forward queued messages at once, which ORD-PROM-5 permits; by the
  prototype, also in `pingpong3` (28 steps), where ORD-E2E-1 and ORD-FLG-3
  would be stated as expected violations.
- **Delay the answer to the second Shortener**: as PR #277's paragraph, but
  the first Shortener sends its confirmation of the second flush only in the
  turn that runs its own Holder's confirmation. ORD-FL-5 gains the forwarding
  rule above and a set of held-back confirmations released by ORD-FL-4; V11
  changes from step 5 on (B holds back its confirmation to A). Rejected
  because it both reorders and waits: in the saved model it holds in the
  thirteen small workloads under every `Policy` (`fixm_*`), but ORD-E2E-1 is
  violated on `pp4` with `Restrict` under `forward` and `both` (32-state
  trace, `rs_delay_forward_pp4_all`, `rs_delay_both_pp4_all`): a Holder's
  message that reached the second Shortener earlier and was queued at a new
  promise from another flush is overtaken by a later one that the forwarding
  rule sends straight on. On the promise cycle `cyc` each vat holds back its
  confirmation until the other's arrives, and neither flush ever completes
  (12-state trace, `cyc_delay_both_c`).
- **Park the second `op:flush`** until the first flush's confirmation:
  ORD-FL-5 gains a parked set and an unparking step, and V11 changes from
  step 5 on (B parks A's flush instead of confirming it). A parked flush
  waits on another vat's confirmation; when two vats each shorten to the
  other's promise (a promise cycle), each parks the other's flush and neither
  ever confirms, the same mutual wait as the delayed answer's on `cyc`. PR
  #277's text at its commit 5baffee had such a wait ("the Shortener MUST
  wait until it receives the yet-shorter promise and then pass that
  promise"); its commit 7db1e2f replaced it with the paragraph quoted above.
