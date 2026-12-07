# op:flush (CapTP PR 277) and end-to-end reference FIFO: model-checking report

Every result here is for fixed workloads within the bounds TLC explored (TLC 2.19, 2 workers,
at most 25 minutes per run). None is a proof for arbitrary programs. **Established** = a
completed TLC run: the state space was exhausted, or a counterexample or witness was found.
**Partial** = the run hit its cap or was stopped. **Not run** = not attempted. Run names in
`code` are cfgs in `work/flush/` with their lines in `results.txt` / `results2.txt` /
`results_manual.txt`.

Three rules are compared. All use the model of section 3. Unless stated otherwise they use
Scope=wide, i.e. a flush also when a promise is fulfilled with an *object* on another peer
(section 4.1 shows the literal scope fails regardless).
- **PR**: the pull request as written. In the concurrent case the first Shortener answers the
  second Shortener's flush at once and forwards its Holder's messages to the second Shortener's
  old reference (BypassRule=route).
- **FIX**: my earlier candidate. As PR, but the first Shortener holds back its answer to the
  second Shortener until its own Holder's flush response has arrived (BypassRule=delay).
- **C2**: the second, independently proposed candidate. The first Shortener answers at once,
  never forwards to the second Shortener, and queues every message on the diverted reference
  at its own new promise. On its own Holder's response it passes the current end of the chain
  (BypassRule=none, PassRule=end).

## 0. Bottom line

**Added (third session, section 11):** the concurrent-shortening failure is not a two-vat artefact. Under the PR's rule it occurs on five distinct vats (`abcde`, shortest trace 32 states, Restrict, completed). The owner's four-vat `abcd` holds (Restrict, completed), because no shortening follows the second Shortener.

1. **The PR as written does not keep end-to-end reference FIFO (ORD-E2E-1).** Established.
   - D1, scope (PR:429-430): violated in 10 of 13 workloads under the literal scope.
   - D2, the concurrent case (PR:440-448): with the scope widened, violated in pp3 (31 states)
     under every reading combination (PassRule end/recorded × DeferRemote T/F) with
     Policy=forward or both. Also violated in pp4 under the pp4 narrowing (Restrict).
2. **D2 needs a vat that forwards queued messages at once.** Established for these workloads.
   - When every vat holds (Policy=hold), flushes still happen, but the concurrent case is
     never reached in pp2 or pp3, and E2E holds in pp3 and pp4 under all three rules and all
     readings.
   - Policy=forward alone suffices to violate (pp3: `r_forward_*`, 31 states).
3. **FIX is refuted.** It holds in all 13 small workloads under all policies (E2E and liveness,
   established). But in pp4 with Restrict it violates E2E (32 states), under Policy=forward
   and both and also with PassRule=recorded. Established.
   - The cause: the bypass that PR:442-444 requires and FIX keeps lets a later message from
     the Holder overtake an earlier one that was queued at a new promise from another flush.
   - It needs deferral: with DeferRemote=FALSE, pp4 holds (restricted, 15,424 states).
4. **FIX can deadlock on a promise cycle.** Established in the representable part of the
   cycle workload: both vats hold back their flush response waiting for the other's, for ever
   (12-state trace).
5. **C2 holds everywhere I could complete a run.** Established:
   - E2E plus deadlock, "every sent message delivered" and "every flush completed": 13
     workloads × 3 policies, including pp3 under Policy=both (9,764,154 states).
   - pp4 under Restrict with forward and both (2,763,912 states); pp4 under hold
     (unrestricted).
   - C2 reaches the concurrent case (witnesses in pp2, pp3 and the cycle).
6. **C2's liveness on a promise cycle is not established.** Its state space does not close:
   flushes keep being exchanged with fresh promise pairs (5 flushes for 2 promises within 35
   states), so no completed run exists. The base model cannot represent a closed promise
   cycle at all (section 6).
7. **FIX and C2 agree on every verdict in the 39 small combinations.** They differ in pp4
   (FIX violated, C2 holds) and on the cycle (FIX mutual wait, C2 unbounded exchange).
   Established.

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


### 3b. Additions after the pause

- **`End` is depth-bounded** (`OrdEndK`, depth 40). It is identical on every acyclic chain:
  the flush-off counts for bounce (143), chain (22,204) and twolisten (13,866) and fix/pp2
  (144,068) were re-run and are unchanged. On a loop of a vat's own forwarded promises it
  returns a `fwd` cell, which every rule treats as "does not arise", so the step is disabled.
  Only `cyc` builds such a loop.
- **New workload `cyc`**: B's answer for x resolves to B's question y (hosted by A), and A's
  answer for y resolves to A's question x (hosted by B). A pipelines z on x's answer and B
  pipelines v on y's answer. No message can ever reach an object.
- **New switch `Restrict`** (pp4 only): every answer request and withdraw carries a resolve-me
  resolver (no `rm = None` branch), and no vat listens by choice (ORD-LSN-1 off; ORD-LSN-3
  listens still happen). It keeps all four links and the concurrent case (witnesses
  `rs_route_forward_pp3_ws`, `rs_route_forward_pp4_ws`). It keeps the pp3 violation:
  `rs_route_forward_pp3_e2e` is violated at 33 states, with 50,715 distinct states against
  2,806,239 unrestricted.
- **C2 is exactly BypassRule=none with PassRule=end.**
  - A flush for the cell a vat is shortening to is answered at once (Holder rules).
  - Nothing is forwarded to the second Shortener. Every message routed through that cell,
    from the Holder or anyone, lands in the vat's new pending promise (ORD-REF-3).
  - The response passes `End` of the target: the vat's own new promise as `import-promise`
    if it is still pending, or something shorter.
- **New properties.**
  - `NoConcurrentFlushS`: a witness of the concurrent case valid under every rule. A vat's
    own flush is outstanding while its target already forwards to a new promise that the
    vat made as Holder. The old `NoConcurrentFlush` reads a flag that is set only under
    route and delay.
  - `NoFwdCycle`: no loop of a vat's own forwarded promises. Used as a state CONSTRAINT on
    `cyc` (kinds `cycc` and `cyw:` in `gen.py`).
  - Diagnostics `FlushesAtMost4/8`, `CellsAtMost20`, `ChansAtMost4`, `QueuesAtMost4`.
- **New cfg kinds in `gen.py`:**
  - `all`: the main set plus `E2EFifo` and deadlock checking.
  - `cycc`: on `cyc` the main set minus `DoneDelivered`/`DoneNotified` (impossible there), plus
    `NoFwdCycle` as a constraint and deadlock checking.
  - `cyw:P`: a witness under the same constraint.

"Liveness" below means, in the terminating sense of the base node (its state graph is acyclic
apart from `Terminating`):
- `CHECK_DEADLOCK TRUE`: every reachable state has a successor.
- `DoneDelivered`: every message is delivered in every quiescent state.
- `DoneNotified`: every listener is notified.
- `FlushDone`: every flush is answered and its response processed, with nothing held back.

## 4. Results

Cell notation: "H n" = holds, n distinct states. "V(k) n" = violated, shortest trace k
states, n distinct states. Every cell is marked **run** (completed), **partial** or **not run**.

### 4.1 The PR as written, literal scope (Scope=promise, route, PassRule=end, DeferRemote=TRUE), ORD-E2E-1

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

These violations come from D1. A promise fulfilled with an object on another peer is shortened
with no flush (PR:429-430 asks for one only for a promise).
- The object case can be reached through deferral (trace 5.1) or through a late `op:listen`
  (trace 5.4).
- Neither forward-only nor disabling deferral removes it: `iso_{route,delay,none}_{pp2,pp3}_e2e`
  (literal scope, Policy=forward, DeferRemote=FALSE) are all violated, at 19 states for pp2
  (43,857 / 40,386 / 37,442 states) and 23 states for pp3 (742,321 / 574,765 / 670,914).
  Run.
