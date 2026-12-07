---
id: ordering-0028
kind: hole
about: [ORD-FL-5, ORD-DONE-2, ORD-DONE-3, ORD-WL-1]
found-by: checker
class: decision
status: open
evidence: [research/pr277-blind-check/traces/cyc_none_both_flush5.txt, research/pr277-blind-check/traces/cyc_none_both_cellgrowth.txt, research/pr277-blind-check/traces/cyc_delay_both_mutualwait.txt, research/pr277-blind-check/traces/cyc_off_fwdcycle.txt]
---
# Liveness of the concurrent-shortening rule on a promise cycle is not checked

No workload of ORD-WL-1 is a promise cycle, so ORD-DONE-2 and ORD-DONE-3
(no deadlock; every flush confirmed in a `Done` state) are not checked
there for the rule of ORD-FL-5 and ORD-FL-4 (decision
`ordering-flush-concurrent-shortening`). A model fault, or a liveness
failure of the rule itself, confined to a cycle passes every check.

The workload `cyc` of the model saved at `research/pr277-blind-check/`
(`flush/Ordering.tla`) is a two-vat cycle: B's answer for `x` resolves to
B's question `y` (hosted by A), A's answer for `y` resolves to A's question
`x` (hosted by B); A pipelines `z` on `x`'s answer and B pipelines `v` on
`y`'s answer. No message can reach an object. TLC
on it found:

- **The node's `End` cannot represent the closed cycle.** With flush off
  (run `cyc_off_diag`, trace `traces/cyc_off_fwdcycle.txt`, 8 states),
  ORD-RES-4 tells B "your own answer `x`" and ORD-PROM-3 sets `y`'s
  question `fwd` to `x`'s answer while `x`'s answer is `fwd` to `y`'s
  question: a loop of one vat's own `"fwd"` cells. `End(cells, c)` follows
  `"fwd"` cells without a visited set and does not terminate there, so
  every rule that uses it (ORD-REF-3, ORD-PROM-5, the notification rules) is
  undefined; TLC reports a stack overflow (run `cyc_off_main`). The saved model bounds `End` at
  depth 40 and uses "no such loop" as a state constraint, so it explores the
  cycle only up to the step that closes it.
- **This rule: liveness not established.** With vats that may forward or
  hold (`Policy=both`), the state space does not close: each vat confirms
  at once and passes its own new pending promise, the vats then listen on
  the exchanged promises (ORD-LSN-1), and each notification is a resolution
  to a promise on another peer, so a new flush with a fresh promise pair
  follows. A fifth flush for the two promises is reached at 35 states
  (`cyc_none_both_FlushesAtMost4`, `traces/cyc_none_both_flush5.txt`); runs
  `cyc_none_both_c` and `cyc_none_both_f8` were stopped at about 2.1 and
  2.7 million distinct states with the depth still growing and no
  violation, and no state in which each vat waits on the other was seen.
  With `Policy=forward` the only deadlock found (`cyc_none_forward_c`, 14
  states) is the loop-closing step being disabled by the bounded `End`, not
  a protocol wait. With `Policy=hold` no flush is sent (143 states).
- **The delayed-answer alternative waits for ever** (`cyc_delay_both_c`,
  `traces/cyc_delay_both_mutualwait.txt`, 12 states): each vat holds back
  its confirmation of the other's flush until its own is confirmed, and
  neither flush completes.

Class `check-gap`, not `decision` or `upstream-gap`: no choice between
behaviours is pending, since the rule is decided; what is missing is a
check over a region of behaviour no workload reaches, the class of hole
`ordering-0023`, which lists the promise cycle among those regions.

## Resolution

Proposed: add a two-vat promise-cycle workload to ORD-WL-1, with a rule
for a vat that finds a loop of its own `"fwd"` cells (`End` defined on it,
for example by breaking the promise, which ORD-OMIT-1 now leaves out) and a
bound that closes the state space (a limit on flushes per promise, or no
listening by choice on a Shortener's new promise), then check ORD-DONE-2
and ORD-DONE-3 there with `Flush = TRUE`.

The class is `decision` (adjudication review, 2026-12-07): a check cannot
be added for this without choices that belong to the owner. ORD-WL-1 fixes
the workloads exactly, so a promise-cycle workload is a change of the node;
`End` follows `"fwd"` cells without stopping on a loop, so the node needs a
rule for a vat that finds a loop of its own cells; breaking the promise is
what ORD-OMIT-1 leaves out; and the bound that closes the state space is a
choice between a limit on flushes per promise and no listening by choice.
