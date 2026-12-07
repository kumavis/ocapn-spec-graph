---
id: ordering-0025
kind: hole
about: [ORD-FL-4, ORD-FL-5, ORD-E2E-1, ORD-FLG-3, ORD-WL-1]
found-by: spec-author
class: decision
status: resolved
evidence: [research/pr277-blind-check/traces/wide_pp3_e2e.txt, research/pr277-blind-check/traces/rs_route_forward_pp4_e2e.txt, research/pr277-blind-check/REPORT.md]
---
# PR #277's concurrent-shortening rule reorders messages on a chain of three shortenings

PR #277 at 054a400, as amended by 7db1e2f, says that a first Shortener that
receives its own `op:flush` from a second Shortener while waiting for its
Holder's response "MUST continue to forward any messages from the Holder to
the second Shortener until the first Shortener receives the flush response
from the Holder", then "MUST pass the reference to the second Shortener,
even if it has access to an even shorter promise", and "MUST still prevent
any other messages from being sent through to the second Shortener".

**Reading modelled** (in an unsaved prototype of the node's model, every
other rule as in the node). A vat `v` with an outstanding flush to Holder `u`, committed
to its remote cell `tgt`, that has answered an `op:flush` for `tgt` (ORD-FL-3:
`tgt` is diverted to `v`'s new promise) routes every `deliver` it receives
*from `u`* whose target's chain passes through `tgt` to `tgt`'s committed
address (the second Shortener, addressed as `tgt` was), and not to `End`.
Every other message routed on `tgt` goes to the new promise's queue ("prevent
any other messages"). At the confirmation it passes `tgt`'s committed address
(ORD-FL-4 with the committed target instead of `End`). With this reading
every guarantee holds in the nine earlier workloads, `pingpong` and
`bounceq`, and ORD-E2E-1 is violated in `pingpong3` and in the all-promise
variant below.

**Counterexample, all promises (class (c): a genuine reordering under PR
#277's own rules for promises).** Two vats, workload `x` A→`bob` (answer `y`),
`y` B→`a` (answer `y2`), `y2` A→`bob` (answer `y3`), `y3` B→`a2` (resolved
to `a2`, an object of A, so the last notification is an ordinary
`import-object`), and `z`, `w` from A on `x`'s answer. Chain: P1 = B's answer
for `x` → P2 = A's answer for `y` → P3 = B's answer for `y2` → P4 = A's
answer for `y3` → `a2`. Each of the first three resolutions is "a promise on
another peer (which could be the Holder)": B shortens P1 for Holder A, A
shortens P2 for Holder B, B shortens P3 for Holder A. Found by TLC in 32
steps, with resolve-me resolvers always given, and no holds, defers or
spontaneous listens (they are not needed):

| # | Steps (condensed) | Effect |
|---|---|---|
| 1 | A sends `x`; B runs bob's turn | B sends `y` to `a`; P1 → B's question for `y`; B→A `op:flush` (r_x) |
| 2 | A runs a's turn for `y` | A sends `y2` to `bob`; P2 → A's question for `y2`; A→B `op:flush` (r_y) |
| 3 | A sends `z` on P1; A's flush turn (r_x); A sends `w` | `z` on A→B; A's reference to P1 → `fp1`, confirmation to B; `w` queued at `fp1` |
| 4 | B runs bob's turn for `y2` | B sends `y3` to `a2`; P3 → B's question for `y3`; B→A `op:flush` (r_y2) |
| 5 | B receives `z` | P1's chain still ends at B's question to A: `z` sent B→A to P2 |
| 6 | A runs a2's turn; A's flush turn (r_y2) | P4 → `a2`; A's reference to P3 → `fp2`, confirmation to B (A→B) |
| 7 | A receives `z` on P2 (from B; A's flush r_y outstanding) | the PR's rule: A forwards `z` to the second Shortener, A→B to P3, **behind its confirmation of step 6** |
| 8 | B's flush turn (r_y); A's confirmation turn (r_y) | B's reference to P2 → `fpB`; A passes P3 (committed) to B |
| 9 | B's confirmation turn (r_x), then (r_y2) | B passes P2 to A's `fp1`; B passes P4 to A's `fp2`, before it has received `z` |
| 10 | A's resolve turns for `fp1`, `fp2` | `w`: `fp1` → P2 → (chain at A) `fp2`, queued; `fp2` → P4 → `a2`: **`w` delivered to `a2`** |
|  | | `z` is still on A→B, to go to P3 at B, then P4 at A, then `a2`: ORD-E2E-1 is false |

In the node's workload `pingpong3` (the last link is the object `a2`, so the
third flush is the node's extension to objects, decision
`ordering-flush-trigger`) the same reading is violated in 28 steps of the
unrestricted model.

**Why.** The flush's argument is that a Holder sends nothing on the old path
after its confirmation: the Shortener receives everything the Holder sent
there before the confirmation, routes it, and only then passes the shorter
reference. The PR's rule makes the first Shortener, as the second
Shortener's Holder, keep sending on the old path after it has confirmed. The
second Shortener may already have passed its shorter reference when those
messages arrive, and the first Shortener's diverted queue, released along
that shorter reference, overtakes them (steps 6 to 10). This needs three
chained shortenings. It does not arise with two (`pingpong`), where the
PR's forwarding rule is needed: without it, the Holder's messages wait in the
first Shortener's diverted queue while the committed target, which is
shorter, is passed, and a later message overtakes them (`pingpong`, 22
steps).

**Variants tried** (prototype, `Flush = TRUE`):

| Forward the Holder's messages to the second Shortener? | At the confirmation pass | Result |
|---|---|---|
| yes, until the flush response (PR #277) | the committed target (PR #277) | violated: `pingpong3` (28 steps), all-promise chain (32) |
| yes, until the flush response | `End` of the committed target | violated: `pingpong3`, all-promise chain |
| yes, also after the flush response | the committed target | violated: `pingpong3` (28 steps) |
| no | the committed target | violated: `pingpong` (22 steps) |
| **no** | **`End` of the committed target** | **holds**: all twelve workloads; all-promise chain (4 686 906 distinct states) |

## Resolution

Resolved by decision `ordering-flush-concurrent-shortening` (status
`decided`): the last row of the table above. A Shortener with a flush
outstanding confirms a second `op:flush` at once (ORD-FL-5, by ORD-FL-2 and
ORD-FL-3), routes every later message on the diverted cell, its own
Holder's included, into its new promise's queue (ORD-FL-5, ORD-REF-3), and
at its own confirmation passes `End` of its committed target (ORD-FL-4).
The requirements carrying it are ORD-FL-4, ORD-FL-5 and the guarantee
ORD-FLG-3 (no `deliver` addressed as the flushed reference sits behind a
Holder's confirmation on its session; that this says less than "a Holder
sends nothing on the old path after its confirmation" is hole
`ordering-0029`),
with ORD-E2E-1 an ordinary passing check in every workload of ORD-WL-1 with
`Flush = TRUE`; the witnesses are ORD-SCN-25 to ORD-SCN-27, the vector V11
and the excluded step N4; `pingpong3` is the workload of ORD-WL-1 that
tells PR #277's rule apart from this one. No requirement changed in
resolving it.

The counterexample above is reproduced by a saved independent model,
`research/pr277-blind-check/`: PR #277's rule violates ORD-E2E-1 on its
workload `pp3` (the all-promise chain's shape, `y2` sent to a second object
of B; run `wide_pp3_e2e`, 31-state trace) and on `pp4` narrowed by
`Restrict` (run `rs_route_forward_pp4_e2e`, 37-state trace), while the
decided rule holds there (`c2_both_pp3_all`, 9 764 154 distinct states;
`rs_none_forward_pp4_all`, 412 259). In ORD-WL-1's own workloads the
difference is reproduced from the generated model
(`spec/holes/evidence/ordering/adv-2026-12-07/`, made by
`variants/mkpr.py`): with PR #277's rule in place of ORD-FL-4 and ORD-FL-5,
ORD-FLG-3 is violated in `pingpong` (10 states, the step N4) and in
`pingpong3` (13 states), and ORD-E2E-1 is violated in `pingpong3` (25
states, 209 468 distinct states; `traces/pr277_pingpong3_E2EFifo.txt`). This rule's liveness on a promise cycle is
not established: hole `ordering-0028`.