- So under the literal scope FIX and C2 also fail; their concurrent-case change cannot repair
  D1. `litdelay_bounce_e2e` and `litdelay_pp1_e2e` (literal + delay) are violated at 9 and 13
  states. Run.

### 4.2 D2: the PR with Scope=wide, pp3, every reading × policy, ORD-E2E-1 (all run)

| PassRule / DeferRemote | Policy=both | Policy=forward | Policy=hold |
|---|---|---|---|
| end / TRUE (primary) | V(31) 4,438,955 run | V(31) 2,806,239 run | H 1,957 run |
| end / FALSE | V(31) 3,422,634 run | V(31) 2,139,358 run | H 1,957 run |
| recorded / TRUE | V(31) 4,369,580 run | V(31) 2,843,871 run | H 1,957 run |
| recorded / FALSE | V(31) 3,371,594 run | V(31) 2,011,915 run | H 1,957 run |

**Does D2 need a vat that forwards at once?** In these workloads, yes. Established by:
- `r_hold_pp3_wflush`: under hold a flush *is* sent (violated, 13 states).
- `ws_route_hold_pp2` (1,244) and `ws_route_hold_pp3` (1,957): the concurrent case is never
  reached under hold (`NoConcurrentFlushS` holds, run).
- The hold cells above, and `p4_route_hold` (pp4, unrestricted, all properties, H 3,469 run).

The reason: under hold, a promise that resolves to an unresolved promise keeps its queue and is
never forwarded, so no vat is ever waiting on its own flush when a flush for its target
arrives. Policy=forward alone is enough to violate: trace 5.3.

pp4 (four links):
- Policy=hold: H 3,469, unrestricted, run.
- Policy=forward unrestricted: **partial**. Stopped at depth 24 with 11,324,675 states and
  3.6M on the queue; the pp3 counterexample sits at depth 31, so this could not finish in 25
  minutes.
- Under Restrict:
  - Policy=forward: V(37) 365,406, run.
  - Policy=both: V(37) 1,426,076, run.
  - Policy=forward, DeferRemote=FALSE: V(45) 36,593, run.

The concurrent-case witness `NoConcurrentFlushS` is violated (the case is reached) under the PR
in pp2 and pp3, Policy=forward and both (10 states).

### 4.3 FIX (Scope=wide + delay): safety and liveness

ORD-E2E-1 (`fix_*_e2e`) and the full liveness set with deadlock (`fixm_*`). All run, and both
hold with identical state counts:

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
| handoffp | H 326,642 | H 172,851 | H 1,053 |
| pp1 | H 2,250 | H 1,887 | H 398 |
| pp2 | H 144,068 | H 102,366 | H 1,244 |
| pp2w | H 580,856 | H 451,432 | H 2,767 |
| pp3 | H 5,263,964 (e2e 428 s; main 619 s) | H 2,817,915 (main 339 s) | H 1,957 |

- pp3 Policy=both also holds with PassRule=recorded (5,098,709) and DeferRemote=FALSE
  (4,257,019), E2E only. Run.
- **pp4:**
  - Policy=hold: H 3,469 (unrestricted, all properties) and H 672 (Restrict). Run.
  - Restrict, **Policy=forward: V(32) 208,839. Run.**
  - Restrict, **Policy=both: V(32) 708,783. Run.**
  - Restrict, forward, PassRule=recorded: V(32) 208,347. Run.
  - Restrict, forward, DeferRemote=FALSE: H 15,424 (all properties). Run.
  - Unrestricted, forward, DeferRemote=FALSE: partial (6,993,335 states, no error).
- **cyc**:
  - both: `FlushDone` violated (mutual wait), 12 states (2,815). Run.
  - forward: the same, 12 states (1,605). Run.
  - hold: H 143. No flush is ever sent, and z and v simply wait.

### 4.4 C2 (Scope=wide + none + end): safety and liveness

`c2_*_all` (E2E plus the full liveness set with deadlock, one run each), all run, all hold:

| workload | both | forward | hold |
|---|---|---|---|
| local … pp1 (11 workloads) | same counts as FIX | same counts as FIX | same counts as FIX |
| pp2 | H 176,564 | H 128,422 | H 1,244 |
| pp2w | H 700,297 | H 550,466 | H 2,767 |
| pp3 | H 9,764,154 (1,355 s) | H 5,475,148 (720 s) | H 1,957 |

- **pp4**, all properties:
  - Policy=hold: H 3,469 unrestricted; H 672 Restrict.
  - Restrict, Policy=forward: H 412,259.
  - Restrict, Policy=both: H 2,763,912 (395 s).
  - Restrict, forward, DeferRemote=FALSE: H 39,126.
  - All run.
- **cyc**:
  - both: **no completed run is possible.** The space does not close:
    - `cyc_none_both_FlushesAtMost4` is violated at 35 states (a 5th flush for two promises).
    - `cyc_none_both_CellsAtMost20` is violated at 24 states.
    - `cyc_none_both_c` and `cyc_none_both_f8` were stopped at 2.1M and 2.7M states with depth
      still growing (partial).
  - forward: "deadlock" at 14 states (3,050), which is the loop-closing step being disabled,
    not a protocol deadlock (section 6).
  - hold: H 143.
- Witness `NoConcurrentFlushS` (the concurrent case is reached under C2): pp2 and pp3 under
  forward and both (10 states), and cyc (8 states). Not reached under hold: 1,244 / 1,957,
  run.

### 4.5 Witnesses (non-vacuity)

All established, as properties that deny the event and that TLC found violated:
- From the first session, under FIX and the literal reading in pp2 and pp3:
  - a flush is sent (4 states);
  - a flush completes (12);
  - a message is queued on a Holder's new promise (9-10);
  - the Shortener forwards while waiting (6);
  - the concurrent case is reached (10);
  - a Holder message is diverted to the second Shortener (12; route and delay only).
- New in this session:
  - `NoConcurrentFlushS` for all three rules (`ws_*`, `cyc_*_wconcS`, `rs_*_ws`).
  - Flushes under hold (`r_hold_pp3_wflush`, 13 states).

### 4.6 Still partial or not run

- pp4 unrestricted under Policy=forward and both, for all rules: partial or not run (too large;
  replaced by Restrict).
- pp4 unrestricted, forward, DeferRemote=FALSE: FIX is **partial** (no error in 6,993,335 states
  at depth 25, stopped at 14 min with 2.1M on the queue). C2 was **not run**.
- C2 on cyc under Policy=both: no completed run is possible (an unbounded space in this
  model).

## 5. Walked traces

Trace files are in `work/traces/`, produced by `trace.py`. Sections 5.1-5.2 are from the first session; 5.3-5.8 are new.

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
Survives (all completed runs, pp3, Scope=wide): PassRule=recorded, DeferRemote=FALSE and both
together, each under Policy=both and Policy=forward (a 31-state counterexample in each of the 8
cells). It does not arise under Policy=hold: the concurrent case is never reached there
(section 4.2).


### 5.3 D2 with forward-only vats, pp3 (`traces/r_forward_pp3_e2e.txt`, 31 states; PR, Scope=wide, Policy=forward)
Here A sends x *without* a resolve-me resolver.
- **Steps 4-6:** B resolves `ans_x` to `qy1_B`. A resolves `ans_y1` to `qy2_A` and flushes B
  (flushA1, Holder B, target `qy2_A`; PR:429-431).
- **Step 7:** A sends z on `q_x`.
- **Step 10:** B resolves `ans_y2` to `qy3_B` and flushes A (flushB2, target `qy3_B`).
- **Step 11:** B forwards z to A's answer y1 (PR:433-434).
- **Step 15:** A runs flushB2 as Holder. It is waiting on flushA1, whose target is `qy2_A`, the
  very cell flushB2 is about: the concurrent case (PR:440-442). A sends its confirm to B at
  once (PR:457-458).
