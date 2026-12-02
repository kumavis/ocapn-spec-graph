# op:flush (CapTP PR 277) and end-to-end reference FIFO: model-checking report

**Status: INTERRUPTED (paused by the owner), not complete.** Every result below is for fixed
workloads within the bounds TLC explored (TLC 2.19, 2 workers); none is a proof for arbitrary
programs. **Established** = a completed TLC run (state space exhausted, or a counterexample
found). **Provisional** = a partial or missing run, or a conclusion that goes beyond the
combinations actually run.

## 0. Bottom line

1. **As written, PR 277 does not give end-to-end reference FIFO (ORD-E2E-1)** in my model. This
   is ESTABLISHED by completed runs for these workloads. There are two separate defects:
   - **D1 (scope; PR:429-430).** An op:flush is required only when a promise is "fulfilled
     with a *promise* on another peer". A promise fulfilled with an *object* on another peer
     (the Holder's own object, or a third vat's object) is shortened with no barrier, so the
     base model's reorderings remain. Under the literal reading (Scope=promise), ORD-E2E-1 is
     violated in bounce, bounce3, handoff, chain, bouncep, handoffp, pp1, pp2, pp2w and pp3
     with Policy=both and Policy=forward (established). With Policy=hold it is violated in all
     of these except pp2 and pp2w, which pass (established). In pp1 and the longer chains the
     object case is reached after deferral (trace 5.1).
   - **D2 (concurrent shortening; PR:440-448).** With D1 read away (Scope=wide: flush also for
     an object on another peer), ORD-E2E-1 is still violated in **pp3** (three promise links
     bouncing between two vats). The shortest trace has 31 states (30 steps), found after
     4,438,955 distinct states in 268 s (trace 5.2). The first Shortener answers the second
     Shortener's flush at once, as any Holder does (PR:452-458), and *then* forwards the
     Holder's message to the second Shortener (PR:442-444). That message travels behind the
     flush response, so the second Shortener's barrier does not cover it. ESTABLISHED for
     Scope=wide, BypassRule=route, PassRule=end, DeferRemote=TRUE, Policy=both. pp2 (two
     links) reaches the concurrent case but passes (158,109 states, established). The same
     run under the other readings and policies was queued but NOT run (section 8).
2. **Candidate fix (section 6): Scope=wide plus BypassRule=delay.** A first Shortener that
   receives a flush while its own flush is outstanding holds back its response to the second
   Shortener until it has received its own Holder's response. With this fix, ORD-E2E-1 holds
   in all 13 workloads under Policy=both, forward and hold (established). It also holds in
   pp3 under PassRule=recorded and under DeferRemote=FALSE (established). The fix's other
   guarantees, including deadlock freedom and "every sent message delivered, every flush
   completed" in terminating workloads, are established only for Policy=both on 12
   workloads (all except pp3) and Policy=forward on local and bounce. They are PROVISIONAL
   everywhere else: the Policy=both pp3 run was stopped at 2,528,865 states with no error,
   and the rest were not run.
3. Literal-scope-plus-delay (fixing D2 only) still fails on bounce and pp1, by D1. This is
   provisional by run: those cfgs were queued, not run. It is also immediate from the
   model, since no flush is ever sent in bounce under the literal scope.

## 1. Setup reproduced (step 1)

`work/base/` is an unchanged copy of `base/Ordering.tla` and `base/check/*`. Main cfgs, all
passing, distinct states: local 609, bounce 143, bounce3 364, handoff 2,068, chain 22,204,
localchain 537, twolisten 13,866, bouncep 17,904, handoffp 176,355 (40 s). These equal the
node's Bounds table exactly. `bounce.witness` with `-continue` reports E2EFifoBounce and the
other expected witnesses violated. Established.

## 2. Readings of the pull request's text (written before modelling)

`PR:n` = line of `texts/CapTP-Specification-PR277-head.md`. `diff` against the pinned draft
shows only three hunks: PR:134-136, PR:410-463 (Promise Shortening) and PR:756-778 (op:flush).

