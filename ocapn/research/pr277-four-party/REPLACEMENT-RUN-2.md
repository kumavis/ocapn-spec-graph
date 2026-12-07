# The four-vat scenario under the replacement text: `w` reaches C before `z`

A second run of the scenario of `REPLACEMENT-RUN.md` (same vats, objects,
promises and messages; see its Setup), with a different order of arrival: C
receives `w` before it receives `z`, and still delivers `z` first. It shows
the two waits that keep the order: `w` waits at C for a handoff's deposit
(the base protocol), and `z` waits at C's new local promise (the replacement
rule) instead of being forwarded to D.

The rules are cited as in `REPLACEMENT-RUN.md`: **R:…** is a paragraph of
`../pr277-proposal/REVISED-TEXT.md`; **Spec:Handoffs** is the specification's
section on third-party handoffs, including its rule for a withdrawal that
arrives before its deposit: the Exporter leaves the withdrawal's answer
unresolved until the deposit arrives. Sessions are FIFO per pair
of vats and direction.

This run is built by hand. It is not a model-checker trace. A second agent
checked it row by row (`REPLACEMENT-REVIEW-2.md`): no row is wrong; its
corrections of wording are applied below.

## What differs from the first run

In the first run B is in the concurrent case: it receives C's flush for P2
before A's response, so it passes A its own new promise and `w` travels
through B. Here A's response reaches B first. B's chain for P1 then still
ends at P2 on C, so B hands A that reference by a third-party handoff, and
`w` goes from A straight to C, where it can arrive before `z`. C is in the
concurrent case in both runs.