- **Steps 17-18:** A listens late on `q_x` (ORD-LSN-1) and sends w on `q_x`.
- **Step 19:** z arrives from B at A's answer y1. A forwards it to B's answer y2 (PR:442-444),
  i.e. **behind the confirm of step 15** on session A→B.
- **Steps 20-27:** B flushes A about `ans_x` and A answers. B is now concurrent too and
  forwards w to A's answer y1 (step 24). B passes the shorter reference for flushB2, A's
  answer y3 (step 25, PR:436-437): its barrier was A's confirm, which z did not precede.
- **Steps 28-31:** w queues at A's new promise and is released to `ans_y3 → a2`. It is
  delivered while z is still travelling B → A.

The mechanism is the same as 5.2: the first Shortener's immediate answer to the second
Shortener (PR:457-458) followed by the forwarding PR:442-444 requires.

### 5.4 D1 through a late listen (`traces/iso_delay_pp2_e2e.txt`, 19 states; literal scope, forward, no defer)
- **Steps 6-11:** A resolves `ans_y1` to `qy2_A`, which is fulfilled with b1 (an object on B).
- **Steps 12-13:** B listens late on `qy1_B`. A answers with **export b1, B's own object,
  without a flush**: PR:429-430 asks for one only for a promise. This is the pinned-draft
  ORD-RES-4 notification.
- **Steps 14-19:** B shortens `qy1_B` to b1, so w goes to b1 directly while z is still
  travelling B → A → B.

No flush occurs in this trace at all, so the result is the same under route, delay and none.

### 5.5 The cycle in the base model (`traces/cyc_off_fwdcycle.txt`, 8 states; flush off)
- **Step 4:** B's turn for x resolves `ans_x` to `qy_B`, its question y to A.
- **Step 6:** A's turn for y resolves A's answer y to `q_x`. A notifies B's listener with
  `[answer, x]`, B's own answer (ORD-RES-4).
- **Step 8:** B's resolver for `qy_B` runs: `qy_B → ans_x` (ORD-PROM-3), while `ans_x → qy_B`.
  This is a loop of B's own forwarded promises, on which `End(cells, c)` (Contract helper,
  ORD-REF-3) never terminates. TLC reports `StackOverflowError` (`cyc_off_main`).

### 5.6 FIX on the cycle: mutual waiting (`traces/cyc_delay_both_mutualwait.txt`, 12 states)
- **Step 4:** B resolves `ans_x` to `qy_B`, a promise on A, and flushes A (flushB, Holder A,
  target `qy_B`).
- **Step 7:** A resolves its answer y to `q_x`, a promise on B, and flushes B (flushA, Holder
  B, target `q_x`).
- **Step 9:** A runs flushB as Holder. Its target is A's resolver for `q_x`, which is A's own
  flushA target. This is the concurrent case, so under FIX **A holds back its confirm to B**
  until B answers flushA.
- **Step 11:** B runs flushA as Holder, symmetric: **B holds back its confirm to A** until A
  answers flushB.
- **Steps 10 and 12:** z and v are sent and queue at the new promises.
- **Final state:** every message has been sent, nothing is in flight and the run queues are
  empty, but neither flush will ever complete (`FlushDone` violated).

PR:442-444 and the delay rule together make each vat's answer wait for the other's: a deadlock
of the flush protocol. No message is lost that could have been delivered, since on a cycle
none can.

### 5.7 C2 on the cycle: flushes never stop (`traces/cyc_none_both_cellgrowth.txt`, 24 states; `traces/cyc_none_both_flush5.txt`, 35 states)
- **Steps 4-12:** as 5.6, but both vats answer at once (Holder rules).
- **Steps 13-14:** each passes the end of its chain, which is **its own new pending promise**
  (import-promise).
- **Steps 15-18:** each new promise now forwards to a presence of the other vat's new
  promise.
- **Step 19:** a vat listens, by choice (ORD-LSN-1).
- **Steps 20-23:** the notification is "a promise on another peer", so a new flush (PR:429-431)
  with a fresh promise pair, and so on.

Each round has the same shape with fresh cell names. TLC finds a 5th flush at 35 states and
never exhausts the space. This is an unbounded exchange, not a deadlock. It needs vats that
listen on the exchanged promises. With Restrict (no voluntary listens), cyc was not run.

### 5.8 FIX violated in pp4 (`traces/rs_delay_forward_pp4_e2e.txt`, 32 states; Restrict, Policy=forward)
Notation: `qV[y]` = vat V's question for y; `npV[y]` = V's new promise from the flush on it.
- **Step 4:** B resolves `ans_x` to `qB[y1]` and **defers** A's listener (PR:418 "wishes to";
  ORD-RES-2). So A never shortens `q_x`.
- **Steps 6, 10, 13:** the three later links resolve, and A flushes B, B flushes A, and A
  flushes B again (flushA1 target `qA[y2]`, flushB2 target `qB[y3]`, flushA3 target
  `qA[y4]`; PR:429-431).
- **Step 8:** A sends z on `q_x` to B.
- **Step 14:** A runs flushB2 as Holder. This is concurrent for A (flushA1 targets `qA[y2]`),
  so under FIX A holds its confirm back.
- **Step 15:** B runs flushA1 as Holder: `qB[y1] → npB[y1]` (PR:452-455). It is not concurrent
  for B, so B confirms at once.
- **Step 16:** z arrives at B on `ans_x` and routes `ans_x → qB[y1] → npB[y1]`, so **z is
  queued at B's new promise** (PR:453-455).
- **Step 22:** A gets B's response. It passes B's answer y2, as the concurrent case requires
  (PR:444-445), and only now sends the held-back confirm to B (FIX).
- **Step 23:** A sends w on `q_x` to B.
- **Step 26:** B runs flushA3 as Holder. This is concurrent for B, because flushB2's target
  `qB[y3]` is exactly flushA3's target. So `qB[y3] → npB[y3]` and B's own messages are held
  (PR:447-448).
- **Step 27:** `npB[y1]` resolves to B's answer y2. **z is re-routed along
  `ans_y2 → qB[y3] → npB[y3]` and queued there**, as one of the "other messages" PR:447-448
  holds.
- **Step 28:** w arrives at B from A, the Holder of flushB2, on a chain through `qB[y3]`.
  **B forwards it straight on to A's answer y3** (PR:442-444), ahead of z.