| # | Sentence | Primary reading (modelled) | Alternatives (switch) |
|---|---|---|---|
| T1 | PR:412-414 "When a promise is fulfilled with a promise on another peer, a layer of indirection is removed ... Extra steps must be taken ... to ensure consistent message ordering." | The flush algorithm covers fulfilment with a *promise* on another peer. | — |
| T2 | PR:416-424 roles Holder / Shortener / Terminator; the Holder may be the Terminator; a Terminator may itself shorten, the prior Shortener then acting as Holder. | Roles are per shortening; one vat may hold several at once. | — |
| T3 | PR:429-431 "When a Shortener becomes aware that a promise it is sharing to a Holder has been fulfilled with a promise on another peer (which could be the Holder), the Shortener sends the Holder an op:flush ... targeting the listener's resolver for the Shortener's promise." | **Scope=promise**: op:flush replaces the pinned draft's notification (ORD-RES-3 handoff / ORD-RES-4 own reference) exactly when the listener would be told of an unresolved promise on another peer. An object on another peer is notified as in the pinned draft. A Holder that never listened gets no flush (there is no listener's resolver). | **Scope=wide**: also flush when the fulfilment is an object on another peer. |
| T4 | PR:418 Shortener = "peer hosting a promise that **wishes** to pass a shorter promise" | **DeferRemote=TRUE**: shortening is optional; the Shortener may still defer the listener (ORD-RES-2). | **DeferRemote=FALSE**: must flush. |
| T5 | PR:433-434 "While waiting for a response ... MUST continue to forward any promise pipelining messages received from the Holder to the promise being shortened." | Ordinary routing (ORD-REF-3) continues until the response. | — |
| T6 | PR:436-438 "The response ... will contain a reference to a new resolver. The Shortener proceeds to fulfill the new resolver with the shorter promise. If the Holder and Terminator are not the same peer, this will involve a Third Party Handoff." | In the turn that runs the response: fulfil the new resolver with the Holder's own reference (Holder = Terminator) or by handoff. **PassRule=end**: "the shorter promise" is the shortest reference the Shortener has then, because PR:445 singles out the concurrent case as *not* doing so. | **PassRule=recorded**: always the reference announced at flush time. |
| T7 | PR:440-442 "while waiting for a response to the op:flush message the Shortener sent to the Holder, the Shortener becomes aware of a yet-shorter promise on a second Shortener by receiving its own op:flush message." | The concurrent case. S1 has a flush outstanding to H for a promise whose chain ends at S1's reference t to a promise on S2. S2, shortening that promise, sends S1 an op:flush targeting S1's resolver for t ("its own" = addressed to S1). | (rejected) S1's own flush echoed back: inconsistent with "yet-shorter". |
| T8 | PR:442-444 "the first Shortener MUST continue to forward any messages from the Holder to the second Shortener until the first Shortener receives the flush response from the Holder." | H's messages arriving at S1 go straight to S2's promise (t as it was), not into S1's new local promise. **The text does not say when S1 answers S2's flush.** **BypassRule=route**: at once, as the Holder rules say (PR:452-458, "then sends"). | **delay**: S1 holds back its response to S2 until H's response has arrived. **none**: sentence ignored, S1 acts as a plain Holder (H's messages queue on S1's new promise). |
| T9 | PR:444-445 "Upon receiving the flush response from the Holder, the first Shortener MUST pass the reference to the second Shortener, even if it has access to an even shorter promise." | S1 fulfils H's new resolver with t as it was at flush time (S2's promise), not the shorter reference S2 gives S1. | (rejected) hand H's resolver over to S2: the text has no mechanism for it. |
| T10 | PR:447-448 "While the first Shortener still forwards messages from the Holder to the second Shortener during flushing, the first Shortener MUST still prevent any other messages from being sent through to the second Shortener." | S1's own (and others') messages on t queue on S1's new local promise. | — |
| T11 | PR:452-455 (= PR:776-778) "When a Holder receives an op:flush message, it creates a new promise-resolver pair and fulfills the target resolver ... with the new promise. As the new promise is a local promise, this prevents any further promise pipelining messages being sent through this promise to the Shortener." | The Holder's reference becomes forwarded to a new local pending promise np; later sends queue on np. Fulfilling a resolver is a delivery, so it runs as a run-queue turn (ORD-VAT-1). | At receipt (atomic). Not modelled; it only removes interleavings, so passes carry over and violations would need re-checking. |
| T12 | PR:457-458 "The Holder then sends the new resolver to the resolver specified in the Shortener's op:flush message." | Same turn, after T11, on the same FIFO session. This is the barrier. | — |
| T13 | PR:460-462 "when the Shortener fulfills the new resolver ..., any messages sent to the Holder's promise since receiving the op:flush message are promise pipelined on the shorter promise reference." | Ordinary resolution of np (ORD-PROM-1, or ORD-PROM-5's hold). | — |
| T14 | PR:690-691 (pinned CapTP:636-637) "Messages sent to this promise MUST be delivered to the object when the promise resolves" | **Forwarding policy** ORD-PROM-5: `forward` (route the queue at once), `hold` (hold until the chain settles, whenever possible), `both` (either, at every resolution). | — |

**Concurrent case (T7-T10).** The text fixes three things. S1 keeps forwarding H's messages to
S2 until H's response (T8). S1's own messages don't reach S2 (T10). S1 passes S2's reference
(T9). It leaves open whether S1's response to S2's flush, sent at once under the Holder rules,
may precede H's messages that S1 forwards to S2 afterwards. That is exactly D2.

## 3. How the flush rules are modelled

The files are `work/flush/Ordering.tla` (the model) and `work/flush/OrderingProps.tla`
(properties). Both are copies of the base with additions. The base vocabulary and `E2EFifo`
(ORD-E2E-1) are unchanged. Additions:

- **Constants** `FlushOn, Policy, Scope, PassRule, BypassRule, DeferRemote`; see the header
  comment of the model. Primary = `TRUE, "both", "promise", "end", "route", TRUE`.
- **Variable** `flushes`: Shortener-side records keyed by the confirm id `<<"cf", v, r>>`. Each
  record holds `holder`, `tgt` (End at flush time), `snap` (cells[tgt] at flush time), `by`
  (the concurrent case has arisen), `done`, and `dl` (held-back responses under `delay`). It is
  added to `vars` and `View`, and stays the empty function when flush is off.
- **Wire ops** `flush [to = Holder's resolver, cf]` and `confirm [to = cf, nr]`. **Run-queue
  items** `flush`, `confirm`.
- `OrdNotify` (T3/T4): for a remote listener whose End is a remote promise, it sends flush
  (plus Defer if DeferRemote) instead of Hand. Under `Scope=wide`, a remote object also gets a
  flush.
- `OrdDeliverFlush` (T11/T12, T8/T10): creates `np = <<"q", v, <<"f", r>>>>` pending and
  `nr = <<"res", v, np>>`. It resolves the Holder's cell to np (ORD-PROM-3), then sends the
  confirm. If v has an outstanding own flush whose `tgt` is that cell, the record is marked
  `by` (the concurrent case); under `delay` the confirm is stored in `dl` instead of sent.
- `OrdRecvDeliver` (T8): a deliver from Holder u whose target chain passes through the `tgt`
  of an active `by` record goes to `snap.peer` addressed `snap.to` (the bypass).
- `OrdDeliverConfirm` (T6/T9): fulfils `nr` with `snap` if `by` or `PassRule=recorded`, else
  with End(tgt): object → import-object; local promise → import-promise; Holder's own →
  export/answer; third vat → deposit plus give. It marks the record done and sends any held
  responses.
- `OrdResolvePending`: `Policy` selects Fwd ∪ Hold, Fwd, or Hold-if-possible.
- **New workloads** (two vats, z and w on A's question for x, sent at any time after x, so
  before, during and after the resolutions): `pp1` (x's answer → promise on A → object a1 on
  A), `pp2` (→ promise on B → object b1 on B), `pp3` (three links, final object a2 on A), `pp4`
  (four links, final b2 on B), `pp2w` (pp2 with a third message w2). Every chain ends at an
  object.
- **New properties**: `FlushDone` (in Done, every flush answered and processed, nothing held
  back). Witnesses: `NoFlushSent`, `NoFlushCompletes`, `NoQueuedOnNewProm`,
  `NoConcurrentFlush`, `NoForwardDuringFlush` (action), `NoDivertDuringFlush` (action), and
  `E2EFifoOrNoConcurrent`. `TypeOK`/`FieldTypes` were extended for the new ops and items.

**Flush off = base (established).** The base main property set plus FlushDone, run with
`FlushOn=FALSE`, gives distinct states: local 609, bounce 143, bounce3 364, handoff 2,068,
chain 22,204, localchain 537, twolisten 13,866, bouncep 17,904, handoffp 176,355. All nine are
identical to the base, and all pass.

## 4. Results

### 4a. Summary grid: ORD-E2E-1 by workload, policy and reading

Each cell gives the verdict, then distinct states, with run status: run, partial, or not run.
"V(n)" = violated, shortest trace n states. "H" = holds (space exhausted).

Literal reading (Scope=promise, route, end, DeferRemote=TRUE), with Policy=both / forward / hold:

| workload | both | forward | hold |
|---|---|---|---|
| local | H 609 run | H 609 run | H 609 run |
| bounce | V(9) 120 run | V(9) 117 run | V(9) 113 run |
| bounce3 | V(9) 184 run | V(9) 184 run | V(9) 205 run |
| handoff | V(14) 1,698 run | V(14) 1,691 run | V(14) 1,710 run |
| chain | V(18) 16,649 run | V(18) 12,381 run | V(19) 1,892 run |
| localchain | H 537 run | H 423 run | H 149 run |
| twolisten | H 13,866 run | H 6,547 run | H 2,614 run |
| bouncep | V(14) 11,282 run | V(14) 6,432 run | V(16) 710 run |
| handoffp | V(19) 71,229 run | V(19) 40,940 run | V(21) 1,980 run |
| pp1 | V(13) 1,454 run | V(13) 1,283 run | V(14) 324 run |
| pp2 | V(17) 45,448 run | V(17) 35,225 run | H 890 run |
| pp2w | V(17) 109,697 run | V(17) 85,535 run | H 1,953 run |
| pp3 | V(21) 863,092 run | V(21) 617,696 run | V(24) 1,427 run |
| pp4 | not run | not run | not run |

Wide reading (Scope=wide, route, end, DeferRemote=TRUE), Policy=both only. Forward and hold
were not run (queued).

| local H 609 | bounce H 194 | bounce3 H 458 | handoff H 1,810 | chain H 34,414 | localchain H 537 | twolisten H 13,866 | bouncep H 30,989 | handoffp H 326,642 | pp1 H 2,250 | pp2 H 158,109 | pp2w H 641,920 | **pp3 V(31) 4,438,955 (268 s)** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|

Other readings on pp3 (all Scope=wide, Policy=both):

| reading | E2E | status |
|---|---|---|
| BypassRule=delay | H 5,263,964 (400 s) | run |
| BypassRule=none | no violation within 600 s (7,023,000+ states) | partial |
| PassRule=recorded, route | — | not run (queued) |
| DeferRemote=FALSE, route | — | not run (queued) |
| route, Policy forward / hold | — | not run (queued) |
| literal scope, forward, no defer, route vs delay vs none (isolates D2 from D1) | — | not run (queued) |

Concurrent-case check under the literal scope (`E2EFifoOrNoConcurrent`, pp3). For both and
forward: violated, 27 states (2,410,280 and 1,764,002 states). That trace's reordering,
however, comes from D1 (trace 5.3), so it does not separate D2 from D1. For hold: holds, 1,504
states.

Fix (Scope=wide plus BypassRule=delay), ORD-E2E-1, all run (established):

| workload | both | forward | hold |
|---|---|---|---|
| local | H 609 | H 609 | H 609 |
| bounce | H 194 | H 194 | H 194 |
| bounce3 | H 458 | H 458 | H 458 |
| handoff | H 1,810 | H 1,537 | H 789 |
| chain | H 34,414 | H 27,438 | H 965 |
| localchain | H 537 | H 423 | H 149 |
| twolisten | H 13,866 | H 6,547 | H 2,614 |
| bouncep | H 30,989 | H 18,053 | H 886 |
| handoffp | H 326,642 (32 s) | H 172,851 | H 1,053 |
| pp1 | H 2,250 | H 1,887 | H 398 |
| pp2 | H 144,068 | H 102,366 | H 1,244 |
| pp2w | H 580,856 (44 s) | H 451,432 | H 2,767 |
| pp3 | H 5,263,964 (428 s) | H 2,817,915 (229 s) | H 1,957 |
| pp3, PassRule=recorded | H 5,098,709 (401 s) | — | — |
| pp3, DeferRemote=FALSE | H 4,257,019 (342 s) | — | — |
| pp4 | not run | not run | not run |

Fix: all other guarantees with deadlock checking (`main` cfg: TypeOK, FieldTypes, P2PFifo,
SameTarget, NoDup, DoneDelivered, DoneNotified, GiftWaits, PresenceKind, TermOnlyWhenDone,
ResolveTargetUnresolved, OwnListenerHeld, ListenOnlyOnPromises, FlushDone, CellsKept, FwdStable,
CHECK_DEADLOCK TRUE).
- Policy=both: **holds** (run) for local, bounce, bounce3, handoff, chain, localchain,
  twolisten, bouncep, handoffp, pp1, pp2 and pp2w, with the same state counts as the E2E runs
  above. pp3 is **partial**: no error in 2,528,865 states, then stopped.
- Policy=forward: local and bounce hold (run); the rest not run.
- Policy=hold: not run.

Every individual run, with times, is in `table_batch.md` (from `results.txt`) and
`table_manual.md` (from `results_manual.txt`; the earlier interactive runs: `on_*` = primary
reading with Policy=both, `wide_*` = Scope=wide with Policy=both).

## 5. Walked traces

Trace files are in `work/traces/`, produced by `trace.py`. Cells: q_x = A's question for x;
ans_x = B's answer for x; qyK_V = vat V's question for yK; npV = V's new promise (PR:452);
"by" = the concurrent case is recorded.

### 5.1 D1, pp1, literal reading (`traces/prim_both_pp1_e2e.txt`, 13 states)
2. A sends x (rm = r_x) on bob. Pinned draft ORD-SEND-3.
4. B's turn for x: bob sends y1 to a1 on A and resolves ans_x to qy1_B, a promise on A.
   B *defers* A's listener onto qy1_B. Permitted by PR:418 ("wishes to"), which keeps the
   pinned draft's defer (ORD-RES-2).
6. A delivers y1 to a1. a1 returns itself, so A fulfils B's resolver with import-object a1.
7. A sends z on q_x. It goes to B (q_x is still remote).
9. qy1_B resolves to the presence of a1 (an object on the Holder). B notifies A's deferred
   listener with export a1. No op:flush, because PR:429-430 requires one only for a
   *promise*; this is the pinned-draft ORD-RES-4 fulfil.
11. A shortens q_x to a1. 12-13. A sends w, which goes local and is delivered to a1 before z,
    which is still on its way B→A. ORD-E2E-1 is violated.
Survives: Policy forward and hold (run). Does not survive Scope=wide (pp1 holds, run).

### 5.2 D2, pp3, Scope=wide (`traces/wide_pp3_e2e.txt`, 31 states, 4,438,955 states, 268 s)
2-4. A sends x. B's turn sends y1 (to A) and resolves ans_x to qy1_B, a promise on A. B
     sends flush1 to A, targeting r_x (PR:429-431). The Holder is A, which is also the
     Terminator (PR:421).
5-6. A's turn for y1 sends y2 (to B) and resolves ans_y1 to qy2_A, a promise on B. A sends
     flush2 to B (PR:429-431; A is Shortener, B is Holder).
7. A sends z on q_x, which is still remote → B.
11. A runs flush1 as Holder: q_x → np1_A, then confirm1 to B (PR:452-458).
12. A sends w on q_x → queued on np1_A (PR:453-455).
13. B's turn for y2 sends y3 (to A) and resolves ans_y2 to qy3_B, a promise on A. B sends
    flush3 to A (A listens on qy2_A).
14. B receives z on ans_x and forwards it to qy1_B → A (answer y1). B is waiting, and must
    keep forwarding (PR:433-434).
19. A runs flush3 as Holder. A is waiting on flush2, whose target is qy2_A, the very cell
    flush3 is about. **This is the concurrent case (PR:440-442)**, so A records "by". A then
    sets qy2_A → np3_A (PR:447-448: A's own messages are held) and **sends confirm3 to B at
    once** (PR:457-458 "then sends").
21. B runs flush2 as Holder, also concurrently (it waits on flush1, whose target is qy1_B):
    qy1_B → np2_B, then confirm2 to A.
22. B runs confirm1. Because of "by", it passes the reference to the second Shortener, A's
    answer y1, "even if it has access to an even shorter promise" (PR:444-445).
23. A receives z, addressed to its answer y1. Its chain passes through qy2_A, and A's flush2
    is outstanding with holder B, so A forwards z "to the second Shortener" B, at the old
    reference (B's answer y2) (PR:442-444). **On session A→B, this z is behind confirm3
    (step 19).**
26. A runs confirm2 ("by") and passes B's answer y2 (PR:444-445).
27. np1_A resolves to A's answer y1 → … → np3_A: w stays queued (PR:460-462).
28. B runs confirm3. It is not concurrent for B, so B passes the shorter promise it holds,
    qy3_B = A's answer y3 (PR:436-437). B's barrier for qy2_A is satisfied, but z (sent by
    A after confirm3) has not yet reached B.
29-31. np3_A resolves to A's answer y3, which is already resolved to a2. w is delivered
    locally to a2. z is still in flight (A→B, then B's ans_y2 → qy3_B → A), so ORD-E2E-1 is
    violated.
Survives: PassRule=recorded (step 28 then passes the same reference). That is argued, not
run. Under BypassRule=delay the run holds. Other policies and readings: not run.

### 5.3 Literal scope, pp3, `E2EFifoOrNoConcurrent` (`traces/prim_both_pp3_conc.txt`, 27 states)
The concurrent case arises (step 17, "by"), but the reordering comes from D1. At step 23,
qy3_B is fulfilled with A's object a2, and B tells A's deferred listener export a2 without
a flush. So this trace is evidence for D1, not D2.

## 6. Fix (candidate)

The rule, as two changes to the text:
- **PR:429-430**: "...has been fulfilled with a promise **or an object** on another peer (which
  could be the Holder)..." In other words, any shortening of a reference across peers goes
  through op:flush.
- **PR:440-445**, add: "**The first Shortener MUST NOT send its response to the second
  Shortener's op:flush until it has received the flush response from the Holder and has
  forwarded to the second Shortener every message from the Holder that arrived before that
  response.**" Then everything S1 forwards to S2 precedes S1's response to S2 on the same
  session, and S2's barrier covers it.

Checked: see the fix tables in 4a. The defect-specific differential is established: on pp3
with Scope=wide and Policy=both, route is violated and delay holds. Deadlock and liveness are
partially established (4a). Whether `delay` can deadlock in general (a cycle of held-back
responses) is not shown. In the workloads, such a cycle would need a promise chain that loops
back on itself, which no workload has. BypassRule=none (dropping the bypass) is an alternative
fix candidate. It is inconclusive: the pp3 run timed out at 7M states with no violation.

## 7. Witnesses (non-vacuity), all established

Each property denies an event, and TLC found it violated, so the event occurs. Under the fix
(Scope=wide, delay) and under the literal reading, in pp2 and pp3:
- `NoFlushSent` (a flush happens): 4 states (fix: 32/64 states; literal: likewise).
- `NoFlushCompletes` (a flush response is processed): 12 states.
- `NoQueuedOnNewProm` (a message is queued on a Holder's new promise during a flush): 9-10
  states.
- `NoForwardDuringFlush` (the Shortener forwards a Holder message while waiting, PR:433): 6
  states.
- `NoConcurrentFlush` (the concurrent case of PR:440-442 is reached): 10 states; trace in
  `traces/wit_fix_pp2_NoConcurrentFlush.txt`.
- `NoDivertDuringFlush` (a Holder message is diverted to the second Shortener, PR:442-444):
  12 states.

Exact counts are in `table_batch.md` (`wit_*` rows). Two further facts: under the literal
reading with Policy=hold, `E2EFifoOrNoConcurrent` holds on pp3 (1,504 states), and whether
the concurrent case is reached under hold is a queued witness that was not run.

## 8. Not tested / remains to run

- Queued but not run (`./run_all.sh` sections):
  - `fixmain`: Policy=both pp3 is partial; Policy=forward is not run beyond local and bounce;
    Policy=hold is not run.
  - `wide`: Policy=forward and hold, all workloads.
  - `concurrent`: on pp3, PassRule=recorded and DeferRemote=FALSE under route; BypassRule=none
    under forward and hold.
  - `iso`: literal scope plus delay on bounce and pp1; literal scope with forward and no
    defer, route vs delay vs none, on pp2 and pp3 (isolates D2 under the literal scope); the
    hold-policy concurrent witness.
  - `pp4`: all of it. This likely needs more than 10 minutes, or a reduction.
- Not modelled at all: op:flush handled at receipt rather than as a turn (T11), break and
  abort, more than two vats in a bounce chain, several Holders of one promise beyond
  twolisten, flush to a Holder that never listened (none is sent by construction).

## 9. Re-running (from `work/`)

- `./run_all.sh base off primary scope wide concurrent fix fixmain witness iso pp4` runs
  every section. Each run appends a line to `results.txt` and writes
  `logs/flush__<name>.log`.
- One run: `./gen.py <name> <workload> <main|e2e|wit:P1,P2> [Switch=value ...]`, then
  `./tlc.sh flush <name>.cfg OrderingProps`, which wraps
  `java -XX:+UseParallelGC -cp ../tools/tla2tools-v1.7.4.jar tlc2.TLC -workers 2 -metadir meta/<name> -config <name>.cfg OrderingProps`
  (run from `work/flush`, 600 s cap).
- The pp3 D2 counterexample:
  `./gen.py wide_pp3_e2e pp3 e2e Scope=wide && ./tlc.sh flush wide_pp3_e2e.cfg OrderingProps && python3 trace.py logs/flush__wide_pp3_e2e.log`
- Tables: `python3 tables.py results.txt`.
- Generated cfgs are kept in `work/flush/*.cfg`. TLC metadata (2.1 GB) and the full logs were
  deleted to save space; the walked traces are in `traces/`.

## 10. Every run

### Interactive runs (results_manual.txt; times not recorded there, see section 4)

| run (cfg in work/flush/) | result | distinct states | time |
|---|---|---|---|
| `off_bounce` | holds | 143 | ?s |
| `off_bounce3` | holds | 364 | ?s |
| `off_bouncep` | holds | 17904 | ?s |
| `off_chain` | holds | 22204 | ?s |
| `off_handoff` | holds | 2068 | ?s |
| `off_handoffp` | holds | 176355 | ?s |
| `off_local` | holds | 609 | ?s |
| `off_localchain` | holds | 537 | ?s |
| `off_twolisten` | holds | 13866 | ?s |
| `on_bounce3_e2e` | violated: E2EFifo, 9-state trace (8 steps) | 192 | ?s |
| `on_bounce_e2e` | violated: E2EFifo, 9-state trace (8 steps) | 122 | ?s |
| `on_bouncep_e2e` | violated: E2EFifo, 14-state trace (13 steps) | 11029 | ?s |
| `on_chain_e2e` | violated: E2EFifo, 18-state trace (17 steps) | 16223 | ?s |
| `on_handoff_e2e` | violated: E2EFifo, 14-state trace (13 steps) | 1665 | ?s |
| `on_local_e2e` | holds | 609 | ?s |
| `on_localchain_e2e` | holds | 537 | ?s |
| `on_pp1_e2e` | violated: E2EFifo, 13-state trace (12 steps) | 1509 | ?s |
| `on_pp2_e2e` | violated: E2EFifo, 17-state trace (16 steps) | 41127 | ?s |
| `on_twolisten_e2e` | holds | 13866 | ?s |
| `wide_bounce3_e2e` | holds | 458 | ?s |
| `wide_bounce_e2e` | holds | 194 | ?s |
| `wide_bouncep_e2e` | holds | 30989 | ?s |
| `wide_chain_e2e` | holds | 34414 | ?s |
| `wide_delay_pp3_e2e` | holds | 5263964 | ?s |
| `wide_handoff_e2e` | holds | 1810 | ?s |
| `wide_handoffp_e2e` | holds | 326642 | ?s |
| `wide_local_e2e` | holds | 609 | ?s |
| `wide_localchain_e2e` | holds | 537 | ?s |
| `wide_none_pp3_e2e` | violated: , 0-state trace (-1 steps) | Progress(37) at 2026-12-02 04:09:37: 20,255,612 states generated (1,892,744 s/min), 7,023,000 distinct states found (600,302 ds/min), 418,538 states left on queue. | ?s |
| `wide_pp1_e2e` | holds | 2250 | ?s |
| `wide_pp2_e2e` | holds | 158109 | ?s |
| `wide_pp2w_e2e` | holds | 641920 | ?s |
| `wide_pp3_e2e` | violated: E2EFifo, 31-state trace (30 steps) | 4438955 | ?s |
| `wide_twolisten_e2e` | holds | 13866 | ?s |


### Batch runs (results.txt)

| run (cfg in work/flush/) | result | distinct states | time |
|---|---|---|---|
| `wit_fix_pp2_NoFlushSent` | violated: NoFlushSent, 4-state trace (3 steps) | 32 | 0s |
| `wit_fix_pp3_NoFlushSent` | violated: NoFlushSent, 4-state trace (3 steps) | 64 | 1s |
| `wit_fix_pp2_NoFlushCompletes` | violated: NoFlushCompletes, 12-state trace (11 steps) | 8958 | 2s |
| `wit_fix_pp3_NoFlushCompletes` | violated: NoFlushCompletes, 12-state trace (11 steps) | 25982 | 3s |
| `wit_fix_pp2_NoQueuedOnNewProm` | violated: NoQueuedOnNewProm, 9-state trace (8 steps) | 2723 | 1s |
| `wit_fix_pp3_NoQueuedOnNewProm` | violated: NoQueuedOnNewProm, 9-state trace (8 steps) | 3014 | 1s |
| `wit_fix_pp2_NoConcurrentFlush` | violated: NoConcurrentFlush, 10-state trace (9 steps) | 6042 | 2s |
| `wit_fix_pp3_NoConcurrentFlush` | violated: NoConcurrentFlush, 10-state trace (9 steps) | 10881 | 2s |
| `wit_fix_pp2_NoForwardDuringFlush` | violated: NoForwardDuringFlush, 6-state trace (5 steps) | 128 | 1s |
| `wit_fix_pp3_NoForwardDuringFlush` | violated: NoForwardDuringFlush, 6-state trace (5 steps) | 93 | 1s |
| `wit_fix_pp2_NoDivertDuringFlush` | violated: NoDivertDuringFlush, 12-state trace (11 steps) | 10223 | 2s |
| `wit_fix_pp3_NoDivertDuringFlush` | violated: NoDivertDuringFlush, 12-state trace (11 steps) | 27138 | 3s |
| `wit_prim_pp2_NoFlushSent` | violated: NoFlushSent, 4-state trace (3 steps) | 23 | 1s |
| `wit_prim_pp3_NoFlushSent` | violated: NoFlushSent, 4-state trace (3 steps) | 43 | 1s |
| `wit_prim_pp2_NoFlushCompletes` | violated: NoFlushCompletes, 12-state trace (11 steps) | 8928 | 2s |
| `wit_prim_pp3_NoFlushCompletes` | violated: NoFlushCompletes, 12-state trace (11 steps) | 25455 | 2s |
| `wit_prim_pp2_NoQueuedOnNewProm` | violated: NoQueuedOnNewProm, 10-state trace (9 steps) | 3144 | 2s |
| `wit_prim_pp3_NoQueuedOnNewProm` | violated: NoQueuedOnNewProm, 9-state trace (8 steps) | 2137 | 1s |
| `wit_prim_pp2_NoConcurrentFlush` | violated: NoConcurrentFlush, 10-state trace (9 steps) | 5158 | 1s |
| `wit_prim_pp3_NoConcurrentFlush` | violated: NoConcurrentFlush, 10-state trace (9 steps) | 11821 | 2s |
| `wit_prim_pp2_NoForwardDuringFlush` | violated: NoForwardDuringFlush, 6-state trace (5 steps) | 102 | 2s |
| `wit_prim_pp3_NoForwardDuringFlush` | violated: NoForwardDuringFlush, 6-state trace (5 steps) | 368 | 1s |
| `wit_prim_pp2_NoDivertDuringFlush` | violated: NoDivertDuringFlush, 12-state trace (11 steps) | 12115 | 4s |
| `wit_prim_pp3_NoDivertDuringFlush` | violated: NoDivertDuringFlush, 12-state trace (11 steps) | 48595 | 6s |
| `prim_both_local_e2e` | holds | 609 | 2s |
| `prim_both_bounce_e2e` | violated: E2EFifo, 9-state trace (8 steps) | 120 | 2s |
| `prim_both_bounce3_e2e` | violated: E2EFifo, 9-state trace (8 steps) | 184 | 2s |
| `prim_both_handoff_e2e` | violated: E2EFifo, 14-state trace (13 steps) | 1698 | 3s |
| `prim_both_chain_e2e` | violated: E2EFifo, 18-state trace (17 steps) | 16649 | 4s |
| `prim_both_localchain_e2e` | holds | 537 | 2s |
| `prim_both_twolisten_e2e` | holds | 13866 | 4s |
| `prim_both_bouncep_e2e` | violated: E2EFifo, 14-state trace (13 steps) | 11282 | 3s |
| `prim_both_handoffp_e2e` | violated: E2EFifo, 19-state trace (18 steps) | 71229 | 10s |
| `prim_both_pp1_e2e` | violated: E2EFifo, 13-state trace (12 steps) | 1454 | 2s |
| `prim_both_pp2_e2e` | violated: E2EFifo, 17-state trace (16 steps) | 45448 | 6s |
| `prim_both_pp2w_e2e` | violated: E2EFifo, 17-state trace (16 steps) | 109697 | 10s |
| `prim_both_pp3_e2e` | violated: E2EFifo, 21-state trace (20 steps) | 863092 | 62s |
| `prim_forward_local_e2e` | holds | 609 | 2s |
| `prim_forward_bounce_e2e` | violated: E2EFifo, 9-state trace (8 steps) | 117 | 2s |
| `prim_forward_bounce3_e2e` | violated: E2EFifo, 9-state trace (8 steps) | 184 | 2s |
| `prim_forward_handoff_e2e` | violated: E2EFifo, 14-state trace (13 steps) | 1691 | 3s |
| `prim_forward_chain_e2e` | violated: E2EFifo, 18-state trace (17 steps) | 12381 | 4s |
| `prim_forward_localchain_e2e` | holds | 423 | 3s |
| `prim_forward_twolisten_e2e` | holds | 6547 | 4s |
| `prim_forward_bouncep_e2e` | violated: E2EFifo, 14-state trace (13 steps) | 6432 | 3s |
| `prim_forward_handoffp_e2e` | violated: E2EFifo, 19-state trace (18 steps) | 40940 | 7s |
| `prim_forward_pp1_e2e` | violated: E2EFifo, 13-state trace (12 steps) | 1283 | 1s |
| `prim_forward_pp2_e2e` | violated: E2EFifo, 17-state trace (16 steps) | 35225 | 5s |
| `prim_forward_pp2w_e2e` | violated: E2EFifo, 17-state trace (16 steps) | 85535 | 7s |
| `prim_forward_pp3_e2e` | violated: E2EFifo, 21-state trace (20 steps) | 617696 | 40s |
| `prim_hold_local_e2e` | holds | 609 | 1s |
| `prim_hold_bounce_e2e` | violated: E2EFifo, 9-state trace (8 steps) | 113 | 2s |
| `prim_hold_bounce3_e2e` | violated: E2EFifo, 9-state trace (8 steps) | 205 | 2s |
| `prim_hold_handoff_e2e` | violated: E2EFifo, 14-state trace (13 steps) | 1710 | 2s |
| `prim_hold_chain_e2e` | violated: E2EFifo, 19-state trace (18 steps) | 1892 | 3s |
| `prim_hold_localchain_e2e` | holds | 149 | 1s |
| `prim_hold_twolisten_e2e` | holds | 2614 | 3s |
| `prim_hold_bouncep_e2e` | violated: E2EFifo, 16-state trace (15 steps) | 710 | 2s |
| `prim_hold_handoffp_e2e` | violated: E2EFifo, 21-state trace (20 steps) | 1980 | 2s |
| `prim_hold_pp1_e2e` | violated: E2EFifo, 14-state trace (13 steps) | 324 | 2s |
| `prim_hold_pp2_e2e` | holds | 890 | 2s |
| `prim_hold_pp2w_e2e` | holds | 1953 | 3s |
| `prim_hold_pp3_e2e` | violated: E2EFifo, 24-state trace (23 steps) | 1427 | 2s |
| `prim_both_pp3_conc` | violated: E2EFifoOrNoConcurrent, 27-state trace (26 steps) | 2410280 | 193s |
| `prim_forward_pp3_conc` | violated: E2EFifoOrNoConcurrent, 27-state trace (26 steps) | 1764002 | 137s |
| `prim_hold_pp3_conc` | holds | 1504 | 2s |
| `fix_both_local_e2e` | holds | 609 | 1s |
| `fix_both_bounce_e2e` | holds | 194 | 1s |
| `fix_both_bounce3_e2e` | holds | 458 | 1s |
| `fix_both_handoff_e2e` | holds | 1810 | 3s |
| `fix_both_chain_e2e` | holds | 34414 | 3s |
| `fix_both_localchain_e2e` | holds | 537 | 2s |
| `fix_both_twolisten_e2e` | holds | 13866 | 3s |
| `fix_both_bouncep_e2e` | holds | 30989 | 3s |
| `fix_both_handoffp_e2e` | holds | 326642 | 32s |
| `fix_both_pp1_e2e` | holds | 2250 | 3s |
| `fix_both_pp2_e2e` | holds | 144068 | 17s |
| `fix_both_pp2w_e2e` | holds | 580856 | 44s |
| `fix_both_pp3_e2e` | holds | 5263964 | 428s |
| `fix_forward_local_e2e` | holds | 609 | 2s |
| `fix_forward_bounce_e2e` | holds | 194 | 2s |
| `fix_forward_bounce3_e2e` | holds | 458 | 2s |
| `fix_forward_handoff_e2e` | holds | 1537 | 3s |
| `fix_forward_chain_e2e` | holds | 27438 | 7s |
| `fix_forward_localchain_e2e` | holds | 423 | 2s |
| `fix_forward_twolisten_e2e` | holds | 6547 | 3s |
| `fix_forward_bouncep_e2e` | holds | 18053 | 3s |
| `fix_forward_handoffp_e2e` | holds | 172851 | 14s |
| `fix_forward_pp1_e2e` | holds | 1887 | 2s |
| `fix_forward_pp2_e2e` | holds | 102366 | 7s |
| `fix_forward_pp2w_e2e` | holds | 451432 | 37s |
| `fix_forward_pp3_e2e` | holds | 2817915 | 229s |
| `fix_hold_local_e2e` | holds | 609 | 2s |
| `fix_hold_bounce_e2e` | holds | 194 | 2s |
| `fix_hold_bounce3_e2e` | holds | 458 | 2s |
| `fix_hold_handoff_e2e` | holds | 789 | 1s |
| `fix_hold_chain_e2e` | holds | 965 | 1s |
| `fix_hold_localchain_e2e` | holds | 149 | 2s |
| `fix_hold_twolisten_e2e` | holds | 2614 | 2s |
| `fix_hold_bouncep_e2e` | holds | 886 | 2s |
| `fix_hold_handoffp_e2e` | holds | 1053 | 2s |
| `fix_hold_pp1_e2e` | holds | 398 | 2s |
| `fix_hold_pp2_e2e` | holds | 1244 | 2s |
| `fix_hold_pp2w_e2e` | holds | 2767 | 3s |
| `fix_hold_pp3_e2e` | holds | 1957 | 2s |
| `fix_rec_pp3_e2e` | holds | 5098709 | 401s |
| `fix_nodef_pp3_e2e` | holds | 4257019 | 342s |
| `fixm_both_local` | holds | 609 | 2s |
| `fixm_both_bounce` | holds | 194 | 1s |
| `fixm_both_bounce3` | holds | 458 | 2s |
| `fixm_both_handoff` | holds | 1810 | 4s |
| `fixm_both_chain` | holds | 34414 | 10s |
| `fixm_both_localchain` | holds | 537 | 3s |
| `fixm_both_twolisten` | holds | 13866 | 3s |
| `fixm_both_bouncep` | holds | 30989 | 4s |
| `fixm_both_handoffp` | holds | 326642 | 51s |
| `fixm_both_pp1` | holds | 2250 | 2s |
| `fixm_both_pp2` | holds | 144068 | 21s |
| `fixm_both_pp2w` | holds | 580856 | 60s |
| `fixm_both_pp3` | violated: , 0-state trace (-1 steps) | Progress(28) at 2026-12-02 04:57:26: 7,048,366 states generated (569,559 s/min), 2,528,865 distinct states found (195,072 ds/min), 291,136 states left on queue. | 374s |
| `fixm_forward_local` | holds | 609 | 1s |
| `fixm_forward_bounce` | holds | 194 | 1s |
