# PR #277: concurrent shortening and the flush trigger — a proposed correction

A proposal to the authors of `ocapn/ocapn` pull request 277 ("Promise
Shortening", `op:flush`), at its head commit `054a400`. It gives replacement
specification text and says where the pull request's own argument for message
order falls short.

**Conventions.** `PR:<n>` is line *n* of `draft-specifications/CapTP
Specification.md` at `054a400`. `SOURCES:<entry>` is an entry of
`SOURCES.md` in this directory, which records what the authors and reviewers
wrote ([Q] exact quotation, [P] paraphrase). Every claim carries one of four
marks:

- **[text]**: follows from the pull request's text (with `PR:<n>`);
- **[discussion]**: from the discussion on the pull request or issue 11 (with
  the `SOURCES` entry);
- **[model]**: model-checked with TLC. The model, workload, rule, result,
  state count and saved file are named. A model-checked result holds for one
  fixed workload within the bounds TLC explored. It is not a proof for
  arbitrary programs;
- **[hand]**: argued by hand, or a run built by hand. Not model-checked.

The property at stake (ORD-E2E-1 in this project's model): messages that one
vat sends on one reference are delivered to the object the reference ends at
in the order they were sent, also when the reference's path changes.

Two models are cited:

- **the project model**: `ocapn/gen/ordering/Ordering.tla` (node
  `ocapn/spec/nodes/ordering.md`), twelve workloads (ORD-WL-1), with this
  project's rule when `Flush = TRUE`. Variants of it with the pull request's
  rule swapped in are in `ocapn/spec/holes/evidence/ordering/adv-2026-12-07/`.
- **the independent model**: `ocapn/research/pr277-blind-check/` (report
  `REPORT.md`). It was built from the pull request's text by an agent that
  had not seen the project model. It compares three rules: **PR** (the
  paragraph as written), **FIX** (the same paragraph, but the answer to the
  second Shortener is delayed) and **C2** (this proposal's rule). `Policy`
  sets whether a vat forwards a promise's queued messages as soon as the
  promise resolves to another unresolved promise (`forward`), holds them
  until the chain settles (`hold`), or may do either (`both`).

---

## 1. Summary

1. Under the concurrent-shortening paragraph (PR:440-448), a later message can overtake an earlier one. **[model]** two vats, 31 states (independent model, `pp3`); three vats, 25 states; four vats, 29 states; five vats with every vat distinct in every shortening, 32 states (independent model, `abcb`, `abcdc`, `abcde`; REPORT.md §11). **[hand]** a four-vat run of 22 rows (reviewed). With two shortenings on four vats the paragraph holds. **[model]**
2. Cause: in the concurrent case, a vat answers the second Shortener's `op:flush` at once. That answer tells the second Shortener that nothing more will come on the old path. The forwarding rule then makes the same vat send its Holder's messages on that old path, on the same session, behind the answer.
3. Separately, the trigger (PR:429-430) covers fulfilment with a *promise* only. With an object on another peer no flush is sent and order is lost. **[model]** 9 states with two vats, 14 with three.
4. Proposed rule: flush on every path change, objects included. Every peer answers every `op:flush` at once. After its answer, a peer sends nothing more toward the flushed promise, in any role. When its own Holder's response arrives, a Shortener passes the current end of its chain, which may be its own new local promise.
5. Evidence for the proposed rule: it holds in every run completed. That is 12 workloads of the project model, and 13 workloads × 3 forwarding policies plus a narrowed four-link chain in the independent model. **[model]**
6. Not established: liveness on a promise cycle; the proposed rule on three of the multi-vat workloads (four completed without a violation, three stopped at a time limit without one); `break`, `abort` and partitions.

---

## 2. The pull request's argument, reconstructed

### 2.1 The single shortening

1. A Shortener whose promise, shared with a Holder, "has been fulfilled with a promise on another peer (which could be the Holder)" sends the Holder an `op:flush`. The flush targets the listener's resolver for the Shortener's promise. **[text]** PR:429-431
2. While it waits, the Shortener "MUST continue to forward any promise pipelining messages received from the Holder to the promise being shortened". **[text]** PR:433-434
3. The Holder creates a new promise-resolver pair and fulfills the flushed resolver with the new promise. "As the new promise is a local promise, this prevents any further promise pipelining messages being sent through this promise to the Shortener." It "then sends" the new resolver to the Shortener. **[text]** PR:452-458, PR:776-778
4. The Holder sends its response on the Holder→Shortener session, after everything it sent there earlier. Sessions are FIFO. So when the response reaches the Shortener, every message the Holder sent through the old path has already arrived and been forwarded (step 2). **[text]** PR:452-458 with the FIFO sessions of the overview; the argument is stated in the discussion: "because of the FIFO connection between peers" (**[discussion]** SOURCES: RidleyWrites, 2026-07-21, comment 5029658929).
5. The Shortener then fulfills the new resolver with the shorter promise (PR:436-438). Messages that waited at the Holder's new promise are pipelined onto the shorter reference (PR:460-462), behind everything forwarded in step 2. **[text]**
6. Three parties (Holder ≠ Terminator): passing the reference is a third-party handoff (PR:437-438). The Shortener deposits the gift on the Shortener→Terminator session after the messages it has forwarded there. The Exporter returns a withdrawn gift only once it has been deposited (PR:391-402). So the Holder's later messages reach the Terminator after the forwarded ones: "the deposit-gift MUST arrive at the Terminator after any messages that were forwarded by the Shortener". **[text]** PR:330-331, PR:391-402; **[discussion]** SOURCES: RidleyWrites, 2026-07-21, comment 5029658929, answering tsyesika's slow-link scenario (SOURCES: tsyesika, 2026-07-20).

**Sound.** Steps 1 to 6 are sound for a single shortening. **[hand]** The
argument rests only on FIFO sessions, the Holder's diversion to a local
promise, and the withdrawal-waits-for-deposit rule. The models agree
**[model]**. With the trigger widened to objects (section 4.5) and
`Policy=both`, the independent model finds PR, FIX and C2 all holding in its
twelve small workloads other than `pp3`, among them `handoff`, `chain` and
`handoffp` with three vats (REPORT.md §8). The project model's single-shortening
workloads hold with `Flush = TRUE` (section 7.2).

### 2.2 The concurrent case before 17 August 2026

The text at `d4b4290` **[text]** (SOURCES: "The rule before 17 August 2026"):

> It is possible that while waiting for a response to the `op:flush` message
> the Shortener sent to the Holder, the Shortener becomes aware of a
> yet-shorter promise by receiving its own `op:flush` message. In that case
> the Shortener MUST wait until it receives the yet-shorter promise and then
> pass *that* promise to the original Holder rather than the promise it
> originally intended to.

The reason given **[discussion]**:

- kumavis found "a 4 party race in (some version of) op:flush, involving concurrent shortenings". He concluded that "for op:flush simultaneous shortenings MUST be joined (not just an optimization)". In his TLA+ trace an A–C shortening resolved partly to C, where it should have joined and resolved to D. (SOURCES: issue 11, comment 4608367438.)
- RidleyWrites, on the wait: "the feature in question was necessary in order to guarantee the message order. … Otherwise this algorithm does not work". The wait is needed "in certain 4+ party cases". (SOURCES: comments 5029676680 and 5040928304.)

The fetched pages do not give the four-party race step by step (SOURCES).

### 2.3 The concurrent case from 17 August 2026

The text at `054a400` **[text]** PR:440-448:

- the first Shortener "MUST continue to forward any messages from the Holder to the second Shortener until the first Shortener receives the flush response from the Holder" (PR:442-444);
- on that response it "MUST pass the reference to the second Shortener, even if it has access to an even shorter promise" (PR:444-445);
- while it forwards, it "MUST still prevent any other messages from being sent through to the second Shortener" (PR:447-448).

The Holder section did not change. The first Shortener is also the second
Shortener's Holder (PR:423-424), so it answers the second `op:flush` by
PR:452-458, which "then sends" the new resolver.

The author's claim: this "removes the previous cycle issue while still
preserving message order even in 4+ party cases" **[discussion]** (SOURCES:
2026-08-17, comment 5319007120). No fetched comment explains why order is
preserved (SOURCES).

The author's example **[discussion]** (SOURCES: review, 2026-08-25 to
09-09, reply discussion_r3853906286):

- Bob sends a flush to Alice to start shortening to Carol's promise.
- "Bob MUST always complete that shortening with the promise on Carol regardless of whether Bob receives a flush from Carol during that time. If he does not, then our message guarantees are broken."
- Bob may complete with Derek's promise only if he receives it before he sends his flush to Alice.

This answered tsyesika's question: "I suspect you must pass the reference to
the current closest promise you have access to on resolution?"

**Sound, given the forwarding rule.** The author's claim about Alice, Bob,
Carol and Derek is correct *if* Bob keeps forwarding Alice's messages to
Carol. **[hand]** Bob forwards Alice's messages to Carol until Alice's
response arrives. If Bob then gave Alice a reference past Carol, Alice's
later messages could reach Derek before her earlier ones, which are still
going through Carol. **[model]** In the prototype of the project model,
forwarding combined with passing the current end of the chain is violated in
`pingpong3` (decision record
`ocapn/spec/decisions/ordering-flush-concurrent-shortening.md`, prototype
table; not saved). In the saved variants of the project model
(`ocapn/spec/holes/evidence/ordering/adv-2026-12-07/`) it is violated in
`pingpong3` in 25 states.
Section 4 shows that the forwarding rule is itself the fault. The
replacement therefore changes forwarding and passing together.

**Sound, the two-shortening shape.** Take two chained shortenings with one
concurrent vat (the shape of the author's example). No out-of-order run was
found, and the hand review gives an argument that none exists. **[hand]**
`ocapn/research/pr277-four-party/REVIEW.md` §3 check 6: both messages
reach the second Shortener's promise in order, by the handoff barrier, and
from there take one FIFO path. This shape is not separately model-checked
with distinct vats.

---

## 3. The deadlock, and what removing the wait changed

**The cycles in the discussion.** **[discussion]**

- tsyesika on the rule before 17 August: "if you create a loop with three peers where each has sent their op:flush". Each peer then reads the `op:flush` from the next peer and waits for the next to respond, "a dining philosophers problem". (SOURCES: comment 5024550480.)
- RidleyWrites gave the two-party cycle: "Alice has p1/r1 and Bob has p2/r2; Alice shares p1 with Bob; Bob shares p2 with Alice; Concurrently, Alice shortens p1 to p2 and Bob shortens p2 to p1". So "Both Alice and Bob can't respond to the flush they receive". (SOURCES: comment 5034993113.)
- On issue 11: "It is possible to construct a cycle by which all of the included promises will wait forever". (SOURCES: comment 5040928304.)

**Why the earlier rule waits for ever.** **[hand, inference from the text]**

- Under the rule at `d4b4290`, a Shortener in the concurrent case "MUST wait until it receives the yet-shorter promise".
- On a cycle, the yet-shorter promise each peer waits for can only come from the other peer's completed shortening.
- That shortening is waiting in the same way. So neither completes, whether or not each answers the other's `op:flush` at once.
- The discussion states the wait as a failure to respond to the received flush. Either way, no peer can make progress.

**What the adjusted rule does instead.** **[text]**

- No step waits. The flush is answered by the Holder rule (PR:452-458).
- On its own Holder's response, the first Shortener passes the second Shortener's reference at once (PR:444-445).
- Applied to the two-party cycle, Alice passes Bob a reference to p2, Bob's own promise, and Bob passes Alice p1. **[hand, inference]**

**Cycle detection.** **[discussion]**

- RidleyWrites: "I know both the Goblins implementation and my implementation check for cycles". The shortener-initiated approach as it was stopped the cycle from being caught [P] (SOURCES: comment 5040928304).
- On 17 August: "I found an adjustment for the shortener-initiated approach that permits proper cycle detection" (SOURCES: comment 5319032057).
- SOURCES records that no fetched comment explains how a cycle is detected under the adjusted rule.

What follows from the text, as my inference only: under the adjusted rule
each peer in the two-party cycle is handed a reference to its own promise,
whose resolution leads back to it. A peer can see this locally as a loop
among its own promises. Whether this is the detection the author means is a
question for the authors (section 9, Q10).

---

## 4. Where the argument falls short

### 4.1 The gap

The adjusted rule gives one vat two duties in the concurrent case. They
contradict each other on one session. **[text]**

- **Duty 1, as the second Shortener's Holder** (PR:452-458, PR:776-778). The vat answers the second Shortener's `op:flush` at once. Its answer travels on the session to the second Shortener. It means: from here on, I send nothing more through your promise; my later messages wait at my new local promise. Section 2.1 step 4 rests on exactly this. On receiving the answer, the second Shortener assumes every message on the old path has arrived, and passes its shorter reference.
- **Duty 2, as the first Shortener** (PR:442-444). Until its own Holder's flush response arrives, the vat "MUST continue to forward any messages from the Holder to the second Shortener". These messages go to the second Shortener's promise, the reference Duty 1 has just closed, on the same session, *after* the answer.

The second Shortener sees the answer first and passes its shorter reference.
Messages that waited at the first Shortener's new local promise are
released along that shorter reference. They can then overtake the messages
forwarded behind the answer.

The author's example is right that Bob must not pass a reference past Carol
while Bob is still forwarding to Carol (section 2.3). The argument does not
consider that this forwarding is itself sent on the old path *after* Bob's
flush answer to Carol, which closed that path. The single-shortening barrier
(section 2.1, step 4) therefore no longer holds for Carol.

### 4.2 The smallest runs

**Two vats, 31 states.** **[model]**

- Independent model, workload `pp3`, rule PR, `Scope=wide` (the trigger widened to objects, so that only the concurrent case is tested), `Policy=both`.
- Result: ORD-E2E-1 violated, shortest trace 31 states, 4 438 955 distinct states.
- Saved at `ocapn/research/pr277-blind-check/traces/wide_pp3_e2e.txt` (walk-through REPORT.md §5.2).
- `pp3`: A sends `x` to `bob` on B. The answer chain is B's answer `x` → A's answer `y1` → B's answer `y2` → A's answer `y3` → object `a2` on A. A sends `z`, then `w`, on its question for `x`.

The decisive steps (state numbers of the trace):

1. (4) B's answer for `x` is fulfilled with A's answer `y1`; B flushes A (flush1). PR:429-431; A is Holder and Terminator, PR:421-422.
2. (6) A's answer `y1` is fulfilled with B's answer `y2`; A flushes B (flush2). PR:429-431.
3. (7) A sends `z` on its question for `x`; it goes to B. PR:195-198.
4. (11–12) A answers flush1 (new promise `np1`), then sends `w`, which waits at `np1`. PR:452-458, PR:453-455.
5. (13) B's answer `y2` is fulfilled with A's answer `y3`; B flushes A (flush3), about the reference A's flush2 is shortening to. PR:429-431.
6. (14) B forwards `z` to A's answer `y1`. PR:433-434.
7. (19) A is in the concurrent case: it is waiting on flush2 and receives flush3. **A answers flush3 at once** (new promise `np3`, response on A→B). PR:440-442, PR:452-458 ("then sends").
8. (23) `z` arrives at A addressed to its answer `y1`. It came from A's flush2 Holder, B. **A forwards it to B's answer `y2` on A→B, behind its flush3 response.** PR:442-444.
9. (28) B handles A's flush3 response (not concurrent for B) and passes the shorter reference, A's answer `y3`. PR:436-438.
10. (27, 29–31) `np1` resolves into `np3`, then `np3` into A's answer `y3` = `a2`. **`w` is delivered to `a2` while `z` is still on A→B.** PR:460-462, PR:691-692.

More runs of this kind. **[model]**

- The same violation, 31 states, under every reading tried: the recorded or the current reference passed; a remote listener deferred or not. With `Policy=forward` as well as `both`. REPORT.md §4.2, `traces/r_forward_pp3_e2e.txt`.
- The project model's variant with the pull request's rule, workload `pingpong3`: ORD-E2E-1 violated in 25 states (209 468 distinct states). Saved at `ocapn/spec/holes/evidence/ordering/adv-2026-12-07/traces/pr277_pingpong3_E2EFifo.txt`.
- The invariant that a Holder sends nothing on the old path after its response (ORD-FLG-3) is violated in 10 states in `pingpong` and in 13 in `pingpong3` (`traces/pr277_*_HolderLeavesOldPath.txt`).

**Four vats, 22 rows.** **[hand]** Built from the text and checked row by
row: `ocapn/research/pr277-four-party/REVIEW.md` §5, with FIFO checked
mechanically. Chain: `P1` on B → `P2` on C → `P3` on D → `P4` on C →
object `c2` on C. A sends `z`, then `w`, on `P1`. Shortenings: S1 (Holder A,
Shortener B, Terminator C), S2 (Holder B, Shortener C, Terminator D),
S3 (Holder C, Shortener D, Terminator C). The decisive rows:

1. (2, 3) B flushes A about `P1`; C flushes B about `P2`. PR:429-431.
2. (4–6) A sends `z` on `P1` to B, answers B's flush (`np1`), then sends `w`, which waits at `np1`. PR:195-198, PR:452-458, PR:453-455.
3. (7) D flushes C about `P3`; the Holder is also the Terminator. PR:421-422, PR:429-431.
4. (8) B forwards `z` to `P2` on B→C. PR:433-434.
5. (10) B passes `P2` to A by handoff; the deposit goes on B→C behind `z`. PR:436-438, PR:444-445, PR:330-331.
6. (12) **C, waiting on its flush to B, answers D's flush at once**: `np3`, response on C→D. PR:440-442, PR:452-458.
7. (13) **C forwards `z`, from its Holder B, to `P3` on C→D, behind that response.** PR:442-444.
8. (15) D passes `P4`, C's own promise. PR:436-438.
9. (16–19) A withdraws `P2` at C; the withdrawal waits for the deposit, which follows `z`. `np1` resolves; A sends `w` to `P2` on A→C. PR:391-402, PR:460-462.
10. (18, 20) `np3` resolves to `P4`. `w` arrives: `P2` → `np3` → `P4` = `c2`. **`w` is delivered.** PR:452-455, PR:460-462, PR:691-692.
11. (21–22) D forwards `z` to `P4` on D→C, and `z` is delivered after `w`. PR:197-198, PR:691-692.

The reviewer notes that the text *permits* this run; it does not force it.
Row 20 races row 21 on different sessions. Row 12 holds under reading A1(i)
only (section 9, Q1). The run is drawn in
`ocapn/research/diagrams/concurrent-shortening-four-vats.svg`.

### 4.3 Why the authors' example does not reach it

**[hand]** (REVIEW.md §3 checks 6 and 7.)

- Alice, Bob, Carol and Derek make **two** shortenings: Bob's for Alice and Carol's for Bob. The concurrent vat is Bob.
- Every message that reaches Bob on the promise being shortened comes from Bob's Holder, Alice, or from Bob itself. All of them take one path past Bob, so no message is overtaken.
- The failure needs a **third** shortening, *upstream* of the concurrent vat's Holder. That is a vat holding a promise hosted by Alice, which Alice shortens to Bob's promise; in the four-vat run this is A, and Alice's role is B's.
- That vat's earlier message reaches Bob *through* Alice and is forwarded on the old path (duty 2). Its later message reaches Bob *directly* after the handoff, and waits at Bob's new local promise (duty 1).
- The concurrent vat must also be the Holder of a further shortening (Carol's flush to Bob). It has to be, by definition of the concurrent case.

### 4.4 What the failure depends on

- **Three chained shortenings**, as in 4.3. Both smallest runs have three; in `pp3` the third link (A's answer `y3`) is the one that makes A concurrent while `z` is in flight. **[model]** and **[hand]**
- **A vat that forwards queued messages at once.** In the independent model, with every vat holding queued messages until the chain settles (`Policy=hold`), the concurrent case is never reached in `pp2` or `pp3`, and ORD-E2E-1 holds in `pp3` and `pp4` under all three rules (REPORT.md §0 item 2, §4.2: `ws_route_hold_pp3`, 1 957 states; `p4_route_hold`, 3 469 states). **[model]** Forwarding at once is permitted by "Messages sent to this promise MUST be delivered to the object when the promise resolves" (PR:691-692). **[text]**
- **The literal reading that a flush is answered at once** (PR:457-458 "then sends"). Under the other tenable reading, where the answer comes only after the first Shortener's own Holder has responded, the four-vat run delivers `z` first (REVIEW.md §4, A1(ii)). **[hand]** That reading is FIX, and section 5 shows it fails elsewhere.

### 4.5 The trigger: objects on another peer

PR:412-414 and PR:429-430 require `op:flush` only when a promise "has been
fulfilled with a promise on another peer". **[text]** If it is fulfilled
with an *object* on another peer, no flush is sent. The notification is the
plain fulfilment of the draft before the pull request, and order is lost in
the simplest runs. **[model]**

- **Two vats, 9 states.** The independent model, workload `bounce` (the answer resolves to an object on the sending vat itself), rule PR with the literal scope: violated (REPORT.md §4.1). The project model gives the same run with flush off, which is what the pull request's rule amounts to for an object. Trace `ocapn/gen/ordering/traces/OrderingProps.bounce.off.witness.E2EFifoBounce.json`, drawn in `ocapn/research/diagrams/object-on-holders-own-vat.svg`.
- **Three vats, 14 states.** Workload `handoff` (an object on a third vat): independent model, REPORT.md §4.1. Project model trace `ocapn/gen/ordering/traces/OrderingProps.handoff.off.witness.E2EFifoHandoff.json`, drawn in `ocapn/research/diagrams/object-on-third-peer.svg`.
- Under the literal scope the independent model finds violations in 10 of 13 workloads. Neither FIX nor C2 repairs this, because the concurrent case is not involved (REPORT.md §4.1).

The mechanism of the 9-state run **[model]**:

1. A sends `z` on the promise, and it goes to B.
2. B learns the answer is A's own object and tells A.
3. A sends `w`, which never leaves A, and `w` is delivered.
4. `z` is still on the wire.

This answers the question left open on 2026-07-10: "Is flushing also
necessary when fulfilling a promise with an object on another peer?"
(**[discussion]** SOURCES). Yes: the runs above lose order without it. With
the trigger widened, the same workloads hold (`bounce`, `bounce3`, `handoff`
in the project model with `Flush = TRUE`; decision record
`ocapn/spec/decisions/ordering-flush-trigger.md`). **[model]**

A comment by kumavis on the pull request, dated 2026-12-07, gives the same
answer. It was read through a fetch tool that renders the page, so the quoted
wording should be checked against the page. Its opening is "yes. flush is
needed for any path change", and it argues that "promise shortening is just a
subset of promise resolution". **[discussion]** The comment was not collected
in SOURCES.md.

---

## 5. Why "wait" is not the repair

The obvious patch is to keep the forwarding but delay the answer. The first
Shortener sends its response to the second Shortener only after its own
Holder's response has arrived. The forwarded messages then precede the
answer on the session. This is reading A1(ii) of the review, and FIX in the
independent model.

**What it fixes.** **[model]** Independent model, rule FIX, `Scope=wide`:

- ORD-E2E-1, deadlock freedom, delivery of every message and completion of every flush all hold in all 13 small workloads under all three policies (`pp3`, `Policy=both`: 5 263 964 distinct states; REPORT.md §4.3).
- The four-vat run of section 4.2 delivers `z` first under this reading (REVIEW.md §4 A1(ii); **[hand]**, "not shown for all runs").

**Where it still fails.** **[model]** Workload `pp4` (a four-link chain),
narrowed by `Restrict`: every answer-requesting message carries a
resolve-me resolver, and no vat listens by choice.

- `Policy=forward`: ORD-E2E-1 violated, 32 states, 208 839 distinct states. `Policy=both`: 32 states, 708 783 distinct states. Saved at `ocapn/research/pr277-blind-check/traces/rs_delay_forward_pp4_e2e.txt` (walk-through REPORT.md §5.8).
- The cause: a Holder's message `z` arrived *earlier* at a vat and was queued at a new promise from *another* flush. The forwarding rule (PR:442-444) then sends a later message `w` from the same Holder straight on to the second Shortener, ahead of `z`. Delaying the answer does not touch this. Forwarding is what fails.
- The run needs a Shortener that defers its listener: with deferral disabled, `pp4` under `Restrict` holds (15 424 states).

**It brings back the mutual wait.** **[model]** Independent model, workload
`cyc`, a two-vat promise cycle (B's answer for `x` resolves to B's question
`y`, A's answer for `y` resolves to A's question `x`), rule FIX,
`Policy=both`. Each vat holds back its answer to the other's flush until its
own flush is answered, and neither flush ever completes. "Every flush
completed" is violated at 12 states. Saved at
`ocapn/research/pr277-blind-check/traces/cyc_delay_both_mutualwait.txt`.
This is the deadlock of section 3, reintroduced through the answer rather
than through the pass.

---

## 6. Proposed replacement text

The paragraphs below replace PR:412-414, PR:416-424, PR:429-448, PR:452-462
and PR:776-778. Everything else in "Promise Shortening" and `op:flush` is
kept: the handoff, the wire format and the Sending paragraph of `op:flush`.
Each passage is followed by a line-by-line comparison with the current text.
The same text, as one continuous section, is `REVISED-TEXT.md`.

Six wordings were corrected on 2026-12-07 after an independent check of a
worked run under this text (`../pr277-four-party/REPLACEMENT-REVIEW.md`,
section 5): the handoff applies only to a reference hosted by neither the
Holder nor the Shortener; "forward" became "handle … exactly as any other
message"; "the end of its chain" is defined; a note says the reference
passed may be the Shortener's own promise; waiting instead of flushing says
how the Shortener learns of the settlement and that the rule then applies
again; a Holder that does not listen keeps its path through the Shortener.

### 6.1 Introduction (replaces PR:412-414)

> When a promise is fulfilled with a reference that a peer holding the promise would reach by a different
> path (a promise or an object on another peer, including one hosted by the holding peer itself), the path
> that messages sent to the promise take changes. Where this removes a layer of indirection, the promise is
> said to be "shortened". Extra steps must be taken beyond ordinary reference passing so that messages a
> peer sends to the promise before the path changes and messages it sends after it reach the eventual
> target in the order they were sent.

```diff
-When a promise is fulfilled with a promise on another peer, a layer of indirection is removed, thus
-"shortening" the promise. Extra steps must be taken beyond ordinary reference passing to ensure
-consistent message ordering.
+When a promise is fulfilled with a reference that a peer holding the promise would reach by a different
+path (a promise or an object on another peer, including one hosted by the holding peer itself), the path
+that messages sent to the promise take changes. Where this removes a layer of indirection, the promise is
+said to be "shortened". Extra steps must be taken beyond ordinary reference passing so that messages a
+peer sends to the promise before the path changes and messages it sends after it reach the eventual
+target in the order they were sent.
```

### 6.2 Roles (replaces PR:416-424; the two notes are kept and two are added)

> Promise shortening involves peers with the following roles:
> - **Holder**: The peer holding a reference to a promise hosted by the Shortener.
> - **Shortener**: The peer hosting a promise that wishes to pass a shorter reference to the Holder.
> - **Terminator**: The peer hosting the promise or object that the Shortener will be passing to the Holder.
>
> **Note**: It is possible for the Holder and the Terminator to be the same peer. The same algorithm applies
> in that case as it does when the Holder and Terminator are separate peers.
> **Note**: A Terminator may also play the role of Shortener for a yet-shorter promise on another peer.
> In that case the Shortener of the prior shortening also plays the role of Holder for the further shortening.
> **Note**: A peer may hold several of these roles at once, for different promises. Each rule below applies
> to every role the peer holds.
> **Note**: In the concurrent case described below, the reference a Shortener passes may be a promise it
> hosts itself. No Terminator is involved in that step.

```diff
 Promise shortening involves peers with the following roles:
 - **Holder**: The peer holding a reference to a promise hosted by the Shortener.
-- **Shortener**: The peer hosting a promise that wishes to pass a shorter promise to the Holder.
-- **Terminator**: The peer hosting the promise that the Shortener will be passing to the Holder.
+- **Shortener**: The peer hosting a promise that wishes to pass a shorter reference to the Holder.
+- **Terminator**: The peer hosting the promise or object that the Shortener will be passing to the Holder.
 
 **Note**: It is possible for the Holder and the Terminator to be the same peer. The same algorithm applies
 in that case as it does when the Holder and Terminator are separate peers.
 **Note**: A Terminator may also play the role of Shortener for a yet-shorter promise on another peer.
 In that case the Shortener of the prior shortening also plays the role of Holder for the further shortening.
+**Note**: A peer may hold several of these roles at once, for different promises. Each rule below applies
+to every role the peer holds.
+**Note**: In the concurrent case described below, the reference a Shortener passes may be a promise it
+hosts itself. No Terminator is involved in that step.
```

### 6.3 Promise shortening from the Shortener's perspective (replaces PR:429-448)

> When a Shortener becomes aware that a promise it is sharing to a Holder has been fulfilled with a promise
> or an object on another peer (which could be the Holder), and it would notify the listener's resolver for
> the Shortener's promise with that reference, the Shortener instead sends the Holder an
> [`op:flush`](#opflush) message targeting that resolver. If the promise was fulfilled with a promise, the
> Shortener MAY instead leave the listener waiting until that promise settles, which it learns as any
> holder of a promise does, by listening on it. This paragraph then applies to what the promise settled
> to. A promise fulfilled with a
> promise or an object hosted by the Shortener itself keeps the Holder's path through the Shortener and does
> not require an [`op:flush`](#opflush).
>
> While waiting for a response to the [`op:flush`](#opflush) message, the Shortener MUST continue to handle
> any [promise pipelining](#promise-pipelining) messages received from the Holder for the promise being
> shortened exactly as it handles any other message sent to that promise. It sends them on toward what the
> promise was fulfilled with, unless it has itself answered an [`op:flush`](#opflush) for that reference: they
> then wait at its new local promise (see **Important** below).
>
> The response from the Holder will contain a reference to a new resolver. When the Shortener handles the
> response, it fulfills the new resolver, in the same step and without waiting for anything else, with the
> reference at the current end of its chain. The end of the chain is found by starting from the promise
> being shortened and following what each promise was fulfilled with, for as long as that is a promise the
> Shortener hosts that has itself been fulfilled. It is the first reference reached that is a promise the
> Shortener hosts and that is still unresolved, an object the Shortener hosts, or a reference on another
> peer. This is the shorter reference the [`op:flush`](#opflush) was sent for, unless the Shortener has
> answered an [`op:flush`](#opflush) for that reference since (see below). If the reference is hosted by
> neither the Holder nor the Shortener, this will involve a [Third Party Handoff](#third-party-handoffs).
> The Shortener does not send another [`op:flush`](#opflush) for this fulfillment.
>
> **Important**: It is possible that while waiting for a response to the [`op:flush`](#opflush) message it
> sent to the Holder, the Shortener receives an [`op:flush`](#opflush) message of its own, from a second
> Shortener, for the promise it is shortening to. The first Shortener is then the second Shortener's Holder
> and handles that message as any Holder does (see below). In particular:
>
> - It MUST send its response to the second Shortener at once. It MUST NOT wait for the response from its
>   own Holder first.
> - From the moment it has sent that response, every message it would send to the second Shortener's
>   promise waits at the new local promise it created, in the order it handles them. This includes
>   messages it receives from its own Holder. The first Shortener MUST NOT forward its Holder's messages to
>   the second Shortener.
> - When the response from its own Holder arrives, the first Shortener fulfills the Holder's new resolver
>   with the reference at the current end of its chain. If its new local promise is still unresolved, that
>   is the new local promise. The Holder then keeps sending through the first Shortener, and its messages
>   wait there in the order they arrive. If the new local promise has been fulfilled since, the end of the
>   chain is found from what that promise was fulfilled with, as above. The first Shortener MUST NOT pass the second Shortener's
>   promise, nor any reference that lies beyond a promise at which messages it has received may still be
>   waiting.
>
> When the first Shortener's new local promise is later fulfilled with a reference the Holder would reach by
> a different path, that promise is shortened toward the Holder like any other, by a further
> [`op:flush`](#opflush), provided the Holder listens on it. A Holder that does not listen keeps its path
> through the first Shortener. Message order is the same either way.

```diff
 When a Shortener becomes aware that a promise it is sharing to a Holder has been fulfilled with a promise
-on another peer (which could be the Holder), the Shortener sends the Holder an [`op:flush`](#opflush) message
-targeting the listener's resolver for the Shortener's promise.
+or an object on another peer (which could be the Holder), and it would notify the listener's resolver for
+the Shortener's promise with that reference, the Shortener instead sends the Holder an
+[`op:flush`](#opflush) message targeting that resolver. If the promise was fulfilled with a promise, the
+Shortener MAY instead leave the listener waiting until that promise settles, which it learns as any
+holder of a promise does, by listening on it. This paragraph then applies to what the promise settled
+to. A promise fulfilled with a
+promise or an object hosted by the Shortener itself keeps the Holder's path through the Shortener and does
+not require an [`op:flush`](#opflush).
 
-While waiting for a response to the [`op:flush`](#opflush) message, the Shortener MUST continue to forward any
-[promise pipelining](#promise-pipelining) messages received from the Holder to the promise being shortened.
+While waiting for a response to the [`op:flush`](#opflush) message, the Shortener MUST continue to handle
+any [promise pipelining](#promise-pipelining) messages received from the Holder for the promise being
+shortened exactly as it handles any other message sent to that promise. It sends them on toward what the
+promise was fulfilled with, unless it has itself answered an [`op:flush`](#opflush) for that reference: they
+then wait at its new local promise (see **Important** below).
 
-The response from the Holder will contain a reference to a new resolver. The Shortener proceeds to fulfill the
-new resolver with the shorter promise. If the Holder and Terminator are not the same peer, this will involve
-a [Third Party Handoff](#third-party-handoffs).
+The response from the Holder will contain a reference to a new resolver. When the Shortener handles the
+response, it fulfills the new resolver, in the same step and without waiting for anything else, with the
+reference at the current end of its chain. The end of the chain is found by starting from the promise
+being shortened and following what each promise was fulfilled with, for as long as that is a promise the
+Shortener hosts that has itself been fulfilled. It is the first reference reached that is a promise the
+Shortener hosts and that is still unresolved, an object the Shortener hosts, or a reference on another
+peer. This is the shorter reference the [`op:flush`](#opflush) was sent for, unless the Shortener has
+answered an [`op:flush`](#opflush) for that reference since (see below). If the reference is hosted by
+neither the Holder nor the Shortener, this will involve a [Third Party Handoff](#third-party-handoffs).
+The Shortener does not send another [`op:flush`](#opflush) for this fulfillment.
 
-**Important**: It is possible that while waiting for a response to the [`op:flush`](#opflush) message the
-Shortener sent to the Holder, the Shortener becomes aware of a yet-shorter promise on a second Shortener by
-receiving its own [`op:flush`](#opflush) message. In that case the first Shortener MUST continue to forward
-any messages from the Holder to the second Shortener until the first Shortener receives the flush response
-from the Holder. Upon receiving the flush response from the Holder, the first Shortener MUST pass the
-reference to the second Shortener, even if it has access to an even shorter promise.
+**Important**: It is possible that while waiting for a response to the [`op:flush`](#opflush) message it
+sent to the Holder, the Shortener receives an [`op:flush`](#opflush) message of its own, from a second
+Shortener, for the promise it is shortening to. The first Shortener is then the second Shortener's Holder
+and handles that message as any Holder does (see below). In particular:
 
-While the first Shortener still forwards messages from the Holder to the second Shortener during flushing,
-the first Shortener MUST still prevent any other messages from being sent through to the second Shortener.
+- It MUST send its response to the second Shortener at once. It MUST NOT wait for the response from its
+  own Holder first.
+- From the moment it has sent that response, every message it would send to the second Shortener's
+  promise waits at the new local promise it created, in the order it handles them. This includes
+  messages it receives from its own Holder. The first Shortener MUST NOT forward its Holder's messages to
+  the second Shortener.
+- When the response from its own Holder arrives, the first Shortener fulfills the Holder's new resolver
+  with the reference at the current end of its chain. If its new local promise is still unresolved, that
+  is the new local promise. The Holder then keeps sending through the first Shortener, and its messages
+  wait there in the order they arrive. If the new local promise has been fulfilled since, the end of the
+  chain is found from what that promise was fulfilled with, as above. The first Shortener MUST NOT pass the second Shortener's
+  promise, nor any reference that lies beyond a promise at which messages it has received may still be
+  waiting.
+
+When the first Shortener's new local promise is later fulfilled with a reference the Holder would reach by
+a different path, that promise is shortened toward the Holder like any other, by a further
+[`op:flush`](#opflush), provided the Holder listens on it. A Holder that does not listen keeps its path
+through the first Shortener. Message order is the same either way.
```

### 6.4 Promise shortening from the Holder's perspective (replaces PR:452-462)

> When a peer receives an [`op:flush`](#opflush) message, it acts as the Holder, whatever
> [`op:flush`](#opflush) messages of its own are outstanding. It creates a new
> [promise-resolver pair](#promise-objects), fulfills the target resolver of the [`op:flush`](#opflush) with
> the new promise, and then sends the new resolver to the resolver specified in the Shortener's
> [`op:flush`](#opflush) message. It MUST NOT wait for any other peer before sending that response.
>
> As the new promise is a local promise, this prevents any further [promise pipelining](#promise-pipelining)
> messages being sent through the flushed promise to the Shortener. This holds for every message the Holder
> would send to that promise, in every role it holds: after the Holder has sent its response, it MUST NOT
> send any further message to the Shortener addressed to the flushed promise, whether the message is its own
> or one it is forwarding for another peer. All such messages wait at the new local promise, in the order
> the Holder handles them. The Shortener relies on this: when the response arrives, every message the Holder
> sent to the flushed promise has arrived before it.
>
> Later, when the Shortener fulfills the new resolver with a reference, any messages waiting at the new
> promise are [promise pipelined](#promise-pipelining) on that reference, in order. The reference may be a
> promise hosted by the Shortener itself (see the **Important** paragraph above). The Holder then sends
> through the Shortener, and the promise may be shortened again later.

```diff
-When a Holder receives an [`op:flush`](#opflush) message, it creates a new
-[promise-resolver pair](#promise-objects) and fulfills the target resolver of the [`op:flush`](#opflush) with
-the new promise. As the new promise is a local promise, this prevents any further
-[promise pipelining](#promise-pipelining) messages being sent through this promise to the Shortener.
+When a peer receives an [`op:flush`](#opflush) message, it acts as the Holder, whatever
+[`op:flush`](#opflush) messages of its own are outstanding. It creates a new
+[promise-resolver pair](#promise-objects), fulfills the target resolver of the [`op:flush`](#opflush) with
+the new promise, and then sends the new resolver to the resolver specified in the Shortener's
+[`op:flush`](#opflush) message. It MUST NOT wait for any other peer before sending that response.
 
-The Holder then sends the new resolver to the resolver specified in the Shortener's [`op:flush`](#opflush)
-message.
+As the new promise is a local promise, this prevents any further [promise pipelining](#promise-pipelining)
+messages being sent through the flushed promise to the Shortener. This holds for every message the Holder
+would send to that promise, in every role it holds: after the Holder has sent its response, it MUST NOT
+send any further message to the Shortener addressed to the flushed promise, whether the message is its own
+or one it is forwarding for another peer. All such messages wait at the new local promise, in the order
+the Holder handles them. The Shortener relies on this: when the response arrives, every message the Holder
+sent to the flushed promise has arrived before it.
 
-Later, when the Shortener fulfills the new resolver with the shorter promise reference, any messages sent to
-the Holder's promise since receiving the [`op:flush`](#opflush) message are
-[promise pipelined](#promise-pipelining) on the shorter promise reference.
+Later, when the Shortener fulfills the new resolver with a reference, any messages waiting at the new
+promise are [promise pipelined](#promise-pipelining) on that reference, in order. The reference may be a
+promise hosted by the Shortener itself (see the **Important** paragraph above). The Holder then sends
+through the Shortener, and the promise may be shortened again later.
```

### 6.5 `op:flush`, Receiving (replaces PR:776-778)

> Upon receiving the `op:flush` message, create a new [promise-resolver pair](#promise-objects). Fulfill the
> target resolver at `to-desc` with the new promise and fulfill the remote resolver at `confirm-desc` with
> the new resolver. Do this without waiting for the response to any `op:flush` the receiver has sent itself.
> After doing so, the receiver MUST NOT send the sender any further message addressed to the promise whose
> resolver was `to-desc` (see [Promise Shortening](#promise-shortening)).

```diff
-Upon receiving the `op:flush` message, create a new [promise-resolver pair](#promise-objects).
-Fulfill the target resolver at `to-desc` with the new promise and fulfill the remote resolver
-at `confirm-desc` with the new resolver.
+Upon receiving the `op:flush` message, create a new [promise-resolver pair](#promise-objects). Fulfill the
+target resolver at `to-desc` with the new promise and fulfill the remote resolver at `confirm-desc` with
+the new resolver. Do this without waiting for the response to any `op:flush` the receiver has sent itself.
+After doing so, the receiver MUST NOT send the sender any further message addressed to the promise whose
+resolver was `to-desc` (see [Promise Shortening](#promise-shortening)).
```

### 6.6 Notes: where this text and the model-checked rule differ

The rule that was model-checked is ORD-FL-1 to ORD-FL-5, with the guarantee
ORD-FLG-3, in `ocapn/spec/nodes/ordering.md`. In the independent model it is
C2 (`BypassRule=none`, `PassRule=end`, `Scope=wide`). Sentence by sentence:

1. **Trigger (6.3, first paragraph): same as ORD-FL-1.**
   - ORD-FL-1 flushes when a notification to another vat's listener would give a reference whose end is a remote cell of the Shortener: a third vat's object or promise, or the listener's own object, promise or answer.
   - "May leave the listener waiting" is ORD-RES-2's defer, which the model allows only for a promise. For an object the model never defers.
   - "Hosted by the Shortener itself … does not require an `op:flush`" is ORD-FLG-2 (checked in `local`, `localchain`, `twolisten`).
2. **"Listener's resolver."** The model counts both a `resolve-me-desc` resolver and an `op:listen` resolver as listeners. The text does not say whether the former counts (section 9, Q2). A Holder that never listened receives no flush in the model either; its messages keep travelling through the Shortener.
3. **"In the same step … does not send another `op:flush`" (6.3) is ORD-FL-4.** The confirmation turn notifies "never by ORD-FL-1 or a defer".
4. **"The reference at the current end of its chain" is `End(cells, tgt)` taken in the confirmation turn (ORD-FL-4).** It follows only the Shortener's own resolved promises and stops at the first unresolved local promise, local object or remote reference.
   - "Nor any reference that lies beyond a promise at which messages … may still be waiting" is my prose for why `End` stops at an unresolved local promise. It is not a separate rule in the model.
   - In the model, a promise that "holds" its queue under ORD-PROM-5 stays unresolved, so `End` stops at it. The prose says the same thing in words.
5. **The Holder invariant (6.4, 6.5) is ORD-FLG-3, checked in every workload.** After a Holder has put its response on the session `h`→`s`, no later message on that session is a `deliver` addressed as the flushed reference.
   - "All such messages wait at the new local promise" is ORD-FL-3's routing (ORD-REF-3).
   - The prose says "every role it holds". In the model there is no separate rule per role: all routing through the flushed reference goes into the new promise's queue. So the prose is equally specific.
6. **"At once" (6.3, 6.4, 6.5) is ORD-FL-5.** The confirmation is sent in the flush turn and nothing is parked. Unlike the text ("Upon receiving"), the model handles `op:flush` as a run-queue turn (ORD-FL-2, ORD-FL-3), not atomically at receipt. Handling at receipt removes interleavings, so passing results should carry over. That is argued, not checked (REPORT.md §2, T11).
7. **"Shortened again later … by a further `op:flush`" (6.3, last paragraph; 6.4).** In the model the Holder may listen on the passed promise (ORD-LSN-1) or hold (ORD-PROM-5). The prose says "and the Holder listens on it", which is less specific than the model. The model has no rule *requiring* a Holder to listen.
8. **The introduction's sentence about order (6.1)** states the intended guarantee (ORD-E2E-1). The model claims it only when every Shortener on a message's path has flush enabled toward its Holder (decision `ordering-flush-gating`). The text does not say what happens with a peer that does not implement `op:flush`. **Untested.**
9. **Several Holders of one promise.** The text gives each listener its own flush. The model has two listeners on one promise only in `twolisten`, where no flush happens. **Untested.**
10. **"Note: a peer may hold several roles at once" (6.2)** is a clarification of PR:423-424. In the model, roles are per flush. Section 2 of REPORT.md (T2) reads the pull request the same way.
11. **"The end of the chain" (6.3)** is defined in the text as the model defines `End`: follow the Shortener's own fulfilled promises and stop at its first unresolved promise, at an object it hosts, or at a reference on another peer. The definition was added after the worked run's check; it adds nothing to the model-checked rule.
12. **"Handle … exactly as any other message" (6.3, second paragraph)** replaces "forward". In the model there is one routing rule for every message on a reference (ORD-REF-3), so the new wording is closer to the model than the old.

---

## 7. Why the replacement preserves order, and why it does not deadlock

### 7.1 The argument **[hand]**

Order:

1. Sessions are FIFO.
2. Invariant (6.4): once a peer H has sent its response to an `op:flush` from S about promise `p`, H sends nothing more on the H→S session addressed to `p`. Under the replacement this holds in every role. The only rule of the current text that broke it, forwarding to the second Shortener after answering (PR:442-444), is removed.
3. By 1 and 2, when S handles H's response, every message H routed to `p`, its own or relayed, has already arrived at S. Each has been routed onward along S's chain, or is waiting at S's own unresolved local promise.
4. S passes the current end `e` of its chain (6.3):
   - If `e` is the original target on a peer T, the messages S forwarded to T went on S→T before S's handoff deposit. The withdrawal waits for the deposit (PR:391-402). If T is H, they went on S→H before the fulfilment of H's resolver.
   - If `e` is S's own unresolved promise, H's later messages join the same queue, behind the earlier ones.
   - If S's promise resolved since, its queue was released toward `e` before S handles the response, on the session it shares with the fulfilment or deposit toward `e`'s host. *Same session* is my reading of `End` passing exactly the reference the queue was released to.

   In each case H's messages released from its new local promise follow every earlier message of the same sender at the next hop.
5. Each link of a chain is such a step. Ordering at each hop composes along the chain, because each hop is a FIFO session or a FIFO queue.

This is an argument, not a proof. The model results below cover specific
workloads only.

No deadlock: no step of the flush protocol waits for another peer's flush.

- A received `op:flush` is answered in the turn that handles it (6.4, 6.5).
- A response is handled by passing a reference at once (6.3).
- So the protocol adds no "waits for" relation between peers. On acyclic chains every flush that is sent completes once messages are delivered.
- What this argument does not cover is a cycle (section 8).

### 7.2 The evidence **[model]**

This project's model, `Flush = TRUE`, the rule of ORD-FL-1 to ORD-FL-5.
Checks are the cfgs `ocapn/gen/ordering/check/OrderingProps.<workload>.on.cfg`.
State counts are from the node's Bounds table (`ocapn/spec/nodes/ordering.md`,
section "Bounds").

- All twelve workloads of ORD-WL-1 hold every checked guarantee: ORD-E2E-1, ORD-FLG-1 (flushes complete), ORD-FLG-3 (a Holder leaves the old path), deadlock freedom (ORD-DONE-2), every message delivered (ORD-DONE-1) and no notification lost (ORD-DONE-3). The twelve are `local`, `bounce`, `bounce3`, `handoff`, `chain`, `handoffp`, `localchain`, `twolisten`, `bouncep`, `pingpong`, `pingpong3`, `bounceq`.
- The largest: `pingpong3` (two vats, three chained shortenings, concurrent case reached) 412 431 distinct states; `handoffp` (three vats) 169 396; `bounceq` 26 115; `bouncep` 24 102.
- Reported only, from an unsaved prototype: an all-promise three-shortening chain holds with 4 686 906 distinct states (decision record, prototype table).

The independent model, rule C2 (REPORT.md §4.4, §8):

- 13 small workloads × 3 policies hold ORD-E2E-1, deadlock freedom, "every sent message delivered" and "every flush completed". The largest is `pp3` under `Policy=both`, 9 764 154 distinct states (`c2_both_pp3_all`).
- The four-link chain `pp4` holds:
  - under `Restrict` with `Policy=forward`: 412 259 states;
  - under `Restrict` with `Policy=both`: 2 763 912 states;
  - under `Restrict`, forward, without deferral: 39 126 states;
  - unrestricted under `Policy=hold`: 3 469 states.
- C2 reaches the concurrent case: witnesses in `pp2`, `pp3` and `cyc` (REPORT.md §4.4).

The pull request's rule, swapped into the same models, is caught:

- independent model: `pp3`, 31 states; `pp4` under `Restrict`, 37 states;
- project model variant: `pingpong3`, 25 states for ORD-E2E-1; ORD-FLG-3 at 10 states in `pingpong` and 13 in `pingpong3`.

See section 4.2 and the decision record's tables.

Both changes are needed. **[model]** The saved variants of the project
model (`adv-2026-12-07`) test each change on its own:

- keeping the forwarding but passing the current end: violated in `pingpong3`, 25 states;
- dropping the forwarding but passing the second Shortener's reference: violated in `pingpong`, 23 states (`traces/nofwd_passCommitted_pingpong_E2EFifo.txt`).

The second case fails because the Holder's earlier messages wait at the
first Shortener's local promise while its later ones go straight to the
second Shortener.

### 7.3 What it costs

- **Shortening is delayed in the concurrent case.** A Holder whose Shortener received a second flush first may be given the Shortener's own new promise and keep pipelining through the Shortener. It reaches the shorter reference only through a later flush, once that promise resolves and the Holder listens on it. **[text of the proposal; model: ORD-FL-4, decision record "What the choice costs"]**
- **Interoperation with the current paragraph.** A peer that implements PR:440-448 as written sees different behaviour from one that implements the replacement. **[hand]**
  - Messages it sends after its response are queued at the first Shortener, not forwarded to it.
  - It may be handed the first Shortener's new promise, or a reference shorter than the second Shortener's.
  - Mixed deployments are not modelled.
- **More `op:flush` traffic.** A flush is now also sent for fulfilment with an object on another peer. **[text of the proposal]**

---

## 8. What is not established

1. **Liveness on a promise cycle.** **[model]**
   - In the independent model's two-vat cycle `cyc` under C2 with `Policy=both`, the state space does not close. Once vats listen on the exchanged promises, flushes keep being exchanged with fresh promise pairs: a fifth flush for two promises appears at 35 states (`traces/cyc_none_both_flush5.txt`).
   - Runs stopped at about 2.1 and 2.7 million states with depth still growing. No state in which each vat waits on the other was seen.
   - The project model cannot represent a closed cycle at all: its `End` does not terminate on a loop of one vat's own promises (hole `ocapn/spec/holes/ordering-0028.md`).
   - Whether the unbounded exchange is acceptable, and how a cycle should end, is open.
2. **Concurrent shortening with three or more vats: model-checked in part.** **[model]** (independent model, REPORT.md §11; all with the `Restrict` narrowing, `Policy=forward`, no deferral.)
   - The pull request's rule: holds on four vats with two shortenings (`abcd`: 1,133,464 states; with `Policy=both` and deferral 7,452,355). It is violated with three shortenings on three vats (`abcb`, 25 states; `babc`, 34), on four (`abcdc`, 29; `abcdb`, 34; `abcda`, 32) and on five distinct vats (`abcde`, 32 states, shortest).
   - The proposed rule (C2): holds, completed, on `abcd` (782,396 states), `abcb` (186,830) and `babc` (12,827). On `abcdc`, the workload of the four-vat diagrams, a run without the limit completed: 25,449,904 states, depth 84, no violation (`../pr277-blind-check/results4-c2-abcdc.txt`). On `abcdb`, `abcda` and `abcde` the runs stopped at a 20-minute limit with no violation (3.3 to 5.2 million states each).
   - Not run: these workloads without the narrowing, and C2 under `Policy=both`.
   - The four-vat runs built by hand (`../pr277-four-party/`) are the workload `abcdc`; the two under the proposed text were checked row by row by a second agent.
3. **The four-link chain** `pp4` is model-checked under C2 only with the `Restrict` narrowing, or with `Policy=hold`. Unrestricted under `forward` or `both` it was not run (REPORT.md §4.6).
4. **`break`, `op:abort`, partitions** and a Shortener's promise broken while a flush is outstanding are outside both models (ORD-OMIT-1; REPORT.md §8).
5. **Whether cycles are detectable under the replacement.** Under the replacement a peer in a cycle may be handed the other's new local promise rather than its own promise (REPORT.md §5.7). The local loop that may make cycles visible under the current rule (section 3, inference) may not form. No mechanism is proposed or checked.
6. **Mixed deployments**: some sessions with `op:flush` and some without (decision `ordering-flush-gating`), several Holders of one promise beyond `twolisten`, and promise cycles longer than two vats.

---

## 9. Questions for the authors

1. **(Decisive.)** In the concurrent case, does the first Shortener answer the second Shortener's `op:flush` at once, as PR:457-458 ("then sends") reads? Or only after its own Holder's flush response has arrived? (REVIEW.md §4 A1; REPORT.md §2 T8.)
2. Is a `resolve-me-desc` resolver a "listener's resolver" (PR:431)? Is it the resolver of the sender's own promise for that answer, so that fulfilling it diverts the Holder's own promise as PR:453-455 assumes? (REVIEW.md §4 Q2.)
3. Does "pass the reference to the second Shortener" (PR:444-445) mean passing, to the Holder, the reference to the second Shortener's promise? Or passing something to the second Shortener? (REVIEW.md §4 Q3.)
4. In PR:447-448, are "any other messages" those from peers other than the Holder, or only the first Shortener's own? When does "during flushing" end? (REVIEW.md §4 Q4.)
5. "Messages from the Holder" (PR:442-443): CapTP carries no origin, so is this "messages arriving on the session from the Holder"? (REVIEW.md §3 check 3.)
6. Must a peer act on messages from one session in the order they arrive? For example, must it handle a flush response before forwarding a message that arrived after it? (REVIEW.md §4 Q5.)
7. Is a flush required when a promise is fulfilled with an *object* on another peer, including the Holder's own (PR:412-414, PR:429-430)? kumavis's comment of 2026-12-07 says yes (section 4.5). (REPORT.md §2 T3.)
8. Is shortening optional ("wishes to", PR:418)? May a Shortener leave a listener waiting rather than flushing? (REPORT.md §2 T4.)
9. Is "the shorter promise" (PR:437) the reference the Shortener had when it sent the flush, or the one it has when the response arrives? (REPORT.md §2 T6.)
10. How is a promise cycle detected under the rule of 17 August, and where in the text does the mechanism live? (SOURCES: no fetched comment explains it.)
11. Is the Holder's handling of `op:flush` (PR:452, PR:776) atomic with its receipt, or a turn like any other delivery? (REPORT.md §2 T11.)

---

## 10. A short comment for the pull request

```markdown
I modelled this PR's Promise Shortening rules in TLA+ and found two ways a later message can overtake an earlier one
sent by the same vat on the same reference.

**1. Objects.** The flush is triggered only when a promise is fulfilled with a *promise* on another peer. Fulfilled
with an *object* there (a third peer's, or the Holder's own), no flush is sent and order is lost in the simplest
runs: 9 states with two vats, 14 with three. So the question of 10 July has the answer yes: any path change needs a flush.

**2. Concurrent shortening** (the "Important" paragraph). A vat in the concurrent case answers the second Shortener's
`op:flush` at once, which tells the second Shortener nothing more will come on the old path; the forwarding rule then
has the same vat send its Holder's messages on that old path, on the same session, behind the answer. The smallest
runs I have need three chained shortenings, and the model checker finds them with two vats (31 states), three, four
(29 states) and five distinct vats (32 states). Alice–Bob–Carol–Derek has two shortenings and does not reach it; the
model agrees that case is safe.
Delaying the answer fixes these runs, but the model still finds a violation on a four-link chain, and it brings back
the mutual wait on a cycle.

**Proposed principle:** every peer answers every `op:flush` at once; after answering, it sends nothing more toward
the flushed promise in any role (messages it relays for its own Holder included: they wait at its new local promise);
when its own Holder's response arrives, it passes the current end of its chain, which may be that local promise.
This held in every run that completed (12 workloads in one model; 13 × 3 forwarding policies, a narrowed four-link
chain and four multi-vat workloads in an independent one, the largest 25 million states); three other multi-vat
runs hit a time limit with no violation.

**Limits:** bounded model checks of fixed workloads, not proofs. Liveness on a promise cycle is not established
(flushes keep being exchanged); break, abort and partitions are not modelled. I have replacement text, the models, the traces and diagrams (the four-vat run; the
object case with two vats and with three), and am happy to share them.
```