- **Steps 29-32:** w goes A → B (y4's answer) → b2 and is delivered while z is still queued
  in `npB[y3]`.

**Why:** PR:442-444 forwards the Holder's messages that *arrive* during the concurrent window,
but a Holder message that arrived *earlier* and was parked in a new promise from another flush
is treated as an "other message" (PR:447-448). FIX does not touch this. C2 never forwards, so
z and w queue in order (`rs_none_forward_pp4_all`: H 412,259).

This needs deferral: with DeferRemote=FALSE, FIX holds (`rs_delay_forward_nodef_pp4_all`, H
15,424). Why deferral matters is my reading of the trace, not separately checked. Without it, B must
flush A about `ans_x` at step 4, and A's later sends on `q_x` then queue at A behind that
barrier instead of reaching B one by one.

## 6. The promise cycle (`cyc`)

**Can the base model represent it?** No, not fully. Established by `cyc_off_main`, a
StackOverflowError, and by `cyc_off_diag` (trace 5.5).
- The pinned-draft rules close the cycle into a loop of one vat's *own* forwarded promises:
  ORD-RES-4 tells B "your own answer x", and ORD-PROM-3 sets `qy_B → ans_x` while
  `ans_x → qy_B`.
- The model's end-of-chain helper `End(cells, c)` follows `fwd` cells without a visited set.
  On such a loop it never terminates, and every rule that uses it (ORD-REF-3 routing,
  ORD-PROM-5, the notification rules) is undefined there.
- The draft says nothing about a promise resolved, through other vats, to itself.

**What I did instead:**
- I bounded `End` (section 3b), so a step that needs the end of a loop is disabled.
- I ran `cyc` with `NoFwdCycle` as a state constraint, so loop states are reached but not
  expanded. This is the "nearest workload": the real cycle up to the moment it closes.
- In that region:

| rule | Policy=both | Policy=forward | Policy=hold |
|---|---|---|---|
| PR (route) | H 11,322 run | "deadlock" 14 states (3,218) run: the only enabled step would close the loop, so it is a model limit, not a protocol deadlock (`traces/cyc_route_forward_deadlock.txt`) | H 143 run |
| FIX (delay) | **mutual wait**, `FlushDone` violated, 12 states (2,815) run, trace 5.6 | **mutual wait**, 12 states (1,605) run | H 143 run |
| C2 (none) | no completed run: unbounded flush exchange (trace 5.7); partial 2.1M+ | "deadlock" 14 states (3,050) run, the same model limit as PR/forward | H 143 run |

- The concurrent case is reached on `cyc` under all three rules with Policy=both and forward
  (`cyc_*_wconc*`, 8 states).
- Under hold no flush is sent on `cyc` (`cyc_delay_hold_wit`: `NoFlushSent` holds, 143
  states).

**Answer to "can both vats wait for the other's flush response for ever?"** Under FIX: yes,
established, trace 5.6. Under PR and C2: not in the explored region. C2 instead exchanges
flushes without end once vats listen.

**Does mutual waiting need a cycle?** It is my argument, not a run. Under FIX, vat S1 holds
back its answer to S2 only while S1's own flush to its Holder H is outstanding *and* S2's flush
is about the very reference S1 announced to H. For S1 and S2 to hold each other back, each must
be the other's Holder, with each one's announced target being the other's promise. That is a
promise resolved to a promise resolved back to the first: a cycle. Longer waiting chains close
the same way. No acyclic workload I ran deadlocked under FIX (all `fixm_*` hold).

## 7. FIX versus C2, and where each departs from the text

**Where they differ in the runs** (all established):
- **Verdicts:** identical in every one of the 39 small combinations (13 workloads × 3
  policies; E2E and liveness).
- **State counts:** identical except where the concurrent case is reachable: pp2, pp2w and
  pp3 under forward and both. For example, pp3 both is 5,263,964 for FIX against 9,764,154
  for C2.
- **pp4 (Restrict):** FIX violated under forward and both; C2 holds (trace 5.8).
- **cyc:** FIX mutual wait; C2 unbounded flush exchange (section 6).

**Departures from PR 277's text** (`texts/CapTP-Specification-PR277-head.md`). Both were run
with the scope widened.

| | FIX | C2 |
|---|---|---|
| PR:429-430 "fulfilled with a promise on another peer" | widened to "a promise or an object" (both need this: 4.1) | same (as I ran it; C2 as proposed does not mention scope) |
| PR:433-434 keep forwarding while waiting | kept | kept (outside the concurrent case) |
| PR:442-444 "MUST continue to forward any messages from the Holder to the second Shortener until … the flush response" | kept | **dropped**: queued at the own new promise instead |
| PR:444-445 "MUST pass the reference to the second Shortener, even if it has access to an even shorter promise" | kept | **replaced**: passes the current end of the chain (possibly its own pending new promise) |
| PR:447-448 "MUST still prevent any other messages from being sent through to the second Shortener" | kept | kept, and extended to the Holder's messages |
| PR:452-458 Holder: create the pair, fulfil, "then sends" the new resolver | **changed in the concurrent case**: the answer to the second Shortener is held back | kept: answers at once |
| PR:460-462 queued messages pipelined on the shorter reference | kept | kept |

C2 amounts to: apply the Holder rules (PR:452-462) uniformly, and delete the forwarding and
the pass-the-old-reference clauses of the Important paragraph (PR:442-445).

## 8. What is established

All statements are within the workloads and bounds run (section 4).

### The pull request as written (PR)
- **Safety, established violated:**
  - Literal scope: ORD-E2E-1 is violated in bounce, bounce3, handoff, chain, bouncep,
    handoffp, pp1, pp2, pp2w and pp3 (D1). Under Policy=hold pp2 and pp2w pass.
  - Scope widened: violated in pp3 under every PassRule × DeferRemote reading with
    Policy=forward or both (D2).
  - Violated in pp4 under Restrict with forward and both.
- **Safety, established holding:**
  - Policy=hold, Scope=wide: pp3 (all four readings) and pp4 (unrestricted).
  - Scope=wide, Policy=both: the 12 workloads other than pp3.
- **Liveness:** not checked separately for PR, which already fails safety.
  - On cyc in the explored region it completes under both (H 11,322).
  - Under forward the only "deadlock" is the model's loop limit.
- **Untested:** PR liveness on acyclic workloads (main cfg); pp4 unrestricted under forward
  and both.

### FIX (Scope=wide + the first Shortener delays its answer to the second Shortener)
- **Safety:**
  - Holds in all 13 small workloads × 3 policies, plus pp3 with PassRule=recorded and with
    DeferRemote=FALSE. Run.
  - **Violated in pp4 (Restrict) under forward and both, also with PassRule=recorded. Run.**
  - Holds in pp4 under hold, and in pp4 (Restrict) forward with DeferRemote=FALSE. Run.
- **Liveness:**
  - Deadlock-free, every message delivered and every flush completed, in all 13 workloads ×
    3 policies (pp3 both: 5,263,964 states). Run.
  - pp4 hold: run.
  - **On the cycle, both vats wait for each other's flush response for ever** (trace 5.6).
    Run.
- **Untested:** pp4 unrestricted under forward and both (forward without deferral is partial:
  6,993,335 states, no error).
- **Conclusion:** FIX is not a correct rule as it stands.

### C2 (Scope=wide + answer at once, queue everything at the own new promise, pass the current end)
- **Safety:**
  - Holds in all 13 small workloads × 3 policies; pp3 both: 9,764,154 states. Run.
  - Holds in pp4 under hold (unrestricted) and under Restrict with forward, both, and forward
    without deferral. Run.
  - Holds in every run in which FIX or PR fails through the concurrent case.
- **Liveness:**
  - Deadlock-free, every message delivered and every flush completed, in all 13 workloads ×
    3 policies, and in pp4 under hold and under Restrict with forward and both. Run.
  - **On the cycle: not established.** The space does not close: flushes keep being
    exchanged with fresh promise pairs once vats listen (trace 5.7, at least 5 flushes for
    two promises). No mutual wait was seen in the explored region.
- **Untested:**
  - pp4 unrestricted under forward and both (not run).
  - Workloads with three or more vats in the concurrent case. The handoff workloads have
    three vats but never reach it.
  - The cycle beyond the loop-closing step.
- **Caveat:** C2 needs the widened scope (D1). With the literal scope it fails (4.1, `iso_none_*`).

### Not modelled for any rule
- op:flush handled at receipt rather than as a turn.
- break, abort and partitions.
- More than two vats in a bouncing chain.
- Several Holders of one promise beyond `twolisten`.
- Scenario C (four vats).
- Promise cycles longer than two vats.

## 9. Re-running (from `work/`)

- `./run_all.sh <section>…`:
  - First session (lines in `results.txt`): `base off primary scope wide concurrent fix
    fixmain witness iso pp4`.
  - This session (lines in `results2.txt`): `t1small t1iso t2small t3small big p4 wits restr
    restrboth restrnodef p4nodef`.
  - Sections whose names contain pp3-both or pp4 can take up to 25 minutes per run (`TMO=1500`).
- One run: `./gen.py <name> <workload> <kind> [Switch=value …]`, then
  `TMO=<s> ./tlc.sh flush <name>.cfg OrderingProps`.
  - Kinds: `main`, `e2e`, `all`, `cycc`, `wit:P1,P2`, `cyw:P`.
  - Switches: `FlushOn Policy Scope PassRule BypassRule DeferRemote Restrict`.
  - `tlc.sh` runs `java -XX:+UseParallelGC -cp ../tools/tla2tools-v1.7.4.jar tlc2.TLC -workers 2
    -metadir meta/<name> -config <name>.cfg OrderingProps` in `work/flush` and deletes the
    metadata afterwards.
- Cycle runs (not in `run_all.sh`):
  - `./gen.py cyc_<rule>_<policy>_c cyc cycc Scope=wide BypassRule=<route|delay|none> Policy=<p>`
  - witnesses: `./gen.py cyc_none_both_FlushesAtMost4 cyc cyw:FlushesAtMost4 Scope=wide BypassRule=none`
  - the base: `./gen.py cyc_off_main cyc main FlushOn=FALSE` and
    `./gen.py cyc_off_diag cyc wit:NoFwdCycle FlushOn=FALSE`
- Walk a counterexample: `python3 trace.py logs/flush__<name>.log`.
- Tables of every run: `python3 tables.py results.txt` and `python3 tables.py results2.txt`.
- Logs and TLC metadata were deleted to keep `work/` small. The cited traces are in
  `traces/`.

## 11. Concurrent shortening on more than two vats

Question from the owner: does the PR's concurrent-shortening failure need two vats that
alternate roles (as in `wide_pp3_e2e`), or does it also arise when the roles are on distinct
vats ("B facilitating an A–C shortening while C facilitates a B–D shortening")?

All runs use Scope=wide.
- "PR" = BypassRule=route.
- "C2" = BypassRule=none with PassRule=end.
- "Restrict" is the pp4 narrowing: every answer request and withdraw carries a resolve-me
  resolver, and no vat listens by choice (ORD-LSN-1 off; ORD-LSN-3 listens remain).
- The witnesses below show that, under Restrict, the concurrent case and the forwarding of
  PR:442-444 are both still reached.
- Unless stated otherwise the runs use Policy=forward, DeferRemote=FALSE and 2 TLC workers.

### 11.1 Workloads (added to `WL` in `work/flush/Ordering.tla`)

In every workload A sends `x` to bob on B asking for an answer, then `z` and `w` on A's
question for `x`. That question is the reference under test.

| name | vats | chain of resolutions | shortenings (Holder, Shortener, Terminator) |
|---|---|---|---|
| `abcd` (the owner's) | A B C D | P1 = B's ans x → P2 = C's ans y → P3 = D's ans y2 → object d2 on D | (A,B,C), (B,C,D) |
| `abcb` (a) | A B C | P1 (B) → P2 (C) → P3 = B's ans y2 → object c2 on C | (A,B,C), (B,C,B) |
| `abcdc` (b) | A B C D | P1 (B) → P2 (C) → P3 (D) → P4 = C's ans y3 → object c2 on C | (A,B,C), (B,C,D), (C,D,C) |
| `abcdb` (b') | A B C D | … P3 (D) → P4 = B's ans y3 → object b2 on B | (A,B,C), (B,C,D), (C,D,B) |
| `babc` (c) | A B C | P1 (B) → P2 = A's ans y → P3 = B's ans y2 → object c1 on C | (A,B,A), (B,A,B) |
| `abcda` | A B C D | … P3 (D) → P4 = A's ans y3 → object a2 on A | (A,B,C), (B,C,D), (C,D,A) |
| `abcde` | A B C D E | … P3 (D) → P4 = E's ans y3 → object e2 on E | (A,B,C), (B,C,D), (C,D,E): **every vat distinct in every shortening** |

Programs (the `P(from, on, after, answer, result)` records):
- `abcd`: x = P(A, bob, start, T, Ans(y)); y = P(B, carol, turn x, T, Ans(y2));
  y2 = P(C, dave, turn y, T, Obj(d2)); z = P(A, Ans(x), sent x); w = P(A, Ans(x), sent z).
- The others follow the same pattern; see the module.

### 11.2 Every run

| rule | switches (beyond Scope=wide) | workload | status | distinct states | verdict |
|---|---|---|---|---|---|
| PR | forward, no defer | abcd | run | 420 | witness: **concurrent case at B reached** (`NoConcurrentAtB` violated, 8 states) |
| PR | forward, no defer, Restrict | abcd | run | 84 / 174 | witnesses: concurrent case at B (8 states); B forwards a Holder message to C (`NoDivertDuringFlush`, 10 states) |
| PR | forward, no defer, Restrict | abcd | **run** | 1,133,464 | **ORD-E2E-1 holds** |
| PR | both, defer allowed, Restrict | abcd | **run** | 7,452,355 (1,131 s) | **ORD-E2E-1 holds** |
| PR | forward, no defer, unrestricted | abcd | not run | — | — (flush-off alone passed 2.4M states in 10 min: too large) |
| PR, PassRule=endall (B passes the shortest reference even in the concurrent case, against PR:444-445) | forward, no defer, Restrict | abcd | run | 106,235 | **violated**, 30 states |
| PR | forward, no defer, Restrict | abcb | run | 24,376 | violated, 25 states (concurrent case: 10 states) |
| PR | forward, no defer, Restrict | babc | run | 11,270 | violated, 34 states (concurrent: 10) |
| PR | forward, no defer, Restrict | abcdc | run | 299,079 | violated, 29 states (concurrent: 8) |
| PR | forward, no defer, Restrict | abcdb | run | 2,956,753 | violated, 34 states (concurrent: 8) |
| PR | forward, no defer, Restrict | abcda | run | 1,756,167 | violated, 32 states (concurrent: 8) |
| PR | forward, no defer, Restrict | abcde | run | 1,751,010 | **violated**, 32 states (concurrent: 9) |
| PR | the same, **1 worker** | abcde | run | 1,623,224 (366 s) | violated, 32 states (shortest; walked in 11.4) |
| C2 | forward, no defer, Restrict, `all` (E2E + deadlock + DoneDelivered + DoneNotified + FlushDone) | abcd | **run** | 782,396 (308 s) | **holds** |
| C2 | the same | abcb | run | 186,830 | holds |
| C2 | the same | babc | run | 12,827 | holds |
| C2 | the same | abcde | **partial** (20-min cap) | 3,301,833+ | no error found |
| C2 | the same | abcda | partial | 5,161,124+ | no error found |
| C2 | the same | abcdc | partial | 4,794,468+ | no error found |
| C2 | the same | abcdb | partial | 5,124,309+ | no error found |
| C2 | both, Restrict | abcd, abcde | not run (stopped at start to save time) | — | — |

Witness runs for each variant (`NoConcurrentFlushS`, the concurrent case reached at some vat)
are violated at 8-10 states in every workload. All run.


### 11.3 Why the owner's `abcd` is safe under the PR's rule, and what breaks it

**The model agrees with the owner's hand reading** for `abcd` (Restrict, forward and both;
completed).
- After the concurrent case at B, B forwards A's messages to C (PR:442-444).
- On A's response, B passes the reference to C's P2, not the shorter one (PR:444-445). It
  does so by handoff, and the deposit goes on B→C behind everything B forwarded.
- So all of A's messages, early or late, pass through C. C sends them on in arrival order on
  the single session C→D, because nothing shortens the path *after* C: D's promise resolves
  to D's own object, so D sends no flush.
- B's answer to C does precede the forwarded w on B→C, so w arrives at C after C's barrier.
  But C has nothing shorter to send w to, and w follows z on C→D.

**`PassRule=end` does not change this in my model.** In the concurrent case PR:444-445
overrides it: "end" applies only outside the concurrent case.

**Dropping the PR:444-445 clause does break it.** With the variant `PassRule=endall`, B
passes its own new promise to A, which later resolves to D's P3. `abcd` is then violated (30
states, `traces/abcd_endall_e2e.txt`): w goes A→B→D (handoff from C to B) while z goes
B→C→D.

**What breaks `abcd`: a third shortening after the second Shortener.** It doesn't matter
where its Terminator sits (back on C, on B, on A, or a fifth vat E).
- Then C (the second Shortener of the B-level case) is itself a first Shortener, in the
  concurrent case with D, and two leaks compose:
  - B answers C, then forwards w past C's barrier, so w is parked at C's new promise.
  - C answers D, then forwards z past D's barrier, so D passes the shorter reference.
- The parked w is released along the shorter path while z is still behind it (walk in 11.4).
- Every variant with a third shortening is violated: `abcdc`, `abcdb`, `abcda` and `abcde`.
  So are the three-vat variants `abcb` and `babc`, whose second shortening returns to a vat
  already on the chain.
- The two-vat `pp3` counterexample has this same structure with only two vats playing every
  part.

### 11.4 Walked trace: the PR's rule fails on five distinct vats (`traces/abcde_route_e2e_shortest.txt`)

`abcde`, PR rule, Scope=wide, Policy=forward, DeferRemote=FALSE, Restrict. One TLC worker, so
this is a shortest counterexample: 32 states, 1,623,224 distinct states, 366 s. Notation:
`qV[m]` = vat V's question for m; `npV` = V's new promise from the flush it handled as Holder;
`nrV` = its resolver. Three shortenings, each with three distinct vats:

| shortening | Holder | Shortener | Terminator |
|---|---|---|---|
| P1 (B's answer x) → P2 (C's answer y) | A | B | C |
| P2 → P3 (D's answer y2) | B | C | D |
| P3 → P4 (E's answer y3) | C | D | E |

- **Steps 2-6:** A sends x, then z and w on `q_x` (A's question for x). B receives x and z; z
  queues on P1.
- **Step 7:** bob's turn sends y to carol and resolves P1 to `qB[y]`, a promise on C. Under
  Policy=forward B routes the queued z on to C (PR:433-434, "continue to forward"). B sends A
  an op:flush targeting A's resolver (PR:429-431).
- **Step 9:** carol's turn sends y2 to dave and resolves P2 to `qC[y2]` (on D). C flushes B,
  the Holder of P2 (PR:429-431).
- **Step 12:** B runs C's flush as Holder: `qB[y] → npB` (PR:452-455). B's own flush to A is
  outstanding with the same target, so this is **the concurrent case at B** (PR:440-442). B
  sends its response to C at once (PR:457-458).
- **Step 13:** w arrives at B from A, B's Holder. B "MUST continue to forward any messages
  from the Holder to the second Shortener" (PR:442-444), so w goes B→C to C's answer y,
  **behind B's response of step 12**.
- **Step 14:** dave's turn sends y3 to ed (on E) and resolves P3 to `qD[y3]` (on E). D flushes
  C (PR:429-431).
- **Step 17:** C runs D's flush as Holder: `qC[y2] → npC`. C's own flush to B is outstanding
  with that target, so this is **the concurrent case at C**. C responds to D at once
  (PR:457-458).
- **Step 19:** z arrives at C from B, C's Holder. C forwards it to D's answer y2 (PR:442-444),
  **behind C's response of step 17** on session C→D.
- **Steps 20-21:** C runs B's response. It "MUST pass the reference to the second Shortener"
  (PR:444-445): it hands B D's answer y2 (deposit on C→D, give to B; PR:436-438). C's flush to
  B is now done.
- **Step 22:** w arrives at C from B (sent at step 13, after B's response). C's flush is done,
  so w is not forwarded; it routes `ans_y → qC[y2] → npC` and **queues at C's new promise**
  (PR:447-448, 453-455).
- **Step 23:** D runs C's response of step 17, which reached D before z. D is not in the
  concurrent case, so it passes its shorter promise, E's answer y3, by handoff (PR:436-438):
  deposit on D→E, give to C.
- **Steps 24-28:** C withdraws at E. `npC` resolves to the withdrawn answer, and the queued w is
  pipelined C→E (PR:460-462).
- **Steps 29-32:** E's deposit turn resolves the withdrawn answer, and **w is delivered to e2
  while z is still on session C→D** (sent at step 19, not yet received by D). ORD-E2E-1 is
  violated.

**Why it takes two levels.** At each concurrent level the first Shortener answers the second
Shortener at once and only then forwards the Holder's messages (PR:442-444 with PR:457-458), so
those messages miss the second Shortener's barrier:
- At **B** this sends w past C's barrier, so w becomes an ordinary message at C and is parked
  in C's new promise.
- At **C** this sends z past D's barrier, so D passes its shorter reference (E) before z
  reaches D.
- The parked w then takes the short path C→E while z still has to go C→D→E.

PR:444-445's "pass the second Shortener's reference" protects only the Holder of the
*first* Shortener. Here it makes B's later traffic go via D, but it does nothing for the message
parked at C.

### 11.5 What is established about "only when two vats alternate roles, or also on distinct vats?"

- **Established (completed runs, Restrict):** the PR's rule fails with all roles on distinct
  vats. In `abcde` every shortening has three distinct vats and no vat appears twice along the
  chain (shortest counterexample: 32 states, one worker). It also fails on four vats
  (`abcda`, `abcdb`, `abcdc`) and on three (`abcb`, `babc`).
- **Established (completed runs, Restrict):** the owner's exact `abcd` holds under the PR's
  rule, under forward without deferral (1,133,464 states) and under both with deferral
  (7,452,355 states). The concurrent case at B and the forwarding to C are both reached.
  - The protection is PR:444-445 plus the absence of any shortening beyond C.
  - Without PR:444-445, `abcd` fails (30 states).
  - Not checked: `abcd` without Restrict (too large for the cap).
- **What the failure needs, in every counterexample found:** two nested concurrent cases,
  i.e. three successive shortenings in which each Shortener is in the concurrent case with the
  next. With two shortenings (`abcd`, and pp2 on two vats) the PR's rule held in every run.
  This "needs" is an observation from these workloads, not a proof.
- **C2 on these workloads:**
  - holds, completed, on `abcd`, `abcb` and `babc`;
  - **partial** (3.3M-5.2M states, no error) on `abcde`, `abcda`, `abcdc` and `abcdb`;
  - under Policy=both: not run.

Re-run: `./run_all.sh mv_pr` and `./run_all.sh mv_more` from `work/` (results in
`results3.txt`; cap 20 minutes, `TMO=1200`). The one-worker run is in `mv_pr` (`WK=1`).

## 12. Every run (sessions 1 and 2; session 3 runs are listed in 11.2)

Notes on these tables:
- `fixm_both_pp3` in `results.txt` (stopped at 374 s) is superseded by the completed run in
  `results2.txt`.
- The `c2_*_pp3_wconc` lines use the old witness `NoConcurrentFlush`, which can never be
  violated under BypassRule=none. They say nothing about whether the concurrent case is
  reached; `ws_none_*` and `cyc_none_*_wconcS` replace them.
- `cyc_*_live` and `cyc_off_main` predate the bounded `End` and show where the model stops
  (a forwarding loop, or a stack overflow).
- Lines with `?s` were recorded from their logs afterwards.

### First session, interactive (results_manual.txt; on_* = literal scope, Policy=both; wide_* = Scope=wide, Policy=both)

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
| `t_NoConcurrentFlush` | violated: NoConcurrentFlush, 10-state trace (9 steps) | 5728 | ?s |
| `t_NoDivertDuringFlush` | violated: NoDivertDuringFlush, 12-state trace (11 steps) | 9817 | ?s |
| `t_NoFlushSent` | violated: NoFlushSent, 4-state trace (3 steps) | 41 | ?s |
| `t_NoForwardDuringFlush` | violated: NoForwardDuringFlush, 6-state trace (5 steps) | 88 | ?s |
| `t_NoQueuedOnNewProm` | violated: NoQueuedOnNewProm, 9-state trace (8 steps) | 2760 | ?s |
| `t_pp1` | holds | 2148 | ?s |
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

### First session, batch (results.txt)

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
| `fixm_both_pp3` | PARTIAL: cap 600 s reached, no violation | 2,528,865+ | 374s |
| `fixm_forward_local` | holds | 609 | 1s |
| `fixm_forward_bounce` | holds | 194 | 1s |

### This session (results2.txt)

| run (cfg in work/flush/) | result | distinct states | time |
|---|---|---|---|
| `cyc_route_both_c` | holds | 11322 | 2s |
| `cyc_route_both_wconc` | violated: NoConcurrentFlush, 8-state trace (7 steps) | 668 | 2s |
| `cyc_route_forward_c` | violated: Error: Deadlock reached., 14-state trace (13 steps) | 3218 | 2s |
| `cyc_route_forward_wconc` | violated: NoConcurrentFlush, 8-state trace (7 steps) | 475 | 1s |
| `cyc_route_hold_c` | holds | 143 | 1s |
| `cyc_route_hold_wconc` | holds | 143 | 1s |
| `cyc_delay_both_c` | violated: FlushDone, 12-state trace (11 steps) | 2815 | 2s |
| `cyc_delay_both_wconc` | violated: NoConcurrentFlush, 8-state trace (7 steps) | 804 | 1s |
| `cyc_delay_forward_c` | violated: FlushDone, 12-state trace (11 steps) | 1605 | 1s |
| `cyc_delay_forward_wconc` | violated: NoConcurrentFlush, 8-state trace (7 steps) | 541 | 2s |
| `cyc_delay_hold_c` | holds | 143 | 1s |
| `cyc_delay_hold_wconc` | holds | 143 | 1s |
| `cyc_none_both_c` | PARTIAL: cap 600 s reached, no violation | 2,066,707+ | 601s |
| `cyc_none_both_wconc` | PARTIAL: cap 600 s reached, no violation | 2,140,171+ | 601s |
| `cyc_none_forward_c` | violated: Error: Deadlock reached., 14-state trace (13 steps) | 3050 | 3s |
| `cyc_none_both_f8` | PARTIAL: cap 600 s reached, no violation | 2,733,162+ | 601s |
| `cyc_none_both_CellsAtMost20` | violated: CellsAtMost20, 24-state trace (23 steps) | 19203 | 3s |
| `cyc_none_both_ChansAtMost4` | violated: ChansAtMost4, 8-state trace (7 steps) | 232 | 1s |
| `cyc_none_both_QueuesAtMost4` | PARTIAL: cap 300 s reached, no violation | 1,558,458+ | 301s |
| `cyc_none_both_FlushesAtMost4` | violated: FlushesAtMost4, 35-state trace (34 steps) | 101744 | 11s |
| `r_hold_end_TRUE_pp3_e2e` | holds | 1957 | 2s |
| `r_hold_end_FALSE_pp3_e2e` | holds | 1957 | 1s |
| `r_hold_recorded_TRUE_pp3_e2e` | holds | 1957 | 2s |
| `r_hold_recorded_FALSE_pp3_e2e` | holds | 1957 | 2s |
| `r_forward_end_TRUE_pp3_e2e` | violated: E2EFifo, 31-state trace (30 steps) | 2806239 | 195s |
| `r_forward_end_FALSE_pp3_e2e` | violated: E2EFifo, 31-state trace (30 steps) | 2139358 | 139s |
| `r_forward_recorded_TRUE_pp3_e2e` | violated: E2EFifo, 31-state trace (30 steps) | 2843871 | 182s |
| `r_forward_recorded_FALSE_pp3_e2e` | violated: E2EFifo, 31-state trace (30 steps) | 2011915 | 112s |
| `r_both_end_FALSE_pp3_e2e` | violated: E2EFifo, 31-state trace (30 steps) | 3422634 | 196s |
| `r_both_recorded_TRUE_pp3_e2e` | violated: E2EFifo, 31-state trace (30 steps) | 4369580 | 254s |
| `r_both_recorded_FALSE_pp3_e2e` | violated: E2EFifo, 31-state trace (30 steps) | 3371594 | 189s |
| `r_hold_pp3_wflush` | violated: NoFlushSent, 13-state trace (12 steps) | 898 | 1s |
| `r_hold_pp3_wconc` | holds | 1957 | 2s |
| `r_forward_pp3_wflush` | violated: NoFlushSent, 4-state trace (3 steps) | 27 | 1s |
| `r_forward_pp3_wconc` | violated: NoConcurrentFlush, 10-state trace (9 steps) | 2199 | 1s |
| `r_both_pp3_wflush` | violated: NoFlushSent, 4-state trace (3 steps) | 23 | 1s |
| `r_both_pp3_wconc` | violated: NoConcurrentFlush, 10-state trace (9 steps) | 7100 | 1s |
| `iso_route_pp2_e2e` | violated: E2EFifo, 19-state trace (18 steps) | 43857 | 4s |
| `iso_delay_pp2_e2e` | violated: E2EFifo, 19-state trace (18 steps) | 40386 | 4s |
| `iso_none_pp2_e2e` | violated: E2EFifo, 19-state trace (18 steps) | 37442 | 3s |
| `iso_route_pp3_e2e` | violated: E2EFifo, 23-state trace (22 steps) | 742321 | 39s |
| `iso_delay_pp3_e2e` | violated: E2EFifo, 23-state trace (22 steps) | 574765 | 29s |
| `iso_none_pp3_e2e` | violated: E2EFifo, 23-state trace (22 steps) | 670914 | 33s |
| `litdelay_bounce_e2e` | violated: E2EFifo, 9-state trace (8 steps) | 120 | 1s |
| `litdelay_pp1_e2e` | violated: E2EFifo, 13-state trace (12 steps) | 1536 | 2s |
| `fixm_hold_local` | holds | 609 | 1s |
| `fixm_hold_bounce` | holds | 194 | 1s |
| `fixm_hold_bounce3` | holds | 458 | 2s |
| `fixm_hold_handoff` | holds | 789 | 1s |
| `fixm_hold_chain` | holds | 965 | 2s |
| `fixm_hold_localchain` | holds | 149 | 1s |
| `fixm_hold_twolisten` | holds | 2614 | 1s |
| `fixm_hold_bouncep` | holds | 886 | 1s |
| `fixm_hold_handoffp` | holds | 1053 | 2s |
| `fixm_hold_pp1` | holds | 398 | 1s |
| `fixm_hold_pp2` | holds | 1244 | 2s |
| `fixm_hold_pp2w` | holds | 2767 | 3s |
| `fixm_forward_local` | holds | 609 | 1s |
| `fixm_forward_bounce` | holds | 194 | 1s |
| `fixm_forward_bounce3` | holds | 458 | 1s |
| `fixm_forward_handoff` | holds | 1537 | 2s |
| `fixm_forward_chain` | holds | 27438 | 4s |
| `fixm_forward_localchain` | holds | 423 | 1s |
| `fixm_forward_twolisten` | holds | 6547 | 2s |
| `fixm_forward_bouncep` | holds | 18053 | 3s |
| `fixm_forward_handoffp` | holds | 172851 | 22s |
| `fixm_forward_pp1` | holds | 1887 | 2s |
| `fixm_forward_pp2` | holds | 102366 | 11s |
| `fixm_forward_pp2w` | holds | 451432 | 44s |
| `c2_hold_local_all` | holds | 609 | 1s |
| `c2_hold_bounce_all` | holds | 194 | 1s |
| `c2_hold_bounce3_all` | holds | 458 | 1s |
| `c2_hold_handoff_all` | holds | 789 | 1s |
| `c2_hold_chain_all` | holds | 965 | 1s |
| `c2_hold_localchain_all` | holds | 149 | 2s |
| `c2_hold_twolisten_all` | holds | 2614 | 1s |
| `c2_hold_bouncep_all` | holds | 886 | 2s |
| `c2_hold_handoffp_all` | holds | 1053 | 2s |
| `c2_hold_pp1_all` | holds | 398 | 1s |
| `c2_hold_pp2_all` | holds | 1244 | 1s |
| `c2_hold_pp2w_all` | holds | 2767 | 2s |
| `c2_forward_local_all` | holds | 609 | 1s |
| `c2_forward_bounce_all` | holds | 194 | 1s |
| `c2_forward_bounce3_all` | holds | 458 | 1s |
| `c2_forward_handoff_all` | holds | 1537 | 1s |
| `c2_forward_chain_all` | holds | 27438 | 5s |
| `c2_forward_localchain_all` | holds | 423 | 1s |
| `c2_forward_twolisten_all` | holds | 6547 | 2s |
| `c2_forward_bouncep_all` | holds | 18053 | 3s |
| `c2_forward_handoffp_all` | holds | 172851 | 24s |
| `c2_forward_pp1_all` | holds | 1887 | 1s |
| `c2_forward_pp2_all` | holds | 128422 | 14s |
| `c2_forward_pp2w_all` | holds | 550466 | 58s |
| `c2_both_local_all` | holds | 609 | 1s |
| `c2_both_bounce_all` | holds | 194 | 1s |
| `c2_both_bounce3_all` | holds | 458 | 2s |
| `c2_both_handoff_all` | holds | 1810 | 1s |
| `c2_both_chain_all` | holds | 34414 | 6s |
| `c2_both_localchain_all` | holds | 537 | 1s |
| `c2_both_twolisten_all` | holds | 13866 | 2s |
| `c2_both_bouncep_all` | holds | 30989 | 4s |
| `c2_both_handoffp_all` | holds | 326642 | 41s |
| `c2_both_pp1_all` | holds | 2250 | 1s |
| `c2_both_pp2_all` | holds | 176564 | 18s |
| `c2_both_pp2w_all` | holds | 700297 | 71s |
| `c2_hold_pp3_wconc` | holds | 1957 | 1s |
| `c2_forward_pp3_wconc` | holds | 5475148 | 356s |
| `c2_hold_pp3_all` | holds | 1957 | 2s |
| `fixm_forward_pp3` | holds | 2817915 | 339s |
| `fixm_hold_pp3` | holds | 1957 | 1s |
| `c2_forward_pp3_all` | holds | 5475148 | 720s |
| `fixm_both_pp3` | holds | 5263964 | 619s |
| `c2_both_pp3_all` | holds | 9764154 | 1355s |
| `p4_route_hold` | holds | 3469 | 2s |
| `p4_delay_hold` | holds | 3469 | 3s |
| `p4_none_hold` | holds | 3469 | 2s |
| `p4_route_forward_e2e` | PARTIAL: cap 1500 s reached, no violation | 11,324,675+ | 618s |
| `p4_route_forward_e2e` | PARTIAL: cap 1500 s reached, no violation | ?+ | 600s |
| `ws_route_hold_pp2` | holds | 1244 | 2s |
| `ws_route_hold_pp3` | holds | 1957 | 1s |
| `ws_route_forward_pp2` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 2283 | 2s |
| `ws_route_forward_pp3` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 2120 | 1s |
| `ws_route_both_pp2` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 4488 | 1s |
| `ws_route_both_pp3` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 6637 | 2s |
| `ws_delay_hold_pp2` | holds | 1244 | 1s |
| `ws_delay_hold_pp3` | holds | 1957 | 1s |
| `ws_delay_forward_pp2` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 2233 | 1s |
| `ws_delay_forward_pp3` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 2932 | 2s |
| `ws_delay_both_pp2` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 4306 | 1s |
| `ws_delay_both_pp3` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 5908 | 2s |
| `ws_none_hold_pp2` | holds | 1244 | 1s |
| `ws_none_hold_pp3` | holds | 1957 | 2s |
| `ws_none_forward_pp2` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 1779 | 1s |
| `ws_none_forward_pp3` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 2661 | 2s |
| `ws_none_both_pp2` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 4492 | 1s |
| `ws_none_both_pp3` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 4745 | 1s |
| `cyc_none_both_wconcS` | violated: NoConcurrentFlushS, 8-state trace (7 steps) | 596 | 2s |
| `cyc_none_forward_wconcS` | violated: NoConcurrentFlushS, 8-state trace (7 steps) | 322 | 1s |
| `rs_route_forward_pp3_e2e` | violated: E2EFifo, 33-state trace (32 steps) | 50715 | 4s |
| `rs_route_forward_pp3_ws` | violated: NoConcurrentFlushS, 10-state trace (9 steps) | 452 | 1s |
| `rs_route_forward_pp4_ws` | violated: NoConcurrentFlushS, 12-state trace (11 steps) | 463 | 1s |
| `rs_route_forward_pp4_e2e` | violated: E2EFifo, 37-state trace (36 steps) | 365406 | 24s |
| `rs_delay_forward_pp4_all` | violated: E2EFifo, 32-state trace (31 steps) | 208839 | 30s |
| `rs_none_forward_pp4_all` | holds | 412259 | 60s |
| `rs_route_both_pp4_e2e` | violated: E2EFifo, 37-state trace (36 steps) | 1426076 | 85s |
| `rs_delay_both_pp4_all` | violated: E2EFifo, 32-state trace (31 steps) | 708783 | 94s |
| `rs_none_both_pp4_all` | holds | 2763912 | 395s |
| `rs_delay_forward_nodef_pp4_all` | holds | 15424 | 5s |
| `rs_none_forward_nodef_pp4_all` | holds | 39126 | 8s |
| `rs_route_forward_nodef_pp4_e2e` | violated: E2EFifo, 45-state trace (44 steps) | 36593 | 4s |
| `rs_delay_forward_rec_pp4_all` | violated: E2EFifo, 32-state trace (31 steps) | 208347 | 30s |
| `rs_none_hold_pp4_all` | holds | 672 | 2s |
| `rs_delay_hold_pp4_all` | holds | 672 | 1s |
| `cyc_off_main` | violated: Error: TLC threw an unexpected exception., 0-state trace (-1 steps) | 810 | ?s |
| `cyc_off_diag` | violated: NoFwdCycle, 8-state trace (7 steps) | 576 | ?s |
| `cyc_route_both_live` | violated: NoFwdCycle, 12-state trace (11 steps) | 2581 | ?s |
| `cyc_delay_both_live` | violated: NoFwdCycle, 12-state trace (11 steps) | 2426 | ?s |
| `cyc_none_both_live` | violated: NoFwdCycle, 12-state trace (11 steps) | 2188 | ?s |
| `cyc_delay_hold_wit` | holds | 143 | ?s |
| `offchk_bounce` | holds | 143 | ?s |
| `offchk_chain` | holds | 22204 | ?s |
| `offchk_twolisten` | holds | 13866 | ?s |
| `fixchk_pp2` | holds | 144068 | ?s |
| `p4_delay_forward_nodef_all` | PARTIAL: cap 1500 s reached, no violation | 6,993,335+ | 801s |
| `p4_delay_forward_nodef_all` | PARTIAL: cap 1500 s reached, no violation | ?+ | 840s |
