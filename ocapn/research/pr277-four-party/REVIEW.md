# PR 277 on four parties: independent review of `CONSTRUCTION.md`

Sole authority: `/home/user/ocapn-spec-graph/ocapn/.upstream/ocapn-pr277/draft-specifications/CapTP Specification.md`,
cited `PR:<line>`. `row k` = row k of the event table in `CONSTRUCTION.md` §3.

## 1. Verdict

1. **The scenario holds, but only under one reading**: that a vat in the concurrent case answers the incoming
   `op:flush` at once (PR:457-458 "then sends"). Under the other tenable reading (it answers only after its own
   Holder's flush response) the same run delivers `z` first. That timing is the one decisive ambiguity (A1, §4).
2. The document puts the decisive point in the wrong place. Its doubt D1 (PR:447-448, "other messages") is
   **not** decisive: at row 30 the flushing period of PR:447-448 is already over, and `w` lands on C's `np3` by the
   Holder rule PR:452-455, which leaves no tenable reading under which `w` goes to D. Two citations are wrong (rows 30, 34),
   though the events themselves are required. The §4 argument for the two-shortening shape is wrong, but its conclusion stands.
3. A shorter four-vat run exists: 22 events, no third handoff, and the chain does not return to A (the final object is on C). See §5.

## 2. Row by row

| row | classification | note |
|---|---|---|
| 1 | Permitted | Application choice; `resolve-me-desc` PR:673-678. |
| 2 | Required | PR:685. |
| 3 | Required | Required once `bob` returns its pipelined answer, which is an application choice. P1 is "fulfilled with a promise on another peer", so the flush to the listener A is required (PR:429-431). |
| 4 | Required | PR:685, PR:688-690. |
| 5 | Required | As row 3 (Holder B, listener's resolver `rB_P2`). |
| 6 | Permitted | |
| 7 | Permitted | |
| 8 | Permitted | |
| 9 | Permitted | `flush2` (C→B) and `z` (A→B) are on different sessions, so either may arrive first. Splitting "recv" (9) from "turn" (20) is a run-queue reading. PR:452 ("When a Holder receives …") also allows handling it at receipt. With atomic handling, move row 9 to just after row 13; nothing else changes. |
| 10 | Required | PR:452-458, PR:776-778. |
| 11 | Required | The send is an application choice. Routing it to `np1` is required by PR:453-455. |
| 12 | Required | As row 3. |
| 13 | Required | PR:433-434 (and PR:442-443 once B counts as aware of `flush2`). Either way `z` goes B→C on `P2`. |
| 14 | Permitted | |
| 15 | Permitted | |
| 16 | Permitted | |
| 17 | Required | PR:685, PR:690. "`P4` resolves to `a2`" also needs `a2` to return itself, an application choice the document leaves unstated. |
| 18 | Required under reading A1(i); ruled out under A1(ii) | C is in the concurrent case (PR:440-442: waiting on `flush2`, receives its own `op:flush`). PR:452-458 tells it, as Holder, to make `np3` and "then send" the resolver. The concurrent paragraph says nothing about *when* C answers. **This row decides the outcome.** |
| 19 | Permitted | |
| 20 | Required (same reading as 18) | Not decisive here (§3, check 6). |
| 21 | Required | PR:444-445, PR:437-438, PR:327-331. Note: B has no shorter reference at this moment (it gets `P3` only through H2, after row 25), so the "even if it has access to an even shorter promise" clause does nothing in this run. The document's "sentence at fault" (§4) wrongly blames PR:444-445 in part. |
| 22 | Required | PR:442-444. `z` comes from Holder B before C receives B's flush response. FIFO on B→C makes `z_P2` come before `confirm2`. |
| 23 | Permitted | |
| 24 | Required | PR:373-387 ("you MUST send the `desc:handoff-receive`"). |
| 25 | Required | PR:444-445. As at row 21, C holds nothing shorter yet (`P4` arrives at row 29). |
| 26 | Required | PR:391-402. |
| 27 | Required | PR:460-462, PR:386-387. |
| 28 | Required | PR:436-438. D is not in the concurrent case (no flush has reached D). |
| 29 | Required | PR:373-387. |
| 30 | Required; **cited sentence not supported** | Cited: PR:447-448 "While the first Shortener still forwards messages from the Holder to the second Shortener during flushing, the first Shortener MUST still prevent any other messages …". By row 30, C has received "the flush response from the Holder" (row 23, the end point PR:443-444 sets) and has passed the reference (row 25). The "while … during flushing" condition is false, so PR:447-448 does not apply. The governing text is PR:452-455: C, as Holder3, fulfilled the target resolver of `flush3` with `np3`, "a local promise, this prevents any further promise pipelining messages being sent through this promise to the Shortener". With PR:690 (`P2` resolves to C's promise for `y2`, now forwarded to `np3`), `w` lands on `np3`. Same event, different reason. |
| 31 | Required | PR:391-402. |
| 32 | Required | PR:460-462. |
| 33 | Required | PR:690-691. |
| 34 | Required; **cited sentence not supported** | Cited: PR:442-443 "the first Shortener MUST continue to forward any messages from the Holder to the second Shortener". D is not a first Shortener in a concurrent case, and its own flush finished at row 28. The forwarding is ordinary pipelining: PR:197-198 "messages sent to the promise will be delivered to that object", PR:690-691. It is also *permitted*, not forced, that D handles `confirm3` (row 28) before forwarding `z_P3`. If D forwarded first, `z_P4` would precede `deposit_g3` on D→A, A could not return `g3` before receiving `z`, and `z` would win. The run needs the natural in-order handling, which the text allows. |
| 35 | Required | PR:690-691. |

Non-row faults:
- Machine list: `fulfill_nrB2 … 25, 27` names a receipt that never happens (row 27 is A receiving `return_g1`), and `deposit_g2 … 36` refers to a row that does not exist. Both are cosmetic. The FIFO check (all sessions) passes with them read as "not received".
- §1 and D4 say the withdraw-waits-for-deposit rule "never fires as a barrier". That is inaccurate, see check 4.

## 3. The seven checks

**1. Sessions and FIFO.** Every message is on the session the document names. Per directed session:
A→B `x, z, confirm1`; B→A `flush1, fulfill_nrA1`; B→C `y1, z_P2, confirm2, deposit_g1`; C→B `flush2, fulfill_nrB2`;
C→D `y2, confirm3, z_P3, deposit_g2`; D→C `flush3, fulfill_nrC3`; D→A `y3, deposit_g3, z_P4`; A→C `withdraw1, w_P2, return_g3`;
C→A `return_g1, withdraw3, w_P4`. Arrivals respect send order on every session, and no "either order" claim involves two
messages on one session. The handoff rows use the right sessions: deposit on Gifter→Exporter, give on Gifter→Receiver, withdraw on Receiver→Exporter (PR:318-322).

**2. Roles** (PR:416-424). S1: Holder A, Shortener B, Terminator C. S2: Holder B, Shortener C, Terminator D. S3: Holder C, Shortener D,
Terminator A. Each fits the definitions and the note at PR:423-424 ("A Terminator may also play the role of Shortener … the
Shortener of the prior shortening also plays the role of Holder"). Each flush is sent exactly when its precondition holds (rows 3, 5, 12),
to the listener's resolver supplied as `resolve-me-desc`. (The text says "listener's resolver" and does not say whether a `resolve-me` resolver
counts. If only `op:listen` counts, add an `op:listen` after each send; nothing changes.) Concurrent cases: B (waiting on `flush1`,
receives `flush2`) and C (waiting on `flush2`, receives `flush3`), both as PR:440-442 describes. D is never concurrent. Faults: rows
30 and 34 cite a role rule for a vat not in that role/state (table above).

**3. The decisive assumption (D1).** What the text says: PR:442-444 carves out *messages from the Holder*, forwarded to the
second Shortener "until the first Shortener receives the flush response from the Holder". PR:447-448 bars "any other messages" from
reaching the second Shortener *during flushing*. PR:452-455 is the Holder rule, and it is what actually diverts everything else onto
the local `np3`. Readings:
- (a) the document's (`w` to `np3`): **forced**, but by PR:452-455 rather than PR:447-448, because at row 30 flushing is over.
  If `w` arrived during flushing instead (possible when B runs its `flush1` response before its `flush2` turn, so that `deposit_g1` precedes `confirm2`),
  PR:447-448 would also forbid sending it to D. The result is the same either way.
- (b) `w` forwarded on the old path to D: **ruled out**. During flushing it contradicts PR:447-448 ("MUST still prevent any other
  messages from being sent through to the second Shortener"). Afterwards it contradicts PR:453-455 ("this prevents any further promise
  pipelining messages being sent through this promise to the Shortener"). The only route to (b) is to deny that the
  `resolve-me` resolver C passed with `y2` is the resolver of C's own promise for `y2`. The text never says so explicitly, but
  PR:453-455's "this prevents" is true only if it is. Under (b), `w` would follow `z_P3` on C→D, and `z` would be delivered first.
- (c) held somewhere else at C: tenable as an implementation detail, but every holding place leaves C only on C's reference to
  `P4`, which is C→A, so the violation stands.

Conclusion: the outcome does **not** depend on D1. It depends on A1 (row 18). D2 ("from the Holder" = arriving on the Holder's
session) is the only implementable reading: CapTP carries no origin, so C cannot tell that `z` was A's.

**4. Handoffs, and the hop-by-hop paths.** H1 (B→C deposit, B→A give, A→C withdraw, C→A return), H2 (C→D, C→B; B's withdrawal is never
shown, which is fine because it is off both paths), and H3 (D→A, D→C, C→A, A→C) are all on the right sessions. Paths: `z` goes A →(A→B)→ B
→(B→C)→ C →(C→D)→ D →(D→A)→ A. `w` goes A (`np1`) →(A→C)→ C (`np3`) →(C→A)→ A. They share two vats:
- **A (origin):** `z` is put on A→B before the `flush1` turn, and `w` is sent after it. Rule: PR:453-455.
- **C:** `z` *must* arrive first. `z_P2` precedes `deposit_g1` on B→C (B forwards `z` before handling `confirm1`, which follows `z` on
  A→B). C returns `g1` only after the deposit (PR:401-402, "return the gift when it is received"), and A sends `w` only after the return
  (PR:460-462). So the withdraw-before-deposit rule **does** order `z` ahead of `w` at C. Contrary to the document, it is a barrier.
  It is harmless only because C then routes the two apart: `z` to D (PR:442-444, from the Holder, before the flush response) and `w` to `np3` (PR:452-455).
  Nothing orders C→D traffic against `np3`.
- **A (final):** `z` arrives on D→A and `w` on C→A. No session rule orders them. H3's barrier *would* force `z` first if `z_P4` preceded
  `deposit_g3` on D→A, but `z_P3` reaches D behind `confirm3`, so D's handover (and `deposit_g3`) can precede `z_P4`. This is exactly where
  row 18's timing matters.
- B and D are on `z`'s path only.

**5. Reachability.** Yes. `x`, `y1`, `y2`, `y3` build the chain by ordinary pipelining (PR:688-690). Each flush is required at the
moment it is sent. `z` before and `w` after A's `flush1` turn are free application sends. The order of resolutions (P1, P2, P3) is
forced by causality, and each flush is sent after the next link exists. Two unstated application assumptions: `a2` returns itself,
and each of `bob`, `c1`, `d1` returns its own pipelined answer.

**6. The two-shortening shape.** The document's reason is **wrong**. "`z` arrives at B on the very first hop and B forwards it …
before B has even received or handled `flush2`" is not forced: `flush2` (C→B) and `z` (A→B) are on different sessions. B may handle
`flush2` first and put `confirm2` on B→C *ahead of* `z_P2`. The conclusion still holds, for a different reason. With only S1 and S2,
`z` and `w` both reach C addressed to `P2`, and `z` reaches it first by the H1 barrier (check 4). C has received no flush (nothing
shortens `P3`), so it has no local diversion: every message on `P2` goes to C's one reference to `P3` on C→D, and FIFO on C→D plus
delivery at D keeps `z` first. That holds whether C has its `flush2` response yet or not (a plain Shortener forwards messages from
non-Holders by ordinary pipelining; the text has no rule for them, and holding them only delays `w`). It holds whichever of `confirm2`/`z_P2`
comes first on B→C, and whether B is concurrent or not (B has only `P2` to pass either way). **No out-of-order run of the two-shortening
shape was found.** The necessary ingredient is a vat that is *both* Shortener2 with a flush outstanding *and* Holder3, where `w` arrives
from a non-Holder and is diverted locally while the Holder's `z` is forwarded behind an early confirm.

**7. Minimality.** Shorter four-vat run: put `P4` on **C** (S3 has Holder = Terminator = C, allowed by PR:421-422 and PR:430 "which could
be the Holder"). There is no H3, and the chain ends at C. 22 events instead of 35; table in §5. The violation still needs A1(i), a concurrent
first Shortener (C), and a third shortening upstream (S1) so that `w` reaches `P2` from a vat that is not C's Holder. Without S1, a sender
on `P2` is C's Holder, or a sender holding `P2` directly sends `z` straight to C, where `z` is diverted with `w`. Concurrency at B is *not* needed:
B passes `P2` whether or not it is concurrent. So three shortenings and four vats is the shape, and only the return to A was superfluous.

## 4. Ambiguities that decide the conclusion

**A1 (decisive). When does a first Shortener in the concurrent case answer the second Shortener's `op:flush`?**
PR:440-444: "It is possible that while waiting for a response to the `op:flush` message the Shortener sent to the Holder, the Shortener
becomes aware of a yet-shorter promise on a second Shortener by receiving its own `op:flush` message. In that case the first Shortener MUST
continue to forward any messages from the Holder to the second Shortener until the first Shortener receives the flush response from the Holder."
PR:457-458 (Holder): "The Holder then sends the new resolver to the resolver specified in the Shortener's `op:flush` message."
Scenario (four vats; A holds `P1`@B; `P1`→`P2`@C→`P3`@D→`P4`; C is waiting on its flush to B when D's flush reaches it): A sends `z` on `P1` before
answering B's flush and `w` after. `z` reaches C from B and is forwarded to D. `w` reaches C from A, after a handoff, and waits on C's new local promise.
- (i) At once, as PR:457-458 says: C's confirmation to D precedes the forwarded `z` on session C→D. D completes its shortening
  before it sees `z`, C's local promise resolves to `P4`, and `w` reaches `P4` without passing D. **`w` is delivered before `z`** (document's
  rows 1-35, or §5 below). This violates "messages sent by one vat on one reference arrive in order".
- (ii) Only after the first Shortener has received its own Holder's flush response, so that the Holder's forwarded messages precede the confirmation
  on the session to the second Shortener: `z_P3` precedes `confirm3` on C→D. D forwards `z` before its handover, so `z` precedes `deposit_g3`
  (or, in §5, `fulfill_nrC3`) on D's session to `P4`'s host, and `z` is delivered first. **No violation in either run.** (Not shown for all runs.)
- Question for the authors: which is intended? If (ii), the text should say so, since PR:457-458 as written reads as (i).

**Not decisive, but worth asking** (each is assumed by every run above; settling them otherwise would change other cases):
- **Q2. Is a `resolve-me-desc` resolver the "listener's resolver" (PR:431), and is it the resolver of the sender's own promise for that answer?**
  PR:453-455's "this prevents any further promise pipelining messages being sent through this promise" holds only if fulfilling the flush's target
  resolver redirects the Holder's own promise. If it did not, messages from third vats at a concurrent first Shortener would go to the second
  Shortener (check 3 (b)), and this run would not violate.
- **Q3. "pass the reference to the second Shortener" (PR:444-445):** pass, *to the Holder*, the reference to the second Shortener's promise?
  Or pass something *to* the second Shortener? Here neither first Shortener has a shorter reference when it answers, so the outcome is the same.
- **Q4. PR:447-448's "other messages":** messages from vats other than the Holder addressed to the shortened promise, or only the first Shortener's
  own? And when does "during flushing" end? Not decisive here (check 3).
- **Q5. Order within a vat:** must a vat act on messages from one session in arrival order (e.g. D handles `confirm3` before forwarding `z_P3`)?
  The text has no rule. The violation needs only that the natural order is allowed.

## 5. Re-derived shorter run (final object on C)

Objects: `bob`@B, `c1`@C, `d1`@D, `c2`@C (final). `x`: A→`bob`, answer `P1`@B, resolve-me `rA_P1`. `y1`: B→`c1`, `P2`@C, `rB_P2`.
`y2`: C→`d1`, `P3`@D, `rC_P3`. `y3`: D→`c2`, `P4`@C, no resolve-me. `c2` returns itself. Shortenings: S1 (H A, S B, T C), S2 (H B, S C, T D),
S3 (H C, S D, T C: no handoff). Under reading A1(i).

| # | vat | event (session) | state change | PR sentence |
|---|---|---|---|---|
| 1 | A | send `x` A→B | A listens via `rA_P1` | PR:636-641, PR:673-678 |
| 2 | B | recv `x`; deliver to `bob`; send `y1` B→C; send `flush1` B→A | `P1`→`P2`@C; B Shortener1 | PR:685, PR:429-431 |
| 3 | C | recv `y1`; deliver to `c1`; send `y2` C→D; send `flush2` C→B | `P2`→`P3`@D; C Shortener2 | PR:685, PR:429-431 |
| 4 | A | send `z` A→B on `P1` | | PR:195-198, PR:645-647 |
| 5 | A | recv `flush1`; make `np1`; `rA_P1`:=`np1`; send `confirm1` A→B | | PR:452-458 |
| 6 | A | send `w` on `P1` → `np1` (local) | `w` held on A | PR:453-455 |
| 7 | D | recv `y2`; deliver to `d1`; send `y3` D→C; send `flush3` D→C | `P3`→`P4`@C; D Shortener3, Holder = Terminator = C | PR:429-431 ("which could be the Holder"), PR:421-422 |
| 8 | B | recv `z`; forward `z_P2` B→C | | PR:433-434 |
| 9 | B | recv `flush2`; make `np2`; send `confirm2` B→C | B concurrent | PR:440-442, PR:452-458 |
| 10 | B | recv `confirm1`; fulfil `nrA1` with `P2`@C by handoff: send `deposit_g1` B→C, `fulfill_nrA1`(give) B→A | | PR:436-438, PR:444-445, PR:330-331 |
| 11 | C | recv `y3`; deliver to `c2` | `P4` = `c2` | PR:685, PR:690 |
| 12 | C | recv `flush3`; make `np3`; `rC_P3`:=`np3`; send `confirm3` **C→D at once** | C concurrent (waiting on `flush2`) | PR:440-442, PR:452-458 (**A1(i)**) |
| 13 | C | recv `z_P2` (from Holder B, before B's response); forward `z_P3` **C→D, behind `confirm3`** | | PR:442-444 |
| 14 | C | recv `confirm2`; pass `P3`@D to B by handoff: send `deposit_g2` C→D, `fulfill_nrB2`(give) C→B | C's flushing ends | PR:444-445 |
| 15 | D | recv `confirm3`; fulfil `nrC3` with `P4` (C's own; no handoff): send `fulfill_nrC3` D→C | | PR:436-438, PR:421-422 |
| 16 | A | recv `fulfill_nrA1`; send `withdraw1` A→C | | PR:373-387 |
| 17 | C | recv `deposit_g1`; recv `withdraw1`; send `return_g1` C→A | | PR:391-402 |
| 18 | C | recv `fulfill_nrC3`: `np3`→`P4` (= `c2`) | | PR:460-462 |
| 19 | A | recv `return_g1`: `np1`→`P2`@C; send `w_P2` A→C | | PR:460-462, PR:386-387 |
| 20 | C | recv `w_P2`: `P2`→(promise for `y2`)→`np3`→`P4`; **deliver `w` to `c2`** | `w` delivered | PR:452-455, PR:690-691 |
| 21 | D | recv `z_P3`; forward `z_P4` D→C | | PR:197-198, PR:690-691 |
| 22 | C | recv `z_P4`; **deliver `z` to `c2`** | `z` after `w` | PR:690-691 |

The race in rows 20/21-22 is free: `w_P2` is on A→C and `z_P4` on D→C. If `w` arrived after `z_P4`, `z` would win. The run shows that the
text permits the violation, not that it forces it. FIFO on all sessions was checked mechanically.

```
step, from, to, label, send_step, recv_step
1,  A, B, x,            1,  2
2,  B, C, y1,           2,  3
2,  B, A, flush1,       2,  5
3,  C, D, y2,           3,  7
3,  C, B, flush2,       3,  9
4,  A, B, z,            4,  8
5,  A, B, confirm1,     5,  10
7,  D, C, y3,           7,  11
7,  D, C, flush3,       7,  12
8,  B, C, z_P2,         8,  13
9,  B, C, confirm2,     9,  14
10, B, C, deposit_g1,   10, 17
10, B, A, fulfill_nrA1, 10, 16
12, C, D, confirm3,     12, 15
13, C, D, z_P3,         13, 21
14, C, D, deposit_g2,   14, -
14, C, B, fulfill_nrB2, 14, -
15, D, C, fulfill_nrC3, 15, 18
16, A, C, withdraw1,    16, 17
17, C, A, return_g1,    17, 19
19, A, C, w_P2,         19, 20
21, D, C, z_P4,         21, 22
6,  A, local:A, route_w_np1,  6,  6
20, C, local:C, DELIVER_w_c2, 20, 20
22, C, local:C, DELIVER_z_c2, 22, 22
```

For the document's own 35-row run, the only corrections are the citations at rows 30 and 34 and the two bad `recv_step` entries
(`fulfill_nrB2` and `deposit_g2`: not received).
