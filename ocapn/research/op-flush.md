# `op:flush` and CapTP message ordering: research notes

Status: research input for the spec owner, not a spec node. Written
2026-11-27. Protocol research only.

Conventions used below:

- **[source]** means a source states this. Quotes are verbatim unless marked as
  paraphrase.
- **[inference]** means this document's own reasoning. It has not been checked
  by any source or model checker.
- **[recommendation]** appears only in section 6.
- "Pinned draft" means `ocapn/ocapn` at `d05fd192be530b448e6d80c14714b9ff16644c4e`
  (2026-08-16). Line numbers refer to the files at that commit:
  `draft-specifications/CapTP Specification.md` (cited as `CapTP:<line>`),
  `draft-specifications/Netlayers.md` (`Netlayers:<line>`) and
  `implementation-guide/Implementation Guide.md` (`IG:<line>`).
- Peer names follow the sources: **Alice/A** is the peer whose application holds
  the promise and sends on it, **Bob/B** hosts the promise first, and
  **Carol/C** hosts the eventual target. PR #277 calls these roles
  **Holder**, **Shortener** and **Terminator**.

---

## 0. Summary

- **The intended guarantee.** CapTP is meant to provide *end-to-end reference
  FIFO* (Mark Miller's name for it, ocapn#40, 2026-07-15). Messages that one
  sending vat sends on one reference arrive at that reference's eventual target
  in send order. This holds even when the reference is a promise and the path
  to the target changes underneath it, for example by promise shortening or a
  third-party handoff. The guarantee is weaker than full E-order: it has no
  "forks" and no wormhole op. It is stronger than per-session FIFO. The pinned
  draft does not state the guarantee anywhere. It only requires a
  "reliable, in-order" netlayer between two peers (CapTP:60, Netlayers:32). PR
  #281, which would add the statement, is still open.
- **Where the pinned draft reorders.** It happens when a promise that A holds
  and has pipelined messages through B gets resolved to a reference that A
  reaches by a different path. Two cases are covered:
  - The 3-party case (section 2.1): the reference is on C and arrives by
    handoff. Ridley's "nightmare scenario" slides of 2026-04-14 show it.
  - The 2-party bounce-back case (section 2.2): the reference is A's own. This
    is Cap'n Proto's loopback case.

  In both cases a message sent earlier through B reaches the target after a
  message sent later on the new path.
- **Fix proposals.** Several `op:flush` designs exist (section 3). The one the
  group currently favours is **ocapn/ocapn PR #277** (Ridley; open, not merged;
  approved by tsyesika on 2026-08-25; awaiting a semantic review by Mark
  Miller). Its wire form is `<op:flush to-desc confirm-desc>`:
  - The Shortener sends it to the Holder, targeting the Holder's resolver.
  - The Holder forwards its resolver to a fresh local promise, so later sends
    buffer locally, and returns a fresh resolver `r'` through `confirm-desc`.
  - The Shortener then fulfills `r'` with the shorter reference, using a 3PH if
    one is needed.
- **Implementations.**
  - **Endo:** there is no flush on `master`. That includes 04974c8, the
    project's pinned reference, where `master` does not shorten unsettled
    promises at all. Flush exists only on **draft PR endojs/endo#3248**
    (kumavis; branch `claude/implement-ocapn-flush-iisn9`, head `19c0bbf2`,
    2026-05-10), behind a flag that defaults to off. Its wire shape is
    `<op:flush position resolve-me-desc>`, which differs from PR #277:
    - `position` is a bare integer.
    - The Holder swaps its resolver in place at the same export position.
    - The acknowledgement is an `op:deliver` of `fulfill` with no value.

    Two other experimental Endo branches use different wire shapes (section 4).
  - **Goblins:** the reachable source has no flush. Current Goblins on Codeberg
    could not be reached.

---

## 1. The ordering guarantee CapTP intends

### 1.1 What the pinned draft says (and does not say)

- [source] CapTP:59-61: "A CapTP session consists of two entities exchanging
  CapTP messages over a reliable, in-order OCapN Netlayer channel".
- [source] Netlayers:32 (section "Properties of a netlayer"): "Messages should
  be received in the order in which they were sent". The wording is "should",
  not MUST.
- [source] CapTP:158-161 ("Promise and Resolver Objects"): "messages can be sent
  to them as if it were the resolved object. The messages will be relayed to the
  eventual object if it is `fulfill`ed to one."
- [source] CapTP:636-637 (`op:deliver` Receiving): "Messages sent to this promise
  MUST be delivered to the object when the promise resolves (unless the promise
  breaks)."
- [source] CapTP:132-134 and CapTP:152-153: a promise may be fulfilled with
  "another promise".
- [source] CapTP:658-664 (`op:listen`): the listener can be notified when the
  promise is "3. Eventually fulfilled with a promise on our peer" or "4.
  Eventually fulfilled with a promise on a third peer". This is the draft's
  shortening notification.
