> **Agents writing the new TLA+ model must not read this file.** It is a
> post-mortem of the owner's earlier attempt, meant for the project coordinator
> only. Its job is to keep the second attempt uninfluenced by the first one's
> structure. Protocol facts belong in `op-flush.md`.

# Post-mortem: kumavis/ocapn-tla-plus

Written 2026-11-27 from a clone of https://github.com/kumavis/ocapn-tla-plus,
read at two refs:

- `main` at `2b95aa0`: 10 commits, 2026-05-23 to 2026-05-28, all by kumavis.
- The unmerged branch `origin/claude/intelligent-ritchie-vPkV5` at `4ad55bc`:
  53 commits up to 2026-06-04. 35 are authored "Claude" and 18 "kumavis",
  and the "kumavis" commits carry Claude co-author trailers. 25 commits landed
  on 2026-06-01 alone. A commit message ("address Copilot review on PR #1")
  shows the branch is PR #1.

I did not run TLC: there is no `tla2tools.jar` in this environment. The
"expected outcome" tables quoted below are the repo's own claims.

## 1. What it modelled

- **The question.** Whether *one sender's* messages on *one reference* reach
  the terminal object in send order. The README calls this an invariant
  "under a small fixed surface (one sender, one reference)", and it collapses
  to "the seq numbers in `delivered` are strictly increasing". The property is
  checked under several *routing policies*:
  - `NoPromiseResolution`
  - `NaivePromiseResolution` (and `ShorteningUnsafe`, later found to be "a
    byte-for-byte alias" and deleted)
  - `EJavaFlush`, a model of e-on-java's `DelayedRedirector`
  - `OpFlushProtocol`, "Ridley proposal, ocapn#11"
- **Topology.** A pinned *linear chain*,
  `HeadPeer -> p_1@host[1] -> … -> p_{N-1}@host[N-1] -> T@host[N]`, given by a
  `host` array. A few hand-built topologies exist: TribbleFourWay,
  TerminalHandoff and ConcurrentHandoffs.
- **Abstraction level.** A hybrid. It is neither the OCapN wire protocol nor
  an abstract ordering protocol:
  - *Reference taxonomy.* Per-peer `vats[p].refs[r]` entries are
    `LocalTarget | RemoteTarget | LocalPromise | RemotePromise`, with routing
    fields (`queue`, `listeners`, `resolution`, `localResolution`, `embargo`,
    `pending`, `fresh`, `flushPending`, `flushPhase`, …).
  - *Global refIds.* "RefIds are globally shared integers: refId `i` names the
    same logical capability on every peer". The README says per-peer import and
    export tables are "a mechanical change and is out of scope".
  - *Invented wire ops.* The repo's own list (`notes/flush-protocols.md` §5)
    includes `op:resolve(targetRefId, value)`, `op:listen(subscriber, refId)`,
    `op:deposit-gift`, `op:withdraw-gift` (as ops), `op:flush(refId)`,
    `op:flush-ack`, `op:e-flush-probe` and `op:e-flush-probe-ack`. None of these
    exist in the pinned CapTP draft:
    - The draft resolves promises by `op:deliver … ['fulfill v]` to a resolver
      **object**.
    - It deposits and withdraws gifts through the bootstrap object.
    - It has no flush ack or probe ops.
  - *Simplified descriptors.* Descriptors are `desc:import-target`,
    `desc:export-target`, `desc:import-promise`, `desc:export-promise` and a
    simplified `desc:handoff-give`. `desc:answer` and answer positions are not
    modelled. Envelope authentication is "out of scope".
- **Invariants.**
  - The ordering invariant, plus `NoMessageLost`, `PairingInvariant`,
    `GiftOneShot`, `GiftHasOneRecipient`, a wire-descriptor contract and
    `TypeOK`.
  - One liveness property, `EventualDelivery_MC`, in some configs.
  - **All 41 `.cfg` files on the branch set `CHECK_DEADLOCK FALSE`.**
- **Bounds.** Typically `NumMessages` = 1–3 and chains of 2–4 parties. `§4.5`
  of `notes/path-changes.md` admits one pass was **vacuous**:
  `MC_EJavaFlush_3Party_PromiseShorten` "previously declared `NumMessages = 1`
  and passed — but a single delivery has no FIFO surface to test". With 2
  messages it violates.

## 2. How it was structured

- **On `main`:**
  - `lib/References.tla`, `lib/Network.tla` and `lib/PeerState.tla` hold the
    state.
  - One 2,282-line `spec/PromiseResolution.tla` holds every policy behind a
    `RoutingPolicy` constant.
  - `models/MC_*.tla` and `.cfg` hold the scenarios, and `tests/Unit_*.tla`
    holds the "unit" MCs.
- **On the branch:**
  - The spec was split into `spec/Core.tla` (2,134 lines) and
    `protocols/<Policy>.tla` plus helpers. The MCs `INSTANCE` a policy module.
  - Behaviour is selected through **13 boolean policy hooks** consulted inside
    Core: `PolicyInstallNowOnResolve`, `PolicyRouteHoldsOnEmbargo`,
    `PolicyResolverInitiatedFlush`, `PolicyEmitsPromiseShortenNotify`,
    `PolicyShortens3PartyAnywhere`, `PolicyClearsChainBinderOnInstall`,
    `PolicyChainEmbargoOnHandoffGive` and others.
  - MC feature flags (`EnableHandoff`, `EnableShorten`, `EnableRepropagate`,
    `EnableDynamicListen`, …) switch Core actions on and off.
- **Test runner.** `scripts/run-tests.sh` runs every MC and compares the
  outcome (`pass` or `violation`) with a hard-coded table. On the branch, 35
  entries include 12 expected violations. CI was added in `072351a`.
- **Notes.**
  - `notes/flush-protocols.md` is the wire reference, about 1,100 lines on the
    branch.
  - `notes/path-changes.md` holds terminology and future work.
  - `notes/locality-contract.md` lists which variables each actor may read and
    write, with a reviewer checklist. It was added after implausible actions
    were found.
  - `notes/counterexample-naive-promise-resolution.txt`.
- **Related repos.**
  - `kumavis/ocapn`, branch `claude/ocapn-message-ordering-WNRFV`: an AI-written
    issue-#11 digest, the thesis extraction, reference copies, and a smaller
    earlier TLA+ sketch, "notes/tla: TLA+ model of two-party promise shortening
    race", commit `1383fad`, 2026-05-24.
  - `kumavis/ocapn`, branch `claude/ocapn-op-flush-WNRFV`: draft spec text.
  - endojs/endo#3248 (implementation), #3249 (Lean/Veil proof) and #3250
    (simulator).

## 3. The space-time graph rendering

- **Producer.** `scripts/trace_to_mermaid.py`, 991 lines of Python with no
  dependencies. `scripts/run-tests.sh --debug <MC>` drives it.
- **Inputs.**
  1. TLC's textual counterexample dump. The run uses
     `models/<MC>_Debug.cfg`, which sets `DebugTrace = TRUE` and
     `SPECIFICATION SpecDebug` so that TLC prints the trace.
  2. A `lastAction` state variable. Every action writes a structured "Mark"
     record into it: actors, action name and fields. The renderer reads it
     from each state.
- **How it works.**
  - It walks the consecutive `State N:` blocks.
  - It diffs the `channels[from][to]` sequences between states to detect FIFO
    **enqueue** and **dequeue** events.
  - It matches sends to receives per channel in FIFO order.
  - It weaves in the `lastAction` notes.
- **Outputs**, all under `.tlc-logs/`:
  - `<MC>.trace.md`: a Mermaid `sequenceDiagram`. Each arrow is tagged
    `[s_send → s_recv]` with TLC step numbers, and per-step dequeue notes and a
    chain path summary appear at the top.
  - `<MC>.trace.svg`: a Lamport-style space-time diagram. Peers are vertical
    lines and messages are diagonal send→receive arrows. The slope encodes how
    many TLC steps a message was in flight. Colours are per op kind (deliver,
    resolve, flush, listen, gift), and dashed arrows were still in flight at
    the end of the trace.
  - `<MC>.debug.log`: the raw TLC output.
- **Why it helped** (the owner says it was very helpful).
  - TLC's breadth-first counterexamples are hard to read as text.
  - The diagonal arrows make the defining feature of a reorder visible at a
    glance: an older message's arrow crossing a younger one's at the
    destination.
  - The repo's own caveat: "TLC breadth-first order is not wall-clock order".
- **Lessons for reuse** (rebuild it rather than reuse the code; see §6):
  - The renderer depends on the channel variable being a map of sequences.
  - It depends on every action recording a structured `lastAction`.
  - It reconstructs events by diffing states. Recording events explicitly in
    the model would avoid that.

## 4. Failure cases it detected

These are the repo's claims. The final expected outcomes on the branch
(`scripts/run-tests.sh`) are:

| Outcome | Models |
|---|---|
| Violation | `MC_NaivePromiseResolution_{2Party,2Party_PromiseShorten,3Party,4Party}` |
| Violation | `MC_EJavaFlush_3Party_PromiseShorten` |
| Violation | `MC_EJavaFlush_TribbleFourWay` |
| Violation | `MC_OpFlushProtocol_4Party` |
| Violation | `MC_TerminalHandoff_WithForwarder` |
| Pass | `MC_EJavaFlush_4Party` |
| Pass | `MC_OpFlushProtocol_{2Party,3Party}_PromiseShorten` |
| Pass | `MC_OpFlushProtocol_TribbleFourWay` |
| Pass | handoff and subscribe sanity models |

Notable traces described in the notes:

1. **Naive 2-party bounce-back.** The promise resolves to a target on the
   sender's own vat. A later send is delivered locally while an earlier one is
   still travelling A→B→A. Described in
   `notes/counterexample-naive-promise-resolution.txt`.
2. **3-chain "outbox-empty" witness** (`notes/flush-protocols.md` §10.3, main).
   An embargo lifted because the peer's own outbox looked empty still
   reorders: a message has left vatB's outbox but is still on vatC→vatD. This
   finding led to the locality contract.
3. **The "faithful Ridley" rewrite** (`notes/path-changes.md` §4.7, commits
   around `ed4d879` and `7416472`). When the policy was rewritten to follow
   Ridley's three-field Shortener-pull draft "verbatim", all four chain-shaped
   models flipped from pass to **violation**. The shortest trace "never fires"
   the flush: the violation comes from Core's eager `op:resolve` push to
   listeners and the listener's immediate install. That behaviour is the
   model's own, not Ridley's.
4. **The "broader trigger" redesign** (branch §9.1). Flush is fired by the
   resolver before any resolution to a remote value. Making 2- and 3-party pass
   needed several extra pieces:
   - atomic queue drains, inside the resolve action and in the install
     branch;
   - listener embargo, later re-expressed as an unresolved "binder" promise;
   - a gate on re-propagation.
5. **`MC_OpFlushProtocol_4Party` still violates.** The last commit (`4ad55bc`)
   calls it "a cross-channel convergence race … per-session FIFO can't order
   across them". Three resolver/listener tweaks were prototyped and rejected:
   - defer install and drain until the flush ack;
   - defer only the notification;
   - notify with the deeper resolution.

   The conclusion: "closing it needs an end-to-end / terminal-confirmed
   barrier, not a resolver-side resolution choice."
6. **Tribble four-way.**
   - `EJavaFlush` violates, which the repo calls a "faithful DelayedRedirector
     limitation".
   - `OpFlushProtocol` passes only after a one-conjunct gate on re-propagation.
     It was first noted as a violation in `c14677f`, then flipped by `40fd4c4`.
   - That pass is on a three-peer "co-terminal" topology, not four distinct
     vats.
7. **`MC_TerminalHandoff_WithForwarder`** violates. A pre-redirect pipelined
   message races post-handoff direct sends. This is the plain 3PH race, and no
   flush policy is applied to it.
8. One idea surfaced in ocapn#11 and is attributed there to "a TLA+ trace":
   kumavis's comment of 2026-06-03 argues that simultaneous shortenings "MUST be
   joined".

## 5. Why "the implementation could not be made to match the specified behaviour"

My reading of the evidence follows. I take "the specified behaviour" to mean the
ordering guarantee plus the proposed `op:flush` design, and "the
implementation" to mean the TLA+ spec of the peers.

1. **The model's base protocol was not OCapN, so a faithful overlay was
   impossible.** Core invents `op:resolve`, push-style listener notification,
   global refIds and op-level gift deposit and withdraw. Ridley's design is
   built from resolver objects:
   - fulfill the Holder's resolver with a fresh local promise;
   - return `r'`;
   - fulfill `r'`.

   Those mechanics need resolver objects, import and export positions and
   `desc:answer`, and Core models none of them. The repo says so itself
   (`ed4d879`, flush-protocols §9.1): "the message is fundamentally a different
   message: same name, inverted direction, no resolver minting, no implicit GC.
   Reading `OpFlushProtocol` test results as evidence about Ridley's actual
   proposal is unsound". When the overlay was made faithful (§4 item 3), the
   violations came from Core's own eager-install behaviour, not from the flush
   design. The model could not tell protocol bugs apart from artefacts of its
   own base semantics.
2. **The verified protocol drifted away from every upstream proposal.** To make
   the models pass, the agent added mechanisms that no proposal contains:
   - a resolver-pushed flush with `op:flush-ack`;
   - an end-to-end `op:e-flush-probe` and its ack;
   - an atomic drain of the resolver queue in the same step as the flush
     emission;
   - a listener "binder" promise;
   - a re-propagation gate.

   Each fix closed one counterexample and exposed the next. The README on
   `main` still claims `OpFlushProtocol` "holds for linear chains". The branch
   ends with the linear 4-party chain violating. The result validates neither
   PR #277 nor Endo #3248.
3. **Shared Core and policy hooks coupled every protocol to every other.** With
   13 `Policy*` hooks inside one 2,000-line Core, a change made for one policy
   altered the others. For example, `fireOpResolveNow`'s gate included
   `OpFlushProtocol`, and that is the line §4.7 blames. The atomic-drain fix had
   to be gated per policy "so EJavaFlush/Naive/NoPromise are untouched". The
   expected-outcome table flipped repeatedly: `78cd52c`, `c14677f`, `40fd4c4`,
   `8dfbc8a`.
4. **Large atomic steps hid implementability questions.**
   - The fixes depend on several things happening in one TLA+ step: draining a
     queue "atomically with the flush emission", setting an embargo **and**
     enqueuing an ack, and resolving a binder and draining its queue.
   - The locality contract was a retroactive attempt to rule out unimplementable
     actions. It covers reads and writes, not atomicity granularity. Whether a
     real vat (an event loop with turns) can do these things atomically was
     never modelled.
5. **The tests checked the model against itself, not against a specification.**
   - `run-tests.sh` asserts the *current* outcome of each MC, including 12
     expected violations. Unit MCs are declared "violation expected" when they
     witness a mechanism.
   - Nothing states the intended behaviour of each scenario independently. When
     the model changed, the table was edited to match (for example `78cd52c`,
     "update expected outcomes … (now pass)").
6. **Deadlocks were invisible.** Every config disables deadlock checking. The
   real defect found upstream in PR #277, tsyesika's mutual-shortening cycle
   (July 2026), is exactly the kind of bug that `CHECK_DEADLOCK` or a liveness
   property catches. The repo could not have found it.
7. **The bounds were too small, and the scenarios were pinned by hand.**
   - Single sender, single reference, 1–3 messages, pinned topologies.
   - At least one pass was vacuous (`NumMessages = 1`).
   - "Multi-sender FIFO MCs" and "Flush protocols under handoff" are listed as
     deferred.
8. **Fast agent churn without a frozen target.** About 50 commits in under two
   weeks, mostly agent-written, renamed models ("NChain" to "N-party"),
   rewrote policies, and repeatedly left the docs stale. The Copilot review
   comments in `0e02700` are "all stale docs/comments after the implementation
   evolved past the Ridley 3-field draft". The upstream design kept moving at
   the same time:
   - Ridley v1 (Holder-initiated) → v3 (Shortener-initiated) → caller-initiated
     → PR #277 (2026-06-17) → the deadlock and its fix (2026-07/08).
   - The model was chasing a three-field transcription of an issue comment that
     the published PR no longer uses.

## 6. Lessons for a second attempt

1. **Model the pinned draft's actual mechanics first, with no ordering fix.**
   - Resolvers are objects. `fulfill` and `break` travel as `op:deliver` to
     them.
   - Answer positions (`desc:answer`) and per-session import and export
     positions are modelled. At minimum, keep a per-session mapping so that
     "the same reference" is defined by the sender's application, not by a
     global id.
   - 3PH goes through the bootstrap `deposit-gift` and `withdraw-gift`, and the
     withdraw waits for the deposit.

   Then reproduce Scenarios A and B of `op-flush.md` §2 as **expected
   violations** before adding any flush.
2. **Write the property from the guarantee text, not from the model.** Use
   per-(sending vat, application reference) FIFO at the terminal object. Allow
   multiple senders and references, so that the property is not trivially
   about one sequence.
3. **Model one candidate protocol at a time, as a separate spec.** Each
   proposal (PR #277, Endo #3248) gets its own spec built on a shared model of
   the **pinned draft**. There are no policy-hook flags inside one core. A
   proposal change must not be able to change baseline semantics.
4. **Fix the target text before modelling.** Pin a commit of PR #277, or of the
   owner's chosen design, and model that text. Track deviations in a list, and
   do not add compensating mechanisms silently. If the text is insufficient,
   record the counterexample and stop.
5. **Keep TLC steps at turn granularity.** One step should be one message
   receipt or one vat turn. Make atomicity assumptions explicit and argue that
   each one is implementable.
6. **Check deadlock and liveness.** Enable deadlock checking or state liveness
   under weak fairness. Include the mutual-shortening cycle and Scenario C with
   concurrent shortenings among four distinct vats.
7. **Guard against vacuous passes.** Require at least two messages per sender
   on the reference, plus a reachability check that each model actually
   exercises the shortening path. TLC can do this with a "witness" property
   that is expected to be violated.
8. **Rebuild the space-time rendering.** It was the most useful artefact. In
   the new model, record send and receive events explicitly in a history
   variable instead of diffing channel states. Render each counterexample as a
   Lamport diagram with ops coloured by kind. Show the application reference
   each message was sent on, so a reorder shows up as a crossing on that
   reference.
9. **Have a human review each counterexample before the model changes.** Every
   flip of the expected-outcome table should be justified in a note that cites
   the scenario it corresponds to.
