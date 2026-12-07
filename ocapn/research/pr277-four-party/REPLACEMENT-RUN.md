# The four-vat scenario under the proposed replacement text

The scenario and the order of events are those of the 22-row run in
`REVIEW.md`, section 5 (PR 277's text; `w` is delivered before `z`), as far
as the replacement text allows them. The rules applied here are those of
`../pr277-proposal/REVISED-TEXT.md`, cited as **R:Intro**, **R:Shortener-1**
to **R:Shortener-3** (the three paragraphs of the Shortener's section before
the Important paragraph), **R:Important-a/b/c** (its three bullets),
**R:Important-last** (the paragraph after the bullets), **R:Holder-1** to
**R:Holder-3** (the Holder's three paragraphs) and **R:Receiving**. Sessions
are FIFO per pair of vats and direction.

This run is built by hand. It is not a model-checker trace. A second agent
checked it row by row against the replacement text
(`REPLACEMENT-REVIEW.md`): no row is wrong; its corrections to the setup,
the labels, the citations and the ordering argument are applied below.

## Setup

Vats A, B, C, D. Objects: `bob` on B, `c1` and `c2` on C, `d1` on D.

- `x`: A to `bob`, asking for an answer. P1 is B's answer for `x`; A's
  resolver for it is the listener's resolver.
- `y1`: sent by `bob`'s turn to `c1`. P2 is C's answer for `y1`. `bob` returns
  P2, so P1 is fulfilled with P2 (a promise on C). `y1` carries a
  resolve-me-desc, so B is the listener on P2.
- `y2`: sent by `c1`'s turn to `d1`. P3 is D's answer for `y2`. `c1` returns
  P3, so P2 is fulfilled with P3 (a promise on D). `y2` carries a
  resolve-me-desc, so C is the listener on P3.
- `y3`: sent by `d1`'s turn to `c2`. P4 is C's answer for `y3`. `d1` returns
  P4, so P3 is fulfilled with P4 (a promise on C). `y3` carries no
  resolve-me-desc: D does not listen on P4. `c2` returns itself, so P4 is
  fulfilled with `c2`.
- A sends `z`, then `w`, on P1. Both must reach `c2`, `z` first.

Shortenings: S1 (Holder A, Shortener B, toward C), S2 (Holder B, Shortener
C, toward D), S3 (Holder C, Shortener D, toward C itself).

New local promises: `nA` (A's, made on flush 1), `nB` (B's, made on flush
2), `nC` (C's, made on flush 3). "`nA` := `nB`" is the message that fulfils
A's new resolver with `nB`, and likewise for the others.

## Events

| # | Vat | Event (session) | State after | Rule |
|---|---|---|---|---|
| 1 | A | sends `x` on A→B | | ordinary delivery |
| 2 | B | receives `x`; `bob` runs: sends `y1` on B→C; P1 is fulfilled with P2 on C; sends flush 1 on B→A | B is Shortener of S1 | R:Shortener-1 (a promise on another peer). The flush is chosen: R:Shortener-1 lets the Shortener wait instead |
| 3 | C | receives `y1`; `c1` runs: sends `y2` on C→D; P2 is fulfilled with P3 on D; sends flush 2 on C→B | C is Shortener of S2 | R:Shortener-1 (the flush is chosen) |
| 4 | A | sends `z` on P1: on A→B | | promise pipelining |
| 5 | A | receives flush 1: makes `nA`; its reference to P1 now leads to `nA`; sends response 1 on A→B | A sends nothing more to P1 on A→B | R:Holder-1, R:Holder-2, R:Receiving |
| 6 | A | sends `w` on P1: it waits at `nA` | `nA` holds `w` | R:Holder-2 |
| 7 | D | receives `y2`; `d1` runs: sends `y3` on D→C; P3 is fulfilled with P4 on C; sends flush 3 on D→C | D is Shortener of S3; its Holder C also hosts P4 | R:Shortener-1 ("which could be the Holder"; the flush is chosen) |
| 8 | B | receives `z` (to P1); forwards it on B→C, addressed to P2 | | R:Shortener-2: B is waiting for response 1 and has answered no flush for P2 |
| 9 | B | receives flush 2: makes `nB`; its reference to P2 now leads to `nB`; sends response 2 on B→C at once | B is in the concurrent case; B sends nothing more to P2 on B→C | R:Holder-1 ("whatever `op:flush` messages of its own are outstanding"), R:Important-a |
| 10 | B | receives response 1: fulfils A's new resolver with the end of its chain. P1 leads to P2, which now leads to `nB`, unresolved: B passes `nB`. Sends "`nA` := `nB`" on B→A. No handoff, no flush | S1 is complete; A will send through B | R:Shortener-3, **R:Important-c**. No handoff: `nB` is B's own export, not a reference imported from another session |
| 11 | C | receives `y3`; `c2` runs and returns itself | P4 is fulfilled with `c2` | ordinary delivery; nobody listens on P4 |
| 12 | C | receives flush 3: makes `nC`; its reference to P3 now leads to `nC`; sends response 3 on C→D at once | C is in the concurrent case (flush 2 outstanding); C sends nothing more to P3 on C→D | R:Holder-1, R:Important-a |
| 13 | C | receives `z` (to P2). P2 leads to P3, which now leads to `nC`: `z` waits at `nC` | `nC` holds `z` | **R:Important-b**, R:Holder-2 ("or one it is forwarding for another peer") |
| 14 | C | receives response 2: fulfils B's new resolver with the end of its chain. P2 leads to `nC`, unresolved: C passes `nC`. Sends "`nB` := `nC`" on C→B | S2 is complete; B will send through C | R:Shortener-3, **R:Important-c**. No handoff: `nC` is C's own export |
| 15 | D | receives response 3: fulfils C's new resolver with the end of its chain, P4, which C hosts. Sends "`nC` := P4" on D→C | S3 is complete | R:Shortener-3 (Holder and host are the same peer: no handoff) |
| 16 | A | receives "`nA` := `nB`": `nA` resolves to `nB`, a promise on B. `w` is pipelined on it: sent on A→B, addressed to `nB` | `nA` is empty | R:Holder-3 ("may be a promise hosted by the Shortener itself") |
| 17 | B | receives "`nB` := `nC`": `nB` resolves to `nC`, a promise on C | no flush to A: A does not listen on `nB` | R:Holder-3; R:Shortener-1, R:Important-last |
| 18 | B | receives `w` (to `nB`); forwards it on B→C, addressed to `nC` | | promise pipelining through a resolved promise |
| 19 | C | receives "`nC` := P4": `nC` resolves to P4, which is `c2`. `z`, waiting at `nC`, is delivered to `c2` | **`c2` receives `z`**. `nC` now leads to P4 on C itself: no flush; B does not listen on `nC` | R:Holder-3; R:Shortener-1 last sentence |
| 20 | C | receives `w` (to `nC`): delivered to `c2` | **`c2` receives `w`**, after `z` | promise pipelining |

## Why the order holds

**In this run.** `z` is on B→C before response 2 (rows 8, 9). C sends
"`nB` := `nC`" only after it has received response 2 (row 14), so after it has
received `z`. `w` can leave B toward C only after B has received
"`nB` := `nC`" (rows 17, 18). So `z` is at C before `w` leaves B. At C both
are routed to `nC`, or to what `nC` has resolved to: `z` waits there first,
or has been delivered already.

**In other interleavings of the same scenario** that argument does not
apply as it stands: `z` may reach B after B has answered flush 2 and wait at
`nB`; response 1 may reach B before flush 2, so that B hands A the reference
to P2 by a handoff and `w` goes from A straight to C; `z` may reach C before
flush 3 and be forwarded to D. The reviewer worked through nine families of
interleavings by hand (`REPLACEMENT-REVIEW.md`, section 3.5, I1 to I9) and
found none that loses the order. Three rules decide every case: a Holder
sends nothing to a flushed promise after its response; a Shortener never
passes a reference beyond a point where messages it has received may still
be waiting; a reference on a third peer is handed off with a deposit that
travels behind everything already forwarded to that peer. This is a case
analysis by hand, not a model-checked result.

## What differs from the run under PR 277's text

| Row | PR 277's text (`REVIEW.md` section 5) | Replacement |
|---|---|---|
| 10 | B hands A the reference to P2 on C by a third-party handoff (deposit on B→C, withdrawal on A→C) | B passes its own new promise `nB`; no handoff |
| 13 | C forwards `z` to D, behind response 3 | `z` waits at C's new promise `nC` |
| 14 | C hands B the reference to P3 on D by a handoff | C passes its own new promise `nC` |
| 16–20 (`REVIEW.md` rows 16–22) | `w` goes from A straight to C and is delivered before `z` returns from D (by a race the text leaves open) | `w` goes A→B→C on the sessions `z` took and is delivered after `z` |

## Session order check

| Session | Sent (row) | Received (row) |
|---|---|---|
| A→B | `x` 1, `z` 4, response 1 5, `w` 16 | 2, 8, 10, 18 |
| B→A | flush 1 2, "`nA` := `nB`" 10 | 5, 16 |
| B→C | `y1` 2, `z` 8, response 2 9, `w` 18 | 3, 13, 14, 20 |
| C→B | flush 2 3, "`nB` := `nC`" 14 | 9, 17 |
| C→D | `y2` 3, response 3 12 | 7, 15 |
| D→C | `y3` 7, flush 3 7, "`nC` := P4" 15 | 11, 12, 19 |

## Not shown

A does not listen on `nB` in this run, so no further flush shortens A's path;
A reaches `c2` through B and C. Under **R:Important-last** a later flush
would shorten it if A listened. B does not listen on `nC` either. No
`op:gc-*` messages are shown.