New local promises: `nA` (A's, on flush 1), `nC` (C's, on flush 3), `nB`
(B's, on flush 2, at the end).

## Events

| # | Vat | Event (session) | State after | Rule |
|---|---|---|---|---|
| 1 | A | sends `x` on A→B | | ordinary delivery |
| 2 | B | receives `x`; `bob` runs: sends `y1` on B→C; P1 is fulfilled with P2 on C; sends flush 1 on B→A | B is Shortener of S1 | R:Shortener-1 (the flush is chosen) |
| 3 | C | receives `y1`; `c1` runs: sends `y2` on C→D; P2 is fulfilled with P3 on D; sends flush 2 on C→B | C is Shortener of S2. Flush 2 is slow: B receives it at row 20 | R:Shortener-1 (the flush is chosen) |
| 4 | A | sends `z` on P1: on A→B | | promise pipelining |
| 5 | A | receives flush 1: makes `nA`; its reference to P1 now leads to `nA`; sends response 1 on A→B | A sends nothing more to P1 on A→B | R:Holder-1, R:Holder-2, R:Receiving |
| 6 | A | sends `w` on P1: it waits at `nA` | `nA` holds `w` | R:Holder-2 |
| 7 | D | receives `y2`; `d1` runs: sends `y3` on D→C; P3 is fulfilled with P4 on C; sends flush 3 on D→C | D is Shortener of S3 | R:Shortener-1 ("which could be the Holder"; the flush is chosen) |
| 8 | B | receives `z` (to P1); sends it on toward P2, on B→C | `z` is slow on B→C: C receives it at row 15 | R:Shortener-2: B has answered no flush for P2 |
| 9 | B | receives response 1: fulfils A's new resolver with the end of its chain, P2 on C. P2 is hosted by neither A nor B: a third-party handoff. Sends the deposit of P2 for A on B→C, behind `z`; sends "`nA` := P2, collect it from C" on B→A | S1 is complete. B was not in the concurrent case: flush 2 has not reached it | R:Shortener-3; Spec:Handoffs |
| 10 | C | receives `y3`; `c2` runs and returns itself | P4 is fulfilled with `c2` | ordinary delivery; nobody listens on P4 |
| 11 | C | receives flush 3: makes `nC`; its reference to P3 now leads to `nC`; sends response 3 on C→D at once | C is in the concurrent case (flush 2 outstanding); C sends nothing more to P3 on C→D | R:Holder-1, R:Important-a |
| 12 | A | receives "`nA` := P2, collect it from C": sends the withdrawal on A→C (A and C already have a session); `nA` resolves to the withdrawal's answer, so `w` is pipelined on it: sent on A→C. Permitted, not required: A may instead hold `w` until row 18 and send it to P2; it then still reaches C after the deposit | `nA` is empty | Spec:Handoffs; R:Holder-3; promise pipelining |
| 13 | C | receives the withdrawal. The deposit has not arrived: C leaves the withdrawal's answer unresolved | | Spec:Handoffs (a withdrawal waits for its deposit) |
| 14 | C | receives `w`, addressed to the withdrawal's answer: it waits with the withdrawal | **C has `w` and has not yet received `z`** | promise pipelining on an unresolved answer |
| 15 | C | receives `z` (to P2). P2 leads to P3, which now leads to `nC`, unresolved: `z` waits at `nC` | `nC` holds `z` | **R:Important-b**, R:Holder-2 ("or one it is forwarding for another peer") |
| 16 | C | receives the deposit: the withdrawal's answer is P2. `w` is released to P2, which leads to `nC`: `w` waits at `nC` behind `z`. Sends "here is P2" on C→A (one permitted reading; C may also answer later, with `c2`). No flush is due: P2 is C's own promise | `nC` holds `z`, `w` | Spec:Handoffs; R:Holder-2 (messages wait "in the order the Holder handles them") |
| 17 | D | receives response 3: fulfils C's new resolver with the end of its chain, P4, which C hosts. Sends "`nC` := P4" on D→C | S3 is complete | R:Shortener-3 (hosted by the Holder: no handoff) |
| 18 | A | receives "here is P2" | A has a direct reference to P2 on C | Spec:Handoffs |
| 19 | C | receives "`nC` := P4": `nC` resolves to P4, which is `c2`. `z` is delivered to `c2`, then `w` | **`c2` receives `z`, then `w`** | R:Holder-3 (pipelined "in order") |
| 20 | B | receives flush 2: makes `nB`; its reference to P2 now leads to `nB`; sends response 2 on B→C at once | B sends nothing more to P2 on B→C | R:Holder-1 |
| 21 | C | receives response 2: fulfils B's new resolver with the end of its chain. P2 leads to P3, to `nC`, to P4, to `c2`, an object C hosts: C passes `c2`. Sends "`nB` := `c2`" on C→B | S2 is complete | **R:Important-c** ("If the new local promise has been fulfilled since, the end of the chain is found from what that promise was fulfilled with"), R:Shortener-3 |
| 22 | B | receives "`nB` := `c2`" | B has a direct reference to `c2` | R:Holder-3 |

## Why the order holds in this run

`z` is on B→C before the deposit (rows 8, 9). C releases `w` only when the
deposit arrives (row 16), so after it has received `z` (row 15). When `z`
arrives, C has already answered flush 3, so it sends nothing more toward P3
on D: `z` waits at `nC`. `w`, released later, is routed the same way and
waits behind it. Both are delivered when `nC` resolves.

Under PR 277's text the same arrivals lose the order, provided C answers
flush 3 at once as that text allows; the loss is then forced, not a race: at row 15 C forwards
`z` to D, behind response 3; at row 16 `w` goes to C's new local promise;
D answers response 3 before `z` reaches it; `w` is delivered when "`nC` :=
P4" arrives, and `z` comes back from D afterwards.

## What differs from PR 277's text in this run

| Row | PR 277's text | Replacement |
|---|---|---|
| 15 | C forwards `z` to D, behind response 3 | `z` waits at C's new promise `nC` |
| 19 | `c2` receives `w` when "`nC` := P4" arrives; `z` returns from D afterwards | `c2` receives `z`, then `w` |
| 21 | C hands B the reference to P3 on D | C passes the end of its chain, `c2` |

Rows 9, 12 to 14 and 16 (the handoff, and `w` waiting for the deposit) are
the same under both texts.

## Session order check

| Session | Sent (row) | Received (row) |
|---|---|---|
| A→B | `x` 1, `z` 4, response 1 5 | 2, 8, 9 |
| B→A | flush 1 2, "`nA` := P2, collect it from C" 9 | 5, 12 |
| B→C | `y1` 2, `z` 8, deposit 9, response 2 20 | 3, 15, 16, 21 |
| C→B | flush 2 3, "`nB` := `c2`" 21 | 20, 22 |
| C→D | `y2` 3, response 3 11 | 7, 17 |
| D→C | `y3` 7, flush 3 7, "`nC` := P4" 17 | 10, 11, 19 |
| A→C | withdrawal 12, `w` 12 | 13, 14 |
| C→A | "here is P2" 16 | 18 |

## Not shown

No vat listens on a new local promise handed to it, so no further flush is
sent. No `op:gc-*` messages are shown.