- [source] CapTP:390-391 (3PH, Exporter's perspective): deposit and withdraw
  "can happen *in any order*". CapTP:400 says the withdraw is answered once the
  gift is deposited.
- [source] IG:376 (non-normative anecdote): after batching `op:listen`, "some
  messages are now arriving in a strange order".
- [inference] The pinned draft contains **no** statement of an end-to-end
  ordering guarantee. It has no rule about the order in which a peer forwards
  pipelined messages relative to resolving the promise. It has no flush or
  embargo mechanism. The only normative ordering is per-session FIFO, and that
  one is only a "should".

### 1.2 What the group says it intends

- [source] Minutes 2023-01-31, lines 296-312. cwebber: "E order is provided." /
  "we don't advertise E order as being a thing" / "what we do promise is that
  between A->B and A->C there is ordering" / "ocapn assumes that order has
  already been dealt with by the underlying netlayer".
- [source] Minutes 2024-07-09:126. MarkM: "E took on E-order which is stronger
  than FIFO. At Agoric we've backed off to point-to-point FIFO due to the
  difficulty of maintaining E-order with the added complexity of third-party
  handoffs."
- [source] ocapn#11, erights, 2026-03-11
  (https://github.com/ocapn/ocapn/issues/11#issuecomment-4041938438): "This is
  never what I meant by 'point to point FIFO'. The 'points' I meant are the
  sending vat (vatA) and the receiving object (Charlie), respectively." In the
  same thread he wrote, as relayed in a digest of the page: "Programming with
  'almost always FIFO' is too hard to tell that you did not code correctly."
- [source] ocapn#40, erights, 2026-07-15, as reported by a fetch of the issue
  page: FIFO "is probably wanted at the netlayer but is not a useful app-level
  guarantee on its own". E-order is "useful but too strong". He proposed the
  name **"end to end reference FIFO"**.
- [source] Minutes 2026-02-10:68. Mark M: "I would be very upset if we retreated
  from point-to-point FIFO."
- [source] Minutes 2026-05-12:57. MarkM: "This would be giving up on wormhole op
  and E order and doing point to point FIFO."
- [source] Endo meeting 2026-05-06, an edited transcript whose header warns that
  it "in some cases heavily rephrases sentences". The copy read is in
  `kumavis/ocapn` branch `claude/ocapn-message-ordering-WNRFV`,
  `notes/references/Endo Meeting 20260506 transcript.md`. Paraphrased: Mark
  Miller defines the guarantee as "for messages sent **by a vat on a given
  reference** (references including promises)". He says it "is still **per
  promise**; there doesn't need to be inter-promise coordination just because
  they fulfill to the same target", and that "when a promise shortens it's
  still, to the application programmer, **the same promise**". He adds that
  "promises **must** shorten", for availability: once vat B is no longer needed
  it may go offline.
- [source] PR #281 (Ridley, opened 2026-07-16, **open**; approved by tsyesika on
  2026-08-11; group approved "in principle" at the August 2026 meeting, per
  jar398; awaiting kriskowal) adds this text after CapTP "Sending and receiving
  messages" (diff `pr/281` against merge-base `7931aa7`):
  > CapTP builds on top of the peer-to-peer FIFO communication provided by the
  > Netlayer to provide an "end-to-end reference FIFO" messaging order. Messages
  > sent from one peer to a particular object or promise on another peer MUST be
  > received by the message target in the order they were sent by the sending
  > peer. This order MUST be maintained even in the case of promise shortening.
- [source] Minutes 2026-08-11:34. Ridley: "E2E reference FIFO is not currently
  met."

### 1.3 The literature

- [source] Mark S. Miller, *Robust Composition*, PhD thesis, Johns Hopkins, 2006,
  ch. 19 "Delivering Messages in E-ORDER", §19.1:
  > Among messages successively sent on a single reference using the eventual
  > send operator, E guarantees fully order-preserving delivery, or fail-stop
  > FIFO. All messages are delivered in the order sent unless and until a
  > partition breaks the reference.

  §19.2 "FIFO is Too Weak", §19.3 "Forks in E-ORDER": a reference passed as an
  argument is a fork, and the recipient may only reach "a post-x() Carol".
  §19.4 "CAUSAL Order is Too Strong". The text was read from a Markdown
  extraction of the PDF (pp. 155-164); the original is at
  http://www.erights.org/talks/thesis/ (not reachable from this session).
- [source] Cap'n Proto `rpc.capnp` (read at tag `v1.0.2`, lines 61-64): "The goal
  is to support 'E-Order', which states that two calls made on the same
  reference must be delivered in the order which they were made". From the
  `Disembargo` comment (lines 693-700):
  > if foo() is called on a promise, and that promise happens to resolve before
  > bar() is called, then the two calls may travel different paths over the
  > network, and thus could arrive in the wrong order. In this case, the call to
  > `bar()` must be embargoed, and a `Disembargo` message must be sent along the
  > same path as `foo()`
- [source] e-on-java `DelayedRedirector.java`
  (https://github.com/kpreid/e-on-java/blob/a0b3b599cf267b3138eea5f5fb83f27cebd28373/src/jsrc/org/erights/e/elib/ref/DelayedRedirector.java)
  says it exists "in order to preserve reference-full-order". The fast path
  (lines 60-80) applies when `isFresh()` (nothing has been sent on the promise
  yet), `sameConnection(target)` or `isDeepFrozen(target)`. Otherwise, at lines
  82-104: "send a last __whenMoreResolved/1 message over the RemotePromise with
  a simple Redirector as argument, and then resolve to a promise whose resolver
  is held by that Redirector. This will locally buffer messages until all
  previous messages have been drained out".

### 1.4 The property, stated for comparison with a model checker

[inference] This restates PR #281 and §1.2. It is not upstream text.

> **End-to-end reference FIFO.** Fix a sending peer S and a reference R as S's
> application sees it (an imported object, an imported promise, or a local
> promise for an answer at another peer). Let m1 and m2 be messages S sends on R
> in that order. If m2 is delivered to an object, then m1 was delivered to the
> same object first, or m1 can never be delivered (because R or a promise on its
> path broke, or a session on its path aborted).

Scope:

- **Per (sending vat, reference) pair.** Two different references S holds to
  the same target are unordered with each other. Messages from different
  senders are unordered.
- **Not forks.** A reference passed to another vat gives the recipient no
  ordering relative to the sender's earlier messages. That would be E-order,
  which needs a wormhole op, and the group has retreated from it (minutes
  2026-05-12:57).
- **Includes the hops.** When R is a promise, the guarantee covers every path
  R's messages take: pipelining through the promise's host, forwarding after
  the host resolves the promise, shortening notifications to S, and 3PH.

Messages that count: `op:deliver` (and `op:deliver-only` in later drafts) whose
`to-desc` names R on the wire, either as `desc:export` of an imported object or
promise, or as `desc:answer` of an answer position. Also included are messages
that S's implementation sends on R's behalf after R resolves, such as
pipelining onto a withdraw-gift answer.

---

## 2. Scenarios where the pinned draft reorders

All three scenarios use only pinned-draft ops: `op:deliver` with `desc:answer`,
`desc:export`, `desc:import-*` and `resolve-me-desc`; `fulfill` on resolver
objects; and 3PH via `deposit-gift`, `desc:handoff-give` and `withdraw-gift`.
Sessions are FIFO in each direction. Nothing in the draft orders messages
across different sessions.

### 2.1 Scenario A: 3-party resolution through a handoff ("nightmare scenario")

[source] Mark Miller's example. It was posted to ocapn#11 by Ridley on
2026-03-11 and presented as slides at the 2026-04-14 plenary:
`meeting-minutes/2026-04-14-slides.pdf`, slides 3-7 ("Existing Nightmare
Scenario"). Slide 3: "Alice calls x() on Bob (returning p1), which calls y() on
Carol (returning p2) / Alice calls p1.z() / Alice calls p1.w() / Alice's
expectation: The settled result of p1 receives z() before w()". Minutes
2026-04-14: "Ridely shows the current situation and how it has the potential to
reorder messages depending on chaos of timing hand-off."

Below, [inference] restates the slides as a wire trace in pinned-draft terms.

Setup:

- Sessions A–B, B–C and A–C. A–C may be created during the handoff.
- B holds `carol`, an import from C.

Steps:

1. **A → B** `op:deliver <desc:export bob> ['x] 1 <desc:import-object rA>`. A
   creates local promise `p1` for answer position 1 and exports its resolver
   `rA`.
2. B runs `x`. `x` does `E(carol).y()`:
   - **B → C** `op:deliver <desc:export carol> ['y] 7 <desc:import-object rB>`.
   - `x` returns B's local promise `q2` for that answer, so B's answer-1
     promise is forwarded to `q2`.
3. **A → B** `op:deliver <desc:answer 1> ['z] …` (A pipelines `z` on `p1`).
   This message is in flight.
4. C resolves its answer 7 (Carol's `p2`) to a local object or promise `c3`.
   B learns of this:
   - **C → B** `op:deliver <desc:export rB> ['fulfill <desc:import-object c3>] false false`.
   - Or, if B listened with shortening, a fulfill with
     `<desc:import-promise p2>`.
5. B now resolves A's `rA` with a reference that lives on C, so it must do a
   3PH:
   - **B → C** `op:deliver <desc:export 0> ['deposit-gift gid <desc:export c3>] false false`.
   - **B → A** `op:deliver <desc:export rA> ['fulfill <desc:handoff-give …>] false false`.
6. **B receives step 3's `z`.** B's answer-1 promise now resolves to `c3`, so B
   forwards it:
   - **B → C** `op:deliver <desc:export c3> ['z] …`.
   - On B–C this message is **behind** the deposit-gift.
7. A receives the fulfill and resolves `p1` to a promise for the gift:
   - **A → C** `op:deliver <desc:export 0> ['withdraw-gift <handoff-receive>] 1 …`.
8. A's application calls `p1.w()`, pipelined onto the withdraw answer:
   - **A → C** `op:deliver <desc:answer 1> ['w] …`.
9. C processes the deposit (step 5) and then the withdraw (step 7). The
   withdraw answer resolves to `c3`. C processes `w` (step 8) and delivers it
   to `c3`.
10. C processes `z` (step 6) and delivers it to `c3`. **Result: `w` is
    delivered before `z`, although A sent `z` first on the same reference
    `p1`.**

Necessary conditions [inference]:

- A pipelined at least one message on `p1` that B received **after** B sent the
  deposit-gift.
- C processes A–C traffic, through the withdraw, before that forwarded message
  arrives on B–C.

Variants of this scenario:

- **A1.** `c3` is a promise on C. This is promise shortening proper, as in the
  slides: "deposit-gift(p2)". CapTP:663-664 allows notifying a listener of a
  promise on a third peer.
- **A2.** `c3` is a settled object on C and B fulfills only after settlement.
  This is what Endo `master` does today (section 4.1). No promise-to-promise
  shortening takes place, but the race is identical. [inference] The race is not
  specific to promises: what matters is that the resolution is a reference A
  reaches over a session other than A–B.
- **A3.** If B's step 6 forward happens **before** B sends the deposit-gift
  (slide 5, "Lucky Scenario 1"), `z` precedes the deposit on B–C. The withdraw
  then cannot succeed until `z` has arrived, and order is preserved. Slide 6,
  "Lucky Scenario 2", shows `z` arriving at B mid-shortening but forwarded
  before the deposit.

[source] Ridley, PR #277, 2026-07-10, an unanswered question to the group (per a
fetch of the PR page): is flushing also needed "when fulfilling a promise with
an object on another peer"? [inference] Yes. Variant A2 is the same race, and
both E (`DelayedRedirector` slow path, any non-fresh target that is not on the
same connection) and Cap'n Proto (`Disembargo`: "Embargos apply in both cases",
Resolve and Return) synchronise on resolution to objects as well.

### 2.2 Scenario B: 2-party bounce-back (resolution to the Holder's own reference)

[source] Cap'n Proto `rpc.capnp:702-707`:
> Consider object Alice, in Vat A, who holds a promise P, pointing towards Vat
> B, that eventually resolves to Carol. … Carol lives in Vat A, i.e. next to
> Alice. In this case, Vat A needs to send a `Disembargo` message that echos
> through Vat B and back, to ensure that all pipelined calls on the promise have
> been delivered.

[source] PR #277 also covers this case for promises: "It is possible for the
Holder and the Terminator to be the same peer. The same algorithm applies in
that case."

[inference] Wire trace in pinned-draft terms. It needs only **two peers**:

1. **A → B** `op:deliver <desc:export bob> ['x] 1 <desc:import-object rA>`. A's
   `p1` is the answer.
2. **A → B** `op:deliver <desc:answer 1> ['z] …` (in flight).
3. B's `x` returns a reference hosted by A: an object `a` that A exported to B,
   or a promise A exported.
   - **B → A** `op:deliver <desc:export rA> ['fulfill <desc:export a>] false false`.
4. B receives `z`. B's answer 1 has resolved to its import of `a`, so B
   forwards it:
   - **B → A** `op:deliver <desc:export a> ['z] …`.
   - This is behind the fulfill on B–A.
5. A receives the fulfill and resolves `p1` to its **local** `a`.
6. A's application calls `p1.w()`. Because `p1` now resolves locally, `w` is
   queued in A's vat. On B–A, `z` is not yet received, or has been received but
   not yet processed.
7. A delivers `w` to `a`, then later receives and delivers `z`. **Reordered.**

Variant: the fulfill in step 3 may come from a forwarding chain (B → C → A). The
same race applies.

Why it matters [inference]:

- This scenario needs no handoff, so it can be checked with two peers.
- Section 4.2 explains why Endo PR #3248 does not flush here.

### 2.3 Scenario C: concurrent and multi-hop shortening (Tribble 4-way race)

- [source] ocapn#11, dtribble, 2023-03-31 (comment 1492469923, per a secondary
  digest): concurrent overlapping shortenings among four vats deliver messages
  "in a broad range of orders". He recommends that "the 4-party case should be
  generalized in any implementation" so that 5+ party cases need no special
  handling.
- [source] Cap'n Proto `rpc.capnp:731-757`, "The Tribble 4-way Race
  Condition":
  > Imagine that Alice has a reference to a remote promise P1 that eventually
  > resolves to _another_ remote promise P2 (in a third vat), which _at the same
  > time_ happens to resolve to Bob (in a fourth vat).

  Cap'n Proto avoids the race by rule: "all further messages received addressed
  to P will be forwarded strictly to R. Even if it turns out later that R is
  itself a promise … messages sent to P will still be forwarded to R, not
  directly to Q". It also says: "the Tribble 4-way race condition does not
  require each vat to be *distinct*".
- [source] ocapn#11, kumavis, 2026-06-03
  (https://github.com/ocapn/ocapn/issues/11#issuecomment-4608367438), after a
  four-party trace with concurrent shortenings: "I think this case shows that
  for op:flush simultaneous shortenings MUST be joined (not just an
  optimization)."

[inference] Shape of the trace:

- Peers: Alice (A), Bob (B), Carol (C), Dave (D).
- Chain: `p1@B → p2@C → p3@D`.
- A pipelines `m1, m2, …` on `p1`.
- B starts shortening `p1 → p2`. **Concurrently**, C starts shortening
  `p2 → p3`.
- Messages that B forwards to `p2` travel B→C→D.
- After A's flush with B completes, A's buffered messages go A→C. They may meet
  B's forwards at C, or bypass C if C has already shortened, and travel A→D.

Any `op:flush` design must define what B does when it is mid-flush and learns of
a yet-shorter target. PR #277 adds a rule for exactly this case (section 3.1).

### 2.4 Non-scenario: slow Shortener–Terminator link

[source] PR #277, tsyesika, 2026-07-20, described in a digest of the PR page: a
nine-step case where the S–T link is slow and the Holder's direct messages reach
T first.

[source] Ridley, 2026-07-21: the deposit-gift arrives at the Terminator after the
forwarded messages because sessions are FIFO, and the Holder's sends on the
withdraw promise do not reach the handed-off promise until the forwarded
messages have been processed.

[inference] This holds as long as two conditions hold:

- the Shortener forwards every Holder message it received **before** sending
  the deposit-gift on the S–T session;
- the Exporter answers `withdraw-gift` only after processing the deposit, which
  CapTP:400 requires.

**Model-checking note** [inference]. The pinned draft's 3PH has the property this
argument needs: the withdraw answer resolves only after the deposit has been
processed. A model of the draft should include this property. A model should
also allow the deposit and the withdraw to arrive in either order (CapTP:390).

---

## 3. Proposals to fix it

### 3.1 Proposals in chronological order

Sources for the comment-level history:

- The visible part of https://github.com/ocapn/ocapn/issues/11. **44 comments
  posted between 2026-03-23 and 2026-05-27 are collapsed** behind "Load more"
  and could not be fetched: the API was refused in this session and the HTML
  page does not include them.
- A secondary digest, `notes/issue-11-promise-shortening.md` on `kumavis/ocapn`
  branch `claude/ocapn-message-ordering-WNRFV`, dated 2026-05-31 and written by
  an AI agent. **Some comment IDs it cites are fabricated round numbers**, for
  example `4036000000`. Treat it as unverified.

The proposals:

1. **E's mechanism** (historic). [source] erights, ocapn#11, 2026-03-12
   (comments 4043931616 and 4044162586):
   - "The trick is the 'whenMoreResolved' message."
   - "Punch line: the `whenMoreSettled(p1Shortener)` message above could have
     also been called `flush(p1Shortener)`".
   - He recommends ops rather than reified redirectors (per a digest).
   - The mechanism is subscriber-initiated: A sends a sentinel along the old
     path and buffers locally until the sentinel's reply returns. See the
     `DelayedRedirector` quote in §1.3.
2. **Ridley v1, "caller/Holder-initiated"**, 2026-03-12
   (https://github.com/ocapn/ocapn/issues/11#issuecomment-4049548223).
   - [source] Wire form: `<op:flush target-desc resolver-desc>`.
   - [source, from the secondary digest, unverified] The full shape is
     `<op:flush target-desc ; <desc:answer> | <desc:export>  resolver-desc> ; <desc:import-object> | <desc:sig-envelope>`.
   - The flow: Alice buffers after learning of shortening, sends `op:flush` to
     Bob, and Bob hands Alice's new resolver to Carol with a second `op:flush`.
   - Rule: an op:flush "MUST NOT be sent if no pipelined messages were sent".
3. **erights: embargo at vatC** (secondary digest, comment 4248843272, about
   2026-04-15; unverified). C creates the embargo promise when the deposit
   arrives, so A's messages flow to C during the window. Ridley judged the gain
   not worth the complexity.
4. **Ridley v2, "flush every peer in the chain"**, and its failure (secondary
   digest; comments 4280776681 and 4302069946, 2026-04-22 and 2026-04-29;
   unverified). v1 does not cover the fourth peer D. When the flush is
   extended along the chain, Bob may forward it to the wrong peer if `p2` has
   already shortened further.
5. **Ridley v3, "Shortener-initiated"**, 2026-04-29 (secondary digest, comment
   4302134692; unverified). Bob sends a flush to Alice's resolver `r`. Alice
   creates `(p', r')`, fulfills `r` with `p'` and replies. Bob then performs a
   normal 3PH that targets `r'`. Flushing happens on every shortening, even if
   Alice sent nothing.
   - Two transcriptions disagree. One says Alice replaces `r` "at the same
     position" in her export table. The other gives a 3-field form
     `<op:flush to-desc answer-pos resolve-me-desc>`, says `r'` is exported at a
     **new** position, and treats op:flush as an implicit `op:gc-export` of `r`.
   - The 3-field text comes from the AI-written transcription in the prior
     repository's notes, which cites comments 4344960376 and 4442041860
     (about 2026-04-29 and 2026-05-13). Neither comment could be fetched.
6. **Plenary 2026-04-14 slides** (`meeting-minutes/2026-04-14-slides.pdf`,
   slides 8-11). [source]
   - The slides show "flush(r1)" A→B and B→C, a "3PH of r1 from Bob to Carol",
     then "r1.fulfill('flush done')" C→A, and only then "p3.w()".
   - "After promise shortening, p3.w() is buffered until flushing is
     confirmed!"
   - Slide 11, "Points of Discussion": "Current proposal adds only one OCapN op
     (op:flush) used in two modes. Some might prefer two ops." / "Scenarios in
     which r1 is broken" / "Could use an op instead of r1 but means more
     complicated implementation" / "Replace 'flush done' with something
     shorter".
   - This is the Holder-initiated v1 shape, where A starts the flush.
   - Minutes: "Ridley proposes flush and flush-done messages."
   - Action item: "discuss further at implementation meetings and multiple
     implementations attempt the solution".
7. **Ridley, "downstream / caller-initiated" revival**, 2026-05-27 and
   2026-05-30 (comment 4581517252). [source]
   - "the shortener-initiated solution requires 5 messages while the
     caller-initiated solution requires 7 messages."
   - "I lean towards the caller-initiated solution because I like the idea of
     eliminating unnecessary flushes".
   - A working implementation drops "further shortening" for now (per a
     digest).
8. **zarutian, "embargo-at-the-stub"**, 2026-06-04 and 2026-06-05 (per a digest
   of the visible page).
   - Alice's redirect acknowledgement carries an embargo nonce, and Carol's stub
     holds messages until Bob's disembargo arrives: "the disembargo message
     chases after the invocation messages that Bob forwarded".
   - A timeout `burn_embargo` is suggested, at about 10x the RTT.
   - **Rejected by Ridley** (2026-06-04 and 2026-06-07): it lets a peer force
     another peer to hold large messages in memory, and "it is not wise to
     permit this". He also prefers to avoid timers.
9. **PR #277 "Add op:flush for promise shortening"** (Ridley; opened 2026-06-17;
   branch `promise-shortening`; head `054a400`; **open**). The PR description,
   per a digest of the page, says the shortener-initiated solution was favoured
   by "gibson042, kumavis, Dave, and the author". The PR closes #11 and #40.

   Commits:
   - `5baffee` (2026-06-17) "Add op:flush"
   - `d4b4290` (2026-07-15) editorial
   - `7db1e2f` (2026-08-17) "Remove inability to detect cycles"
   - `054a400` (2026-09-09) editorial

   History:
   - Closed 2026-07-22 after tsyesika found a deadlock ([source] Ridley,
     comment 5040928304: "It is possible to construct a cycle by which all of
     the included promises will wait forever").
   - Reopened 2026-08-17 ([source] comment 5319032057: "In the end I found an
     adjustment for the shortener-initiated approach that permits proper cycle
     detection").
   - tsyesika approved on 2026-08-25.
   - Kris Kowal will copy-edit and Mark Miller must do a semantic review
     (minutes, 2026-09-08 PR #290).
   - Deferred again at the November plenary (2026-11-20 minutes, PR #302:
     "Christine just suggested to punt `op:flush` for this meeting").

   **Full normative text at `054a400`**, read from `git diff 7931aa7 pr/277`:

   - Wire:
     ```
     <op:flush   to-desc             ;; <desc:export>
                 confirm-desc>       ;; <desc:import-object> | <desc:import-promise>
     ```
     "`to-desc` MUST be a `desc:export` which corresponds to a resolver on the
     remote side." "`confirm-desc` MUST be a `desc:import` representing a
     resolver on the sender's side that will receive the flush confirmation
     containing a new resolver to send the shortened promise reference."
   - Receiving: "create a new promise-resolver pair. Fulfill the target resolver
     at `to-desc` with the new promise and fulfill the remote resolver at
     `confirm-desc` with the new resolver."
   - Roles: Holder ("The peer holding a reference to a promise hosted by the
     Shortener"), Shortener ("The peer hosting a promise that wishes to pass a
     shorter promise to the Holder") and Terminator ("The peer hosting the
     promise that the Shortener will be passing to the Holder"). "It is possible
     for the Holder and the Terminator to be the same peer." "A Terminator may
     also play the role of Shortener for a yet-shorter promise".
   - Shortener:
     - "When a Shortener becomes aware that a promise it is sharing to a Holder
       has been fulfilled with a promise on another peer (which could be the
       Holder), the Shortener sends the Holder an `op:flush` message targeting
       the listener's resolver for the Shortener's promise."
     - "While waiting for a response to the `op:flush` message, the Shortener
       MUST continue to forward any promise pipelining messages received from
       the Holder to the promise being shortened."
     - "The response from the Holder will contain a reference to a new
       resolver. The Shortener proceeds to fulfill the new resolver with the
       shorter promise. If the Holder and Terminator are not the same peer, this
       will involve a Third Party Handoff."
   - The concurrency rule ("Important"), as amended by `7db1e2f`:
     > It is possible that while waiting for a response to the `op:flush` message
     > the Shortener sent to the Holder, the Shortener becomes aware of a
     > yet-shorter promise on a second Shortener by receiving its own `op:flush`
     > message. In that case the first Shortener MUST continue to forward any
     > messages from the Holder to the second Shortener until the first Shortener
     > receives the flush response from the Holder. Upon receiving the flush
     > response from the Holder, the first Shortener MUST pass the reference to
     > the second Shortener, even if it has access to an even shorter promise.
     >
     > While the first Shortener still forwards messages from the Holder to the
     > second Shortener during flushing, the first Shortener MUST still prevent
     > any other messages from being sent through to the second Shortener.

     The `5baffee` version said instead: "the Shortener MUST wait until it
     receives the yet-shorter promise and then pass *that* promise". That rule
     caused the deadlock.
   - Holder:
     - "When a Holder receives an `op:flush` message, it creates a new
       promise-resolver pair and fulfills the target resolver of the `op:flush`
       with the new promise. As the new promise is a local promise, this
       prevents any further promise pipelining messages being sent through this
       promise to the Shortener. The Holder then sends the new resolver to the
       resolver specified in the Shortener's `op:flush` message."
     - "Later, when the Shortener fulfills the new resolver with the shorter
       promise reference, any messages sent to the Holder's promise since
       receiving the `op:flush` message are promise pipelined on the shorter
       promise reference."
   - Promises section edit: "fulfilled (`fulfill`) with a value ([including
     another promise](#promise-shortening))".

   Review threads, per a digest of the PR page:
   - tsyesika, 2026-07-20, raised three issues:
     1. Answer-position promises that have no resolver are not covered. Ridley
        pointed to the #167 proposals, which always provide a resolver.
     2. The slow-link scenario (see §2.4).
     3. The deadlock.
   - davexunit, 2026-09-08: "If the Terminator and Shortener are the same peer
     then a handoff is not needed, right?" Ridley replied that in that case
     "promise shortening should not be performed over OCapN".
10. **PR #284 "OCapN Encoding" (draft)**. [source] It reserves tag `0x37` for
    `op:flush` and gives the encoding
    `0x37 || <<desc:export to-desc>> || <<confirm-desc>>`, where
    "confirm-desc is either a desc:import-object or desc:import-promise". This
    matches PR #277.
11. **Owner's own draft text** (`kumavis/ocapn` branch `claude/ocapn-op-flush-WNRFV`,
    commit `d84faf1`, 2026-05-06, generated by an agent; not submitted upstream).
    - Wire: `<op:flush target-resolver flush-done-resolver>`.
    - The receiver fulfills `r` with `p'`, replaces the export entry at the same
      position with `r'`, and invokes `flush-done-resolver`.
    - The text was later superseded by PR #277.
    - [inference] One of its justifications is wrong: "Per-connection FIFO of
      Alice↔Carol ensures that messages Alice releases from `p'` reach Carol
      after the deposit-gift". The deposit travels on B–C. The real guarantee is
      that withdraw waits for the deposit (CapTP:400).

### 3.2 Alternatives considered and why they were set aside

- **Do not shorten.**
  - [source] davexunit, ocapn#11, 2026-03-23 (per a digest), considered
    "never shorten" as an option.
  - [source] Ridley, minutes 2026-04-14: "we either need a mechanism like this
    or we need to not do promise shortening. I think promise shortening is worth
    doing."
  - [source] CW: "Shortening seems essential and not removable."
  - [source] Mark Miller (Endo meeting 2026-05-06, paraphrased): shortening is
    needed so that B may go offline.
  - [inference] Not shortening does not by itself fix Scenarios A2 and B. Those
    arise from resolving an answer to a reference on another peer, not from
    promise-to-promise shortening. Avoiding them would require B never to
    resolve A's promise to a non-B reference, so that B forwards forever. That
    is Cap'n Proto's "forward strictly to R" rule applied to every hop.
- **Cap'n Proto embargo/disembargo plus "forward strictly to R".** Cap'n Proto
  keeps the chain frozen and loses the availability benefit (`rpc.capnp:731-757`).
  zarutian's embargo variant was rejected (item 8 above).
- **E-order with wormhole op.** Too hard. [source] Minutes 2026-05-12:57; Endo
  meeting 2026-05-06.
- **Explicit ordering in user space** (`op:deliver-after`, ocapn#195, kriskowal,
  2025-09-09). Ridley (2025-09-10) suggested passing the condition as an
  argument instead. This is not a substitute for reference FIFO.
- **Holder- (caller-) initiated `op:flush`** (items 2 and 7). It can skip the
  flush when nothing was pipelined, and Alice learns if the B–C link dies. But
  Ridley reported that it is "complicated" and "harder to explain" (2026-07-22
  and 2026-08-17, per a digest), and the Shortener-initiated design was chosen.
- **Shortener-initiated without joining.**
  - Deadlock under concurrent shortenings: [source] tsyesika and Ridley in PR
    #277 (2026-07-20 to 2026-07-22). Two peers shorten to each other and each
    waits for the other's flush response.
  - Fixed by the `7db1e2f` rule.
  - kumavis (2026-06-03) argued that simultaneous shortenings "MUST be joined".

### 3.3 How the PR #277 design interacts with the rest of CapTP

Statements in this subsection are [inference] unless marked as [source].

- **Promise resolution, `fulfill` and `break`.** The flush works entirely
  through resolver objects:
  - the Holder fulfills its own resolver `R` with the local `p'`;
  - the confirmation is a `fulfill` of `confirm-desc` carrying `r'`;
  - the shorter reference arrives as a `fulfill` of `r'`.

  If the Shortener's promise breaks while a flush is outstanding, the Shortener
  should `break` `r'` once it has `r'`. That breaks `p'` and every buffered
  message's result. PR #277 does not say this explicitly, and slide 11 lists
  "Scenarios in which r1 is broken" as a discussion point.
- **`op:deliver` to promises.** Holder messages reach the Shortener either as
  `desc:answer N` (pipelining on an answer) or as `desc:export K` of an
  imported promise. Both kinds count. After the Holder has fulfilled `R` with
  `p'`, its runtime sends nothing more to `N` or `K` for that promise. Those
  sends now queue at `p'`.
- **Which resolver is the target.** It is "the listener's resolver": the
  `resolve-me-desc` of the original `op:deliver`, or the `listen-desc` of an
  `op:listen`. If the Holder provided neither, the Shortener has no one to
  notify. The Holder then keeps pipelining through the Shortener, and order is
  trivially preserved. tsyesika's point 1 is a gap in liveness or shortening,
  not in safety.
- **Third-party handoff.** The Shortener sends `deposit-gift` on S–T only after
  it receives the confirmation and after it has forwarded every Holder message
  it received earlier. The Holder's `withdraw-gift`, and its pipelined sends on
  that answer, are ordered after the deposit by CapTP:400. Under the pinned
  draft, `deposit-gift`'s Reference is an object or promise
  (`desc:import-object` or `desc:import-promise`).
- **GC ops.**
  - `r'` is a new export from the Holder. The Shortener counts it as received
    once, and once used it must eventually `op:gc-exports` it.
  - `R` has been fulfilled. The Shortener should gc `R` as it would after any
    fulfill.
  - The Holder's answer position `N` at the Shortener should be gc'd by the
    Holder with `op:gc-answers` when the Holder no longer needs it. It is still
    needed until the confirmation arrives.
  - Endo PR #3248 avoids a new export by reusing `R`'s position (section 4.2).
    The secondary transcription of Ridley v3 makes op:flush an implicit gc of
    `R`.
  - None of these choices is settled upstream.
- **Session abort.** If A–B aborts mid-flush, the draft's rule applies: "unresolved
  promises broken" (CapTP:125-128). `p'` is unresolved, so it breaks, and so do
  the results of the buffered messages. If B–C or A–C aborts during the 3PH,
  the withdraw answer breaks, and so do `p'` and the buffered messages.

---

## 4. What implementations do

### 4.1 Endo `master` (04974c806dcc8617feb3a1fc8ca3eaf20ed2d3b6, 2026-11-25; the project's pinned reference)

- **No `op:flush`.** `grep -i flush packages/ocapn` matches only comments in
  tests.
- **No shortening of unsettled promises.** In
  `packages/ocapn/src/client/ocapn.js:777-788`, `fulfillRemoteResolverWithPromise`
  calls `Promise.resolve(promise).then(val => E.sendOnly(resolveMeDesc).fulfill(val), …)`,
  so the resolver is fulfilled only with the **settled** value.
- **`wantsPartial` is not supported.** At line 817: "There is a 'wantsPartial'
  option, but we don't support it yet". Endo always sends
  `wantsPartial: false` (lines 399-402 and 1026).
- [inference] Endo `master` is therefore exposed to Scenario A2, where the
  settled value is an object on a third peer and a 3PH follows, and to Scenario
  B, where the settled value is the Holder's own object. It is not exposed to
  A1 or C.

### 4.2 Endo PR #3248, "feat(ocapn): add op:flush for safe promise shortening" (the owner's PR)

- **Status.** Draft and open, with no reviews. Author: kumavis. Branch:
  `claude/implement-ocapn-flush-iisn9`. Commits, based on `c513f1ab`:
  - `d34984ce` "wip(ocapn): op:flush" (2026-05-09)
  - `cc1b3469` "feat(eventual-send): add shortening subscription" (2026-05-10)
  - `19c0bbf2` "feat(ocapn): add promise shortening and op:flush" (2026-05-10)
- **The PR description is stale.** It describes `<op:flush N>` and
  `<op:flush-done N>`, but the head commit has no `op:flush-done` codec. The
  changeset text still mentions `op:flush-done`.
- **Feature flag.** `makeClient({ enableExperimentalFeatureFlush })`
  (`packages/ocapn/src/client/index.js`, default `false`) is threaded through to
  `makeOcapn`. The `op:flush` handler is installed only when the flag is on, and
  `sendFlush` is a no-op when it is off.
- **Wire** (`packages/ocapn/src/codecs/operations.js:203`):
  ```
  <op:flush position          ; NonNegativeInteger (a bare integer, NOT a desc:export record)
            resolve-me-desc>  ; ResolveMeDescCodec: desc:import-object | desc:import-promise
  ```
  The codec test encodes `{position: 4n, resolveMeDesc: <local object 12>}`.
- **Who sends it, and when** (`packages/ocapn/src/client/ref-kit.js:495-597`,
  `forwardLocalPromiseResolutionToRemoteResolver`):
  - The sender is the peer hosting the local promise, i.e. the Shortener. It is
    about to forward that promise's resolution to a remote resolver: the
    `resolveMeDesc` of an incoming `op:deliver`, or the resolver of an incoming
    `op:listen`.
  - With `wantsPartial`, which `op:deliver` always uses, it follows each
    shortening step through `HandledPromise.getNextPromiseValue`. The new
    eventual-send API is in `packages/eventual-send/src/handled-promise.js:180`
    and `:551`; it fires `'shortened' | 'fulfilled' | 'rejected'`.
  - If the next value `valueRequiresFlushBeforeResolution` (`ref-kit.js:196-206`),
    it calls `scheduleFlushThenResolve` (`:532-547`). That predicate is true
    exactly when the value is a non-primitive whose grant location differs from
    the session peer, i.e. a third-party handoff.
  - `scheduleFlushThenResolve` creates a local flush-done resolver, sends
    `op:flush(resolverPosition, flushDoneResolver)`, and only after the
    flush-done resolver is fulfilled sends `E.sendOnly(resolveMeDesc).fulfill(value)`.
  - `resolverPosition` is the position of the Holder's resolver in the
    Shortener's import table.
- **Receiver** (`packages/ocapn/src/client/ocapn.js:990-1032`, the Holder):
  - The slot is `o+position`, a local object export. If it is already flushed
    or absent, the handler throws.
  - `makeFlushKit` creates `p'` and `r'` (`ref-kit.js:462`).
  - `oldResolver.fulfill(pPrime)` at line 1017.
  - `ocapnTable.replaceExportValue(slot, rPrime)` at line 1019. This new helper
    in `packages/ocapn/src/captp/pairwise.js:181` keeps the refcount and swaps
    the value **in place, at the same position**.
  - The position is recorded in `flushedResolverPositions` and cleared when
    `p'` settles or the session ends.
  - Acknowledgement: `E.sendOnly(resolveMeDesc).fulfill()` at line 1031. On the
    wire this is an `op:deliver` to the flush-done resolver with args
    `['fulfill]`, **without the single argument CapTP:170-173 requires** for
    `fulfill`. [inference] This deviates from the draft.
- **State machine** [inference, from the code]:
  - Shortener side: per resolver, states are idle → awaiting flush-done → (on
    ack) the resolution has been sent to the same position, which now holds
    `r'`. Failure of the flush-done resolver is only logged.
  - Holder side: per export position, states are unflushed → flushed (`p'`
    pending) → `p'` settled. A second op:flush on a flushed position throws.
- **Tests.**
  - `packages/ocapn/test/flush.test.js` (495 lines) checks **whether**
    `sendFlush` is called for each combination of delivery path, listen mode
    and value kind.
  - `packages/ocapn/test/pipeline.test.js:692`, "four-node promise chain emits
    op:flush on third-party relay hops (experimental)", checks that op:flush
    appears in the C→B and B→A transcripts.
  - No test asserts delivery **order** under the race.
- **Gaps** [inference]:
  - It does not flush in Scenario B. The predicate is false when the grant
    location is the peer, as in the tests "does not sendFlush for peer handoff
    target".
  - It has no concurrent-shortening rule like PR #277's.
  - Its wire shape is incompatible with PR #277: a bare integer instead of a
    `desc:export`, an in-place swap instead of returning `r'`, and an ack with
    no value.
  - kumavis noted on the PR (2026-05-11) that "`getInfoForVal` will put
    un-exported objects in the export table".

### 4.3 Other Endo branches and PRs (experimental, agent-generated, all unmerged)

- **endojs/endo#3249** (open; branch `claude/ocapn-flush-veil-proof`; head
  `7d229a78`, 2026-05-09). Commit `6df04363` adds two separate ops:
  - `<op:flush position>` and `<op:flush-done position>`, each with a single
    integer field (`operations.js` in that PR; handlers at `ocapn.js:976-1027`).
  - The op:flush receiver swaps an **exported promise** (`p+position`) for a
    fresh promise and replies `op:flush-done`.
  - The PR adds a Lean 4 + Veil safety proof (`packages/ocapn/proofs/veil/`) of
    "phase1 m₁ ∧ phase2 m₂ ∧ processed m₂ → processed m₁" for a 3-party model
    and a sequential 4-party model. It does **not** cover concurrent flushes at
    adjacent intermediaries (per its README).
  - The roles are inverted compared with PR #277: the promise exporter swaps.
- **endojs/endo#3250** (open): an `ocapn-simulator` playground, also
  `kumavis/ocapn#7`.
- **Branch `claude/implement-ocapn-flush-2Nc0l`** (`b9e11f58`, 2026-05-08).
  `<op:flush to resolve-me-desc>`, where `to` is a remote promise: "After the
  receiver has processed every earlier message on the same reference in receive
  order, it invokes run(target) on the shortener". This is an E-style sentinel.
- **Branch `claude/implement-embargo-methods-VUrVL`**, three commits:
  - `66df1c6b` (2026-05-08): Cap'n Proto-style `op:disembargo` with
    sender/receiver loopback.
  - `1e071796`: level-3 accept/provide disembargo for 3PH.
  - `893933ac` (2026-06-20): a "Tribble 4-way rule defensive forwarder". Its
    commit message notes: "In OCapN's *current* protocol the wrap is a no-op in
    practice: `deposit-gift` validates `passStyle === 'remotable'`".

### 4.4 Goblins

- The current Goblins repository (codeberg.org/spritely/goblins) is
  **unreachable** from this session: the CONNECT tunnel was refused, and the host
  needs to be allowed in the network settings. The project's decision record
  names Goblins commits `d42d3a4` and `2771da6`; neither could be inspected.
- The reachable mirror is `gitlab.com/spritely/guile-goblins` at `e15b86f`
  (2025-03-10). It contains **no flush or embargo**.
  - On resolution to another promise, `goblins/core.scm:1388-1404` immediately
    sends `'fulfill resolve-to-val` to every listener with `wants-partial?`
    (shortening notification). It re-listens on the new promise and gives
    non-partial listeners nothing until settlement.
  - `goblins/ocapn/captp.scm:593-601` accepts `op:listen` with `wants-partial?`.
  - [inference] As of that mirror, Goblins shortens with no ordering
    synchronisation. This is consistent with Ridley's report on ocapn#11
    (2026-03-11, per a digest) that cwebber "believes promise shortening is
    already supported" but that "z() is not guaranteed to arrive before w()".
- [source] Minutes 2026-04-14. David: "I propose we discuss further at
  implementation meetings and multiple implementations attempt the solution";
  "I don't know when we can implement this...". There is no evidence of a
  Goblins implementation.

### 4.5 Others

- [source] Minutes 2026-06-09 (danc): "4-5 implementations". Ridley maintains a
  Dart implementation (minutes 2026-04-14 attendees), and on 2026-05-30 he
  reported "a working implementation" of his designs (per a digest of #11).
  That source was not located.
- The Python `ocapn-test-suite` at `31f0b80` has no flush test.
  [inference] This follows from the pinned divergences note (spec item 36) and
  a quick grep.

---

## 5. Open questions and disagreements

1. **Statement of the guarantee.** PR #281 is approved in principle but not
   merged, and Kris Kowal's review is pending. Its wording, "Messages sent from
   one peer to a particular object or promise on another peer", is
   per-(peer, reference). Mark Miller's wording is per-(vat, reference),
   "references including promises". They agree in substance. Neither says what
   happens on partition or break; E's "fail-stop" qualifier is absent.
2. **Which resolutions need a flush.**
   - PR #277: "fulfilled with a promise on another peer (which could be the
     Holder)".
   - Ridley's open question (2026-07-10): objects on another peer too?
   - Endo #3248: any third-party grant, but not the Holder itself.
   - E and Cap'n Proto: any non-fresh, non-same-connection reference.
   - [inference] Scenarios A2 and B show the PR #277 trigger is too narrow
     unless shortening is redefined to include object resolutions.
3. **Who initiates.** Shortener-initiated (PR #277, Endo #3248) or
   Holder/caller-initiated (Ridley v1, the slides, Ridley's 2026-05-30 lean).
   The group currently favours Shortener-initiated.
4. **Always flush, or skip.**
   - The Shortener cannot know whether Holder messages are in flight, so it
     flushes on every shortening.
   - The Holder-initiated design can skip the flush when the Holder never
     pipelined, which is E's `isFresh`.
   - Cost per the secondary digest: 2 extra messages and 1 extra A–B RTT, in
     series with the 3PH.
5. **Ack form.** One of:
   - return a new resolver `r'` through `confirm-desc` (PR #277);
   - swap in place and ack with an empty `fulfill` (Endo #3248);
   - a separate `op:flush-done` op (Endo #3249, slides "two ops");
   - an answer position plus resolve-me (Ridley v3, unverified).

   Slide 11 lists the one-op versus two-op question explicitly.
6. **`to-desc` encoding.** `desc:export` record (PR #277, PR #284) or bare
   integer (Endo #3248).
7. **Concurrent and multi-hop shortening.**
   - PR #277's rule: keep forwarding to the second Shortener, then pass the
     second Shortener's reference "even if it has access to an even shorter
     promise", and block other traffic.
   - It has not been semantically reviewed by Mark Miller.
   - kumavis argued that simultaneous shortenings "MUST be joined".
   - The Endo #3249 proof explicitly excludes this case.
   - [inference] This is the part most in need of model checking.
8. **Answer positions with no resolver.** tsyesika's point. Post-pin PR #294
   (merged 2026-10-13, after the pin) adds `listen-mode` to `op:deliver` and
   `op:listen`, and requires an `op:listen` when a message carries promises in
   its args. At the pin, this case falls back to no shortening.
9. **GC of `R` and `r'`, and buffer bounds.**
   - Is op:flush an implicit gc of `R`?
   - `p'` buffers without bound during the flush and 3PH window. This was noted
     in the secondary digest. No proposal addresses backpressure, and the
     2024-11-12 minutes say "we must not mitigate this problem by dropping or
     reordering messages".
10. **Failure semantics mid-flush** (slide 11: "Scenarios in which r1 is
    broken"). PR #277 gives no text.
11. **Where the buffer lives.** At the Holder (PR #277), or at the Terminator
    (erights' alternative, zarutian's embargo). The rejected alternatives move
    it to the Terminator for better pipelining.
12. **Process.** PR #277 was deferred at the November 2026 plenary. Christine
    wants to "go through it and also ask questions in the implementers
    meetings". Jessica asked that it be prioritised for December. Issue #301
    (December 2026 meeting) cross-references it.

---

## 6. [recommendation] A minimal `op:flush` for this project

This section is a recommendation, not upstream consensus. Each numbered item is
a decision for the spec owner. **(I)** marks decisions that affect
interoperability with other implementations' wire behaviour. **(L)** marks
decisions that are local to this project.

Baseline: this project currently decides "guarantee only per-session FIFO
delivery order. Do not implement flush" (`spec/upstream-divergences.md`, item
36) and treats "a promise on a third peer" as a GAP. No implementation at the
pinned draft emits or accepts `op:flush`: neither Endo `master` nor the
reachable Goblins mirror does. Any `op:flush` is therefore an **extension** of
the pinned draft.

Recommended shape: follow PR #277 as closely as possible, because it is the
text most likely to be standardised, and add only what Scenarios A2 and B
require.

1. **Wire shape (I).** Adopt PR #277:
   `<op:flush to-desc confirm-desc>`, where `to-desc` is a `desc:export` of
   the Holder's resolver and `confirm-desc` is `desc:import-object` or
   `desc:import-promise`. Two fields, both descriptors, with no answer position.
   - The alternative is Endo #3248's `<op:flush <integer> <resolve-me>>`, with
     an in-place swap and an empty `fulfill` ack. It is not wire-compatible with
     PR #277. To interoperate with that branch, the owner would have to accept
     its shape, and its ack violates CapTP:170-173.
2. **Gating (I).** The pinned draft has no version or feature negotiation (the
   `captp-version` string is "1.0").
   - Recommended: **always decode and handle** an incoming `op:flush`, and
     **only emit** it when it is enabled per session by configuration. Endo
     #3248 also defaults to off.
   - [inference] A peer that does not know `op:flush` will treat it as an
     unknown op, and this project's decoder currently rejects unknown labels.
     An unconditional emitter would therefore break sessions with Endo
     `master` and Goblins.
3. **Ordering guarantee to state (L, but changes the claims made to users).**
   - Option (a): state end-to-end reference FIFO as in §1.4, and make it hold
     only when flush is enabled on every session along the path.
   - Option (b): keep the per-session FIFO claim and document Scenarios A and B
     as known reorderings.
   - Recommended: (b) as the default, and (a) as the claim for an all-flush
     deployment.
4. **Trigger: which resolutions require a flush (I).** Recommended: the
   Shortener flushes before it `fulfill`s a Holder's resolver with a
   **reference** (object or promise) that the Holder will reach by a path other
   than the Holder–Shortener session. That covers:
   - (i) a reference hosted by a third peer, which needs a 3PH (Scenarios A1
     and A2);
   - (ii) a reference hosted by the Holder (Scenario B).

   No flush is needed for:
   - a reference hosted by the Shortener itself (E's `sameConnection`);
   - a promise that resolves to another promise on the Shortener (local
     forwarding);
   - pass-by-copy values and errors (`break`).

   PR #277 says only "a promise on another peer". Extending the trigger to
   objects follows Ridley's open question and E/Cap'n Proto, and may diverge
   from whatever upstream finally adopts. Flag it upstream.
5. **Always flush (L/I).** Recommended: always, as in PR #277. The Shortener
   cannot observe in-flight Holder traffic. Skipping is a Holder-initiated
   optimisation and is out of scope.
6. **Holder behaviour (I).**
   - On `op:flush`, look up `to-desc`. It must be a resolver that this peer
     exported to this session and that is still unresolved.
   - Create `(p', r')`. Fulfill the resolver with `p'`, so later sends on the
     original promise queue locally at `p'`. Export `r'` and send
     `op:deliver <confirm-desc> ['fulfill <desc:import-object r'>] false false`.
   - If `to-desc` does not name such a resolver, `break` `confirm-desc` with an
     error. Do not abort the session.
   - Decision for the owner: **break or abort** on a bad `to-desc`. PR #277 is
     silent on this.
7. **Shortener behaviour (I).**
   - From the moment it decides to resolve until it sends the final `fulfill`,
     keep forwarding the Holder's pipelined messages to the new target in
     arrival order.
   - On receiving `r'`, if the target is on a third peer, first send
     `deposit-gift` on the Shortener–Terminator session, after every forwarded
     message. Then `fulfill` `r'` with the `desc:handoff-give`.
   - If the target is on the Holder, `fulfill` `r'` with the Holder's
     `desc:export`.
   - If the Shortener's promise breaks first, `break` `r'`.
8. **Concurrent shortening (I).** Adopt PR #277's `7db1e2f` rule verbatim, or
   ship a first version that **does not shorten further while a flush is
   outstanding**. The second option is weaker on availability, but it is the
   Cap'n Proto "forward strictly to R" fallback. The second option is the
   recommended starting point, and PR #277's rule should be adopted only after
   it has been model-checked.
9. **GC (I).**
   - `r'` is an ordinary new export, so its refcount follows the normal rules.
   - The Shortener releases `R` with `op:gc-exports` after its final use, which
     is the `op:flush` itself.
   - Do **not** make op:flush an implicit gc. PR #277 does not, and an implicit
     gc would change refcount semantics.
   - The Holder may `op:gc-answers` the old answer position only after it has
     received the final `fulfill` of `r'`.
10. **Failure (I/L).**
    - If the session aborts, `p'` breaks under the existing abort rule.
    - If the 3PH fails, `r'` breaks, which breaks `p'`.
    - The draft's existing rule covers the results of buffered messages: they
      break when the promise they were sent to breaks.
11. **No `op:flush-done` op and no timers (I).** Use resolver invocation, as in
    PR #277, so that only one new op exists. Do not use embargo timeouts; Ridley
    rejected them.
12. **Model-checking targets (L).** Check the property of §1.4 on:
    - Scenario B (2 peers);
    - Scenarios A1 and A2 (3 peers, with deposit and withdraw in either order);
    - Scenario C (4 peers, concurrent shortenings);
    - deadlock-freedom for the mutual-shortening cycle tsyesika found.

    Run each model both without flush, where a violation is expected, and with
    flush. Compare the counterexamples against §2.

---

## 7. Sources reached and not reached

**Reached:**

- `ocapn/ocapn` clone: all commits, minutes up to 2026-10-13, and PR heads
  fetched with `refs/pull/*/head`. These include PR #277 (`054a400`), PR #281
  (`6152f0a`), PR #284 (`2937f92`) and PR #302 (the November 2026 minutes).
- Slides `meeting-minutes/2026-04-14-slides.pdf`.
- GitHub HTML pages of ocapn#11 (visible part), #40, #195, PR #277, PR #281 and
  endojs/endo#3248, through a web fetch that summarises. Quotes taken through
  it were checked as far as possible against git content.
- `gh` search API results, from which issue and PR titles, states and dates
  come.
- endojs/endo `master` (`04974c8`), PR heads #3248, #3249, #3250 and #3213, and
  branches `claude/implement-ocapn-flush-2Nc0l` and
  `claude/implement-embargo-methods-VUrVL`.
- Cap'n Proto `rpc.capnp` at `v1.0.2`.
- e-on-java `DelayedRedirector.java` at `a0b3b599`.
- guile-goblins GitLab mirror at `e15b86f`.
- The Markdown extraction of Miller's thesis and an Endo meeting transcript.
  Both are copies in `kumavis/ocapn`, the owner's fork, not originals.

**Not reached:**

- The 44 collapsed ocapn#11 comments (2026-03-23 to 2026-05-27), including
  Ridley's v2 and v3 proposals and erights' vatC-embargo comment. These are
  known only through an unverified AI-written digest.
- GitHub REST API for `ocapn/ocapn` (refused: repository not enabled for this
  session).
- Inline review comments on PR #277, beyond the page digest.
- codeberg.org (current Goblins).
- erights.org (E-order pages, thesis PDF).
- Ridley's Dart implementation.
- Issue #236 and the issue #209 implementer notes (not read).
