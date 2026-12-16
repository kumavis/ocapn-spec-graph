# Handoff

Rewritten 2026-12-06 at the end of the second session (2026-12-01 to 12-06),
for whoever picks this up next, agent or person. It replaces the handoff of
2026-11-27 (in git at `77614d6`). Read this, then `workflow/README.md` (the
method), `workflow/WRITING-SPECS.md` (how spec text is written) and
`reports/Spec graph precedents and recommendations.md`.

Provenance: facts marked **[session]** come from the coordinating agent's
session (what the owner said, what is running) and are not in the repository.
Everything else was checked against the repository at `404af80`. The writer of
this document ran only `npm run spec:status` in `ocapn/`, fetched the site and
read files and history; test counts are those the coordinator recorded in
commit messages.

## 0. Update of 2026-12-08: the runtime is built, compared with the model, and carries the owner's rulings (read this first)

Sections 1 to 9 below were written on 2026-12-06 and are not yet rewritten.
Where they disagree with this section, this section is right.

**What changed on 2026-12-07.** The workflow protocol gained "Running a
project" (`workflow/README.md`): project before method, evidence in
proportion to risk, an outside measure of progress, a session report. The
owner chose the node's concurrent-shortening rule for the model ("lets try
the "default" in TLA+"); `ordering` was regenerated and locked (622 checks).
The PR #277 ordering failure was reproduced on two to five vats, a
replacement text was proposed (`ocapn/research/pr277-proposal/`), and
diagrams drawn (`ocapn/research/diagrams/`). Nothing was posted upstream.

**What the owner said on 2026-12-08 [session].**
- "i meant a diff between the typescript implementation and the TLA+
  implementation. but yeah girl you go to make progress on the ocapn
  implementation instead of rabbit holing on the mutation tests." So: build
  the runtime; no more evidence for finished units until behaviour exists.
- "push to main": `main` was fast-forwarded to `5676266`. That was one
  push; later work is on `claude/tender-noether-okosm9` only.
- Asked for the twenty open decisions "in STE" (Simplified Technical
  English) with recommendations, then ruled on all twenty. The rulings are
  quoted in the commit message of `9b72beb`. Those that changed behaviour:
  5 "a session should never progress beyond an established session and
  then be rescinded for crossed hellos. Once established others should
  rescind. Cant queue on a handshake but can queue on a full session
  establishment."; 9 "Message is ok, but not stack"; 12 "Not defined by
  the protocol, client parameter?"; 13 "Bootstrap collection allowed, every
  mention counts towards gc."; 15 "Afaik gifter can end session after
  registering gift."; and 2 "The flag is a temporary workaround as the
  proposed standard and implementations align"; 14 "record spec ambigs."
- Asked whether "serialize the per session public key" is really undefined:
  it is not at the pinned draft; the index row was stale and is removed.

**The runtime.** Branch `claude/tender-noether-okosm9`. All eight units
fresh; no decision waits for the owner.

| Unit | What it is | State |
|---|---|---|
| `netlayer-tcp` | the testing-only TCP transport of the pinned suite | locked, second generation, 132 checks (20 `adv-` tests from its mutation round); adversarial code review: no fault |
| `session` | the CapTP engine of one vat with several sessions (the id is a leftover of its first, single-connection node): promise shortening by `op:flush` on sessions opened with `flush: true`; `accepted: true` sessions send their start second; a thrown Error's message is sent; `maxValueDepth`; position 0 counted and collected | locked, fourth generation with one correction (hole `session-0023`), 312 checks (55 `adv-` tests); adversarial code review done; mutation round done, 71 gaps closed (hole `session-0027`) |
| `peer` | sessions over an abstract transport, sturdyrefs, third-party handoffs in all three roles; `flush` and `maxValueDepth` options; message order (PEER-ORD-1) and crossed dials (PEER-DIAL-7) as properties over interleavings; gifts outlive their gifter session | locked, fourth generation; the transport may fail a dial left pending (PEER-DIAL-4); 153 checks (7 `adv-` tests); compared clean with the third (at `29e510d`); adversarial code review of the fourth: no fault (its large fuzz runs were completed afterwards by the coordinator, no failure); mutation round done, 15 gaps closed (hole `peer-0013`) |
| `conformance/` | harness, not a unit: serves the runtime to the pinned ocapn-test-suite | `npm run progress`: 24 of 24 |
| `replay/` | harness, not a unit: the runtime against the `ordering` model, and the old protocol's failing schedules | `npm run replay`: 12 tests pass, every verdict agrees |

The outside measure of progress is `npm run progress` in `ocapn/`: the
pinned ocapn-test-suite, 24 tests. History of the score against generated
code: 15, 16, 18, 24, and 24 after each later generation. The suite does
not know `op:flush` (flushing is off by default) and never sends
`op:gc-exports`, so it cannot tell how position 0 is collected.

Every generation passed all its checks the first time its blind code and
blind checks met. Each unit had an adversarial code review on 2026-12-08
(owner: "continue"): `netlayer-tcp` and `peer` no fault; `session` one
(values handed out unfrozen), corrected under the unchanged node.

**The TypeScript against the TLA+ model** (`ocapn/replay/README.md` has the
tables and what is not established). One harness step is one model action.
Re-run on the units as locked now: 24 of 24 verdicts agree; of the 88
saved TLC traces 76 replay to their end with the same deliveries, among
them all nine counterexamples to ORD-E2E-1; six delivery-set pairs equal;
the 12 tests of the old protocol's failing schedules pass. The harness
joins each pair of generated peers by one dial and one accept, since an
accepted connection's session now speaks second.

**Spec ambiguities.** `ocapn/research/upstream-gaps/README.md` lists the 35
holes of class `upstream-gap`, ordered for taking upstream; 21 were written
on 2026-12-08, each quoting the pinned passage. Two older holes are not
gaps at the pinned draft and are listed apart.

**Nothing is in progress.** No agent is running; nothing is uncommitted.

**Later owner statements of 2026-12-08 [session].**
- On ruling 15 and the Implementation Guide's "the handoff cannot succeed":
  "why cant it succeed? if the deposit has landed we just wait for the
  receiver to pick it up. what text says otherwise?" Only the guide, which
  is not normative, and CapTP's "per session information ... should be
  removed" on abort. The ruling stands: gifts outlive their gifter session.
- On the dial that waits after crossed hellos (hole `peer-0008`): "i think
  this falls into the underspecified tcp netlayer standard. but a
  reasonable timeout and note that its not specified". Decision
  `peer-dial-timeout`, hole `peer-0011`.
- "push as you go": `main` follows the working branch; push both after
  each commit.
- "continue": the adversarial code review of the three runtime units was
  started.

**Owner statements of 2026-12-09 [session].** Given as "initial answers",
with a request to see how the client is used before they are final:
- On hole `session-0026` (answers after a flush): "this is for subscribing
  to promises via op:listen? yeah auto subscribe to all imported promises".
- On hole `session-0024` (many listeners): "id expect the system to
  automatically listen once, and then reuse that". The engine already
  listens once per import-promise (SES-SET-1); what a peer that listens
  many times is answered is not settled by this.
- On posting upstream: "no. record it as a document":
  `ocapn/research/FOR-UPSTREAM.md`.
- "show me code snippets for interacting with remote objects and promises":
  `ocapn/examples/remote-objects.ts` (runnable, ten cases, prints the wire).

- Then, having seen the examples: "i think no change needed for 1-2."
  So the engine stays as it is: it does not listen by itself on imported
  promises, and it answers every `op:listen` (holes `session-0026`,
  `session-0024`: choice 1 each, node wording only).
- "im curious of layering on to this lower level api, a eventual-send
  E()/HandledPromise higher level ergonomic interface, like we have in
  endojs/ocapn. it would handle auto promise listen on import,
  FinalizationRegistry for release, mapping incoming and outgoing deliver
  args against the low level description". Answered with a working sketch,
  `ocapn/research/eventual-spike/` (not a unit): it does those three things
  on the generated units unchanged, with `@endo/eventual-send`,
  `@endo/pass-style` and `ses`.

- On the sketch: "yeah i do want to keep this. and preserve the layering.
  we may want to later persue an alternate implementation that like endojs
  ocapn, does not have an intermediate layer. so somehow we want to specify
  the spec graph / targets for this in such a way that sufficiently details
  this design and its requirements, but with enough clean separation that
  if we ask for a rust implementation its not affected by the
  E/HandledPromise stuff that is not relevant". The coordinator proposed
  three kinds of node (protocol rules with no language; an engine binding
  per language; the JavaScript surface) and two steps: first the
  eventual-send layer as a TypeScript unit above `peer`, then, when a
  second implementation is wanted, lifting the protocol rules out of
  `session` and `peer` with a new `implements` relation in the method. By
  topic, about 55 of the 81 `session` requirements and 27 of the 40 `peer`
  requirements are protocol, the rest are the TypeScript API. Not yet
  answered by the owner.
- Done: `ocapn/research/endo-client-conventions.md`, what Endo's OCapN
  client does at endojs/endo 04974c8 (read as data, not run; not pinned in
  `sources.json`): its conventions, where the sketch differs, and ten
  points where the project's engine and Endo would not interoperate. The
  coordinator checked three of its citations against the source.

- 2026-12-11: "were the spec graph docs (https://kumavis.github.io/ocapn-spec-graph/)
  amended following the workflow change we suggested after we found
  ourselves stuck and not implementing?" They were amended in the
  repository on 2026-12-07 (`workflow/README.md` "Running a project",
  `UPGRADING.md`, `ADOPTING.md`, the coordinator brief) and pushed to
  `main` on 2026-12-08, but not published: the Pages run of that push
  failed in GitHub's deploy step ("Deployment failed, try again later"),
  and no later push touched `workflow/` or `targets/`, so nothing ran
  again. The site stayed at `d7a1a78` of 2026-12-02. On 2026-12-11 the
  coordinator re-ran the failed job (failed again: the deploy step found
  no artifact on a re-run) and then started a fresh run of the Pages
  workflow from `main`, which succeeded: the site is at `dd014ba` and its
  `workflow/README.md` is identical to the repository's.
  Method gap: a push to `main` is not a published site; nobody looks at the
  Pages run. After a push that changes `workflow/` or `targets/`, check
  the run (`gh api repos/kumavis/ocapn-spec-graph/actions/runs`) and the
  version the site's first page names.

- 2026-12-11: "continue", then mid-turn: "just ensure the docs are up to
  date and published and then pause". Done before the pause: endojs/endo
  pinned in `ocapn/spec/sources.json` at 04974c8 and fetched; the three
  packages (`@endo/eventual-send` 1.5.0, `@endo/pass-style` 2.0.1, `ses`
  2.4.0) added to `ocapn/package.json` at exact versions (no unit imports
  them; the 2,892 tests still pass); decision `endo-pass-style-runtime`
  amended (the layer, and `ses`) and decision `eventual-layering` recorded.
  The published site (workflow/ and targets/) is at `dd014ba` and matches
  the repository; nothing under workflow/ or targets/ has changed since.
  **Paused.** Not started: the ts target's node key for the packages a unit
  may import (BOUND-1 and NODEPS-1 refuse them today), and the eventual-send
  unit's node. Resume with the target change, then the node.

- 2026-12-12: the owner forwarded a letter from Kris Kowal's side
  (https://tower.kriskowal.com/xyhxvcgxemrtjuttq5axfuxrci/, read as data):
  feedback from trying the public kit at `dd014ba` on a toy unit, and an
  earlier note from reading the repository at `61de681`. Triage:
  - Fixed: `tools/check/agnostic.test.ts` failed on the published kit,
    because the site generator writes the site's URL (which names the
    project) into the published documents; a published copy now leaves
    URLs out of the scan. The ts target's tests failed to load from the ts
    tarball alone, because their fixture named the tla target; it is now
    named only when present. Both checked by rebuilding the kit and running
    the tests from the tarballs as an adopter gets them (agnostic 1 of 1;
    ts 101 of 101 without tla).
  - Already fixed before the letter: the upstream hashes (`shared-0010`),
    `target-pre-september-drafts`, `no-test-suite-profile`,
    `regenerate-from-spec`, the `spec:recheck` script. The committed
    `graph.svg` and `explorer-data.json` were stale, not unstable (two
    regenerations are identical); regenerated.
  - For the owner: a license (none in the repository or the tarballs); a
    warning from `lock` when a decision linked to a changed requirement is
    `suspect`; the NQ-1 timing gate let a superlinear fault through one run
    in three on a host with load about 25; a sentence at the top of each
    agent-directed document saying it is a brief for agents, since their
    screen for injected instructions halted on most of the kit; and their
    offer to run Endo's `@endo/ocapn` codecs against this project's
    vectors as a differential run ("We would like to try it, if you are
    willing").

- On the letter's points (2026-12-13): "2 yes 3 was more intended to be
  caught by reviewers 4 ok 5 we'll do this later". Done: `lock` warns about
  each suspect link to the unit it locks (2); the ts target's README says
  the scaling test is a backstop and superlinear behaviour is the code
  reviewer's to find (3); every agent-directed document of the workflow
  and the targets begins with a note saying what it is and who it
  addresses (4). The Endo differential run is for later (5). The license
  (1) was not answered. "they accessed it from the git page, so check that
  the page got updated correctly": the site and its tarballs were checked
  against the repository (versions, checksums, file lists).

- 2026-12-13, on the method itself: "in multiple projects ive attempted to
  import spec-graph into, it seems like its gotten side tracked and focused
  on heavily testing small unit tests that may even not be part of the
  source. it must be clearly stated that the headline goal of this
  methodology is documentation driven development where the code is linked
  to the relevant spec and when the spec changes, the code is marked as
  needing review or regen. anything else is downstream of this. ... this
  will be brought to many projects that already exist and dont have a spec
  graph yet. we should have good coverage on how to do that, without
  repeating ourselves. if the docs need a whole reformatting to achieve
  this, then so be it." The coordinator found that the docs lead with the
  verification machinery, and that the tool cannot link existing code in
  place (units live only in `gen/`, "code is never fixed by hand"). Owner:
  "yes, i like your edit suggestions especially the core loop". In
  progress: (1) in-place units in the tool (a node names existing code by
  path; a spec change or a code edit flags it for review; cleared by
  review and lock, or by regeneration); (2) then a restructure of the
  documentation around the core loop (spec items, links from code, change,
  flagged, review or regenerate), with verification as an optional layer
  and adoption as two short paths, new code and existing code in place.
- **Proofs (2026-12-16).** Asked whether Lean is a viable target for
  proving message ordering, the owner first asked for the Lean target, then:
  "i didnt realize TLA+ has a proof system we arent taking advantage of. so
  lets take full advantage of TLA+ first", and "also kick off a subagent on
  the Lean target". On how wide a proof must be: "we generally want the
  proofs to cover as wide an area as possible, but if we need to contract
  the scenarios to get a positive proof i want to clearly understand and
  signoff what the restrictions are, and also commit the broader failures".
  Done and published (commits `9ccfd2d`, `1ef8631`): (1) the `tla` target
  checks proofs with the TLA+ proof system (node keys `proved` and
  `restrictions`, proof modules in `gen/<id>/proofs/`, command `prove`,
  `fetch-tools --prover`); (2) a new `lean` target (`targets/lean/`,
  commands `fetch-lean` and `prove-lean`, Lean 4.37.0, about 3.6 GB
  unpacked). In both, a restriction is a requirement of the node under a
  decision record the owner signs, the failure without it is committed
  beside the proof, and what is proved is exactly the statement the blind
  role wrote (in `tla`: exactly what a cfg checks, with the bound removed).
  The coordinator tried to cheat each proof check; the first `tla` version
  accepted an unproved theorem outside the proof modules and a false
  hypothesis in a statement, and both are now refused (TLA-8, TLA-9).
  Not done: no unit of `ocapn/` uses either yet. `ocapn/spec/constraints/
  tla.md` is the project's own copy, without TLA-8 to TLA-10; copying the
  new library file puts `ordering` in `recheck` (622 TLC checks).
  The `tla` prover's only Linux build is a rolling pre-release, so its
  pinned hash can go stale; the way out is the config key `tlapm`. Found on the way: the proof system rejects `RECURSIVE`
  operators, which the `ordering` model uses, and that model runs 12 fixed
  workloads, so a proof of ORD-E2E-1 for any number of vats needs a new,
  general model written for proof; the 12-workload model stays, since its
  traces are what the replay harness runs against the TypeScript.
- **The ordering proof, first step (2026-12-16).** Owner: "Start ordering
  proof". A research spike is in `ocapn/research/ordering-proof/` (not a
  unit). What is established:
  - A general model, `OrderingGen.tla`: any set of vats and objects, a free
    application (send on any held reference, resolve any delivered answer to
    any held reference at any later time, listen), no `RECURSIVE`, one hop
    per step, the shortening rule as a constant (`none`, `pr277`,
    `replace`). Under the replacement rule ORD-E2E-1 holds in every run:
    exhaustively for 2 vats with 3 messages and 3 vats with 2, on five of
    the node's shapes with nothing bounded, and in random runs with 4 and 5
    messages. Without flush it fails from 3 messages; under PR #277's rule
    it fails on `pingpong3`.
  - A candidate inductive invariant (nine conjuncts) that holds on every
    reachable state checked and fails before ORD-E2E-1 does under the two
    broken rules. A partial induction test found and removed four
    counterexamples to induction.
  - Proved by the proof system, 426 obligations, nothing omitted: the
    typing of cells and top-level variables, distinct delivery stamps, and
    ORD-REF-4 (no cell is removed). **ORD-E2E-1 itself is not proved.**
  - The coordinator re-ran the proof and ten TLC runs; all agree.
  Restrictions the proof carries: the replacement rule with flush on every
  session (failures without it: the `none` and `pr277` runs); references
  travel only as resolution values (the node's own ORD-OMIT-1; no failure
  known without it, and not modelled). Owner, asked to sign both: "Sign off
  both". Recorded as decision `ordering-proof-restrictions` (decided); any
  other restriction needs a new ruling.
  Found on the way: with 2 messages a promise cycle across two vats makes
  them flush each other without end (a concrete case of hole
  `ordering-0028`; no safety property fails).
  Not done: the four-vat PR #277 construction was not reproduced in the
  general model; whether PR #277 fails with 4 messages is open; six of the
  12 workloads were not run on their own. The spike's estimate for the rest
  of the proof is months of work for a person who knows the proof system.
- **The ordering proof, second step (2026-12-16).** In
  `ocapn/research/ordering-proof/v2/`: the model reshaped for the prover
  (cells numbered in a sequence, uniform records), agreeing with the first
  model on 46 TLC rows with identical state counts. Proved (3,240
  obligations): the full type invariant, that cells only grow and a
  resolved cell never changes (ORD-PROM-4), distinct delivery stamps.
  The core invariant is restated without a depth bound, and its
  preservation is proved for 2 of 33 actions, under four hypotheses not yet
  proved (934 obligations). The coordinator re-ran both proof modules and
  ten TLC runs; all agree. Not proved: message conservation, the flush and
  handoff disciplines, the core for 31 actions, the end theorem. Measured
  estimate for the rest: 80 to 150 hours of proof work; the risk is that
  the invariant must change at the flush steps. Two guards added to the
  model (a receipt naming a cell that does not exist yet; the confirmation
  reading only an import) hold in every TLC run and are owed a proof, or
  they become restrictions.
- **Paused (2026-12-16).** Owner: "pause development". The third step of
  the ordering proof was stopped mid-run. Its partial work is on branch
  `claude/tender-noether-okosm9` only, one commit ahead of `main`, marked
  unreviewed: four new proof modules (`OrderingGenV2Confirm`, `Lfp`,
  `Flush`, `Notify`), changes to `Inv` (new conjuncts), new `indm.*` cfgs,
  and `v2/proofs/STATUS.md`, whose banner says what is unverified. The
  draft claims the three risky steps (`DeliverConfirm`, `DeliverFlush`,
  `WNotifyRemote`) keep `OrdCore` under listed hypotheses; nobody has
  re-run that. To resume: re-run every module of `v2/proofs` from an empty
  cache and the `inv.*`/`indm.*` rows, correct `STATUS.md`, write the
  README's "Phase 3" section, fast-forward `main`, then continue with the
  brief's items 3 to 5 (the hypotheses as invariants, the two guards, the
  routine actions). Nothing else is running.

**Waiting on the owner.**
- Whether to take the two steps above as proposed; whether step two is
  done now or when a second implementation is asked for.
- For the eventual-send unit: `ses` as a third dependency; a hook in the
  session engine that says an export was collected; pinning endojs/endo as
  a source.
- The record clean-up (task 9); a diagram of the second replacement run.

**What is next, in the coordinator's order.**
1. Nothing is half done. Each runtime unit has, on its current code, an
   adversarial code review and a closed mutation round.
2. A clarification revision of `session` (no Contract change): holes
   `session-0022`, `session-0024` choice 1, `session-0025`, `session-0026`
   as the owner rules, and promote the two `adv-` tests of `session-0023`.
   One for `netlayer-tcp`: holes `netlayer-tcp-0004`, `-0007`, and promote
   the 20 `adv-` tests of `-0008`. For `peer`: holes `peer-0012` and
   `peer-0014` (the second changes code: the application's own withdrawal
   is to be broken by its gifter's end turn), and promote the 7 `adv-`
   tests of `peer-0013`.
3. `ordering` node: ORD-E2E-1's text still calls decision
   `e2e-reference-fifo` "needs-owner"; it is decided. A clarification lock
   of `ordering` re-runs its 622 TLC checks.
4. The passable-value layer above the engine (decision
   `session-value-layering`); `op:get`, `op:index`, `op:untag` wait for it
   or for the upstream proposal that withdraws them.

**Session report, 2026-12-08** (what was done, what it cost, what it
found; `blog/agent-usage.tsv` has every agent's figures).
- Built: `netlayer-tcp` (2 generations), `session` (4), `peer` (4), the
  conformance and replay harnesses. Outside measure 15, 16, 18, 24, then
  24 at every later step.
- The owner ruled on twenty decisions; six changed behaviour and are in
  the code. Thirty-six ambiguities of the pinned texts are recorded.
- Every generation passed its blind checks at first meeting. That did not
  mean the code was right or the checks strong: the adversarial reviews
  found one code fault (values handed out unfrozen, `session`) that no
  blind check caught, and the mutation rounds found 111 faults the checks
  would have passed (25, 71, 15), now closed by 80 added tests.
- What the owner's attention changed: one question ("is it?") removed a
  wrong first row from the gaps index; one ("what text says otherwise?")
  showed that the only text against ruling 15 is the non-normative guide.
- Coordinator's mistakes: starting two mutation runs beside a code review
  starved the review (its large runs were redone afterwards); an index was
  built from older records without re-reading the pinned text.
- Agents for the runtime work (the usage table from "Spec author:
  netlayer-tcp node" on): 47 with reported figures, 13.3 million tokens.

**Open points a successor must know.**
- 21 holes are open, none blocking. On the runtime units:
  `netlayer-tcp-0004`, `netlayer-tcp-0007`, `session-0022`,
  `session-0024`, `session-0025`, `session-0026`, `peer-0012`,
  `peer-0014`.
- The guarantee of ruling 5 (no established session aborted as crossed
  hellos) is the peer's (PEER-DIAL-7), not the engine's alone: with three
  connections or a redundant dial the engine's rules do not give it
  (`session-0022`).
- Interop risks recorded as gaps: resolver descriptors counted toward
  `op:gc-exports` (`session-0011`); three-field `op:listen`
  (`session-0017`); the suite's use of position 0 (`session-0013`); the
  accepting side speaking second (`session-0007`).
- Not established: the order with flush on for every schedule of handoff,
  chain, handoffp, pingpong, pingpong3, bounceq and the four-vat scenario
  on the code (sampled only; the model covers them exhaustively); the
  model's replacement rule to completion on the four-vat workloads `abcdb`,
  `abcda`, `abcde`; liveness on promise cycles (`ordering-0028`).
- `ocapn/research/pr277-proposal/REVISED-TEXT.md` defines "the end of the
  chain" more narrowly than the model and the engine. Not aligned yet.
- Method gaps recorded in commit messages on 2026-12-08: no `found-by` for
  a finding made by running an outside suite or by the coordinator; the
  project tsconfig does not cover `conformance/` or `replay/`; a project
  check that spans two units and the model has no place in the graph;
  `compare` names a finding by the IDs in a check's name, so a property
  check over random traffic that reaches a changed requirement it does not
  cite is reported as a finding; an index built from older holes carried a
  question that the pinned text had since settled.
- The peer's third generation was built against the session code as
  collected, before the session was locked, to save time; the session code
  did not change at its first meeting, so nothing had to be redone.

## 1. What this project is

The product is `workflow/`: **spec-graph driven development**, a protocol and a
tool. The spec is a linked graph of items (behaviour nodes with requirements,
constraints, decisions, upstream records, holes), with links from every
requirement to the code and checks that realise it. The owner [session]: "the
intention is to edit the spec and treat that as the primary product, and the
code as a downstream build result, but with the negotiation that its
inefficient to throw the code away unless the spec has diverged dramatically.
the spec text should be exacting and contain all needed information." Code is
kept by default; the tool's three change tiers decide what a change costs.

Three parts, kept separate:
- `workflow/` — the protocol and the tool's core; names no implementation
  language or formalism (guard tests enforce it). Published for agents at
  https://kumavis.github.io/ocapn-spec-graph/ (served version `d7a1a78`,
  checked 2026-12-06); `ADOPTING.md` is the one document an agent is given.
- `targets/ts`, `targets/tla` — the reference targets (TypeScript checked by
  `node:test`; TLA+ checked by TLC), each with code, tests, documents, briefs
  and constraints; published beside the protocol. The owner [session]: "TLA+
  is a limited spec-derived target".
- `ocapn/` — the first project: OCapN wire formats in TypeScript (`syrup`,
  `crypto`, `locators`, `messages`) and a TLA+ model of message ordering
  (`ordering`). TypeScript and TLA+ are its choices, not the protocol's.

The owner is kumavis. The coordinator's role [session]: "project manager and
quality control master. use opus 5.5 subagents for individual tasks."

## 2. Where everything is

- `workflow/` — `README.md` (the method; "Commands" and "Status" say what the
  tool enforces and what is convention), `ADOPTING.md`, `WRITING-SPECS.md`,
  `WRITING-TARGETS.md`, `UPGRADING.md` (for projects on the 2026-12-01
  version; its section 5 covers work not yet on `main`); `briefs/` (eleven
  general briefs); `constraints/traceability.md`; `tools/` (`specgraph.ts`,
  `target-api.ts`, `targets.ts`, `mutate.ts`, `compare.ts`, `init.ts`,
  `workspace.ts`, `reviews.ts`, `limits.ts`, `site.ts`; tests in
  `tools/check/`); `examples/text-target/` (the core's tests run on it).
- `targets/<name>/` — `target.ts`, `README.md`, `ADOPTING.md`, `briefs/`
  (addenda; `tla`'s `model-author.md`, `property-writer.md` and
  `adversary-model.md` replace general briefs), `constraints/`, `check/`.
- `ocapn/spec/` — `nodes/` (5), `constraints/` (copies), `decisions/` (98),
  `upstream/` (110), `holes/` (101), `sources.json`, `config.json` (both
  targets, `defaultTarget: ts`). `ocapn/gen/<unit>/` — code or model,
  `check/`, `lock.json`, evidence.
- `ocapn/research/` — `op-flush.md`, `flush-design.md` (for a dropped rule),
  `owner-decisions-flush.md` (owner's words), `flush-prototype/`, `reviews/`,
  `prior-tla-attempt.md` (coordinator only), `pr277-blind-check/`.
- `design/` — separation design and its two stage records. `reports/`,
  `research_notes/` — the precedent report and its threads. `blog/` —
  write-up material. `GENERIC_CLAUDE_WORKFLOW.md` is unrelated.

Commands (Node 22.18+). Root: `npm install`, `npm run typecheck`, `npm test`
(every workspace, including `ocapn`'s 2,282 generated checks). Per suite: `npm
test` in `workflow/` (needs no `targets/`), `targets/ts/`, `targets/tla/`
(Java for its TLC tests). From `ocapn/`: `npm run spec:status`, `spec:plan --
<unit>`, `spec:redfirst -- <unit>`, `spec:lock -- [--selective |
--clarification | --regenerated "<why>"] <unit>`, `spec:recheck`, `spec:mutate
-- <unit> [--changed --ref <sha>]`, `spec:compare -- <unit> --ref <sha>`,
`spec:holes [-- --owner]`, `spec:fetch-upstream`, `spec:fetch-tools` (TLC into
`.tools/`), `npm run check`. No script yet for `init`, `doctor`, `workspace`,
`collect`, `suspect`, `review`: `node ../workflow/tools/specgraph.ts --root .
<command>`. Site: `cd workflow && npm run site -- --base-url <url/>`.

`spec:fetch-upstream` restores the four pinned sources into `ocapn/.upstream/`
(OCapN drafts `d05fd19`, PR #277 head `054a400`, Syrup `931fa52`, test suite
`31f0b80`); without them `status` reports upstream records "not checked".

## 3. State right now

`main` is at `35cfbe1` (the `d7a1a78` release plus the first project's record
changes); Pages deploys from `main` on pushes touching `workflow/**`,
`targets/**` or `pages.yml`. The working branch `claude/tender-noether-okosm9`
is ahead of `main` by: `init` and `doctor`; `workspace` and `collect`
(`provenance.json`, the lock's blind-split report); review stamps (`suspect`,
`review`, `spec/reviews.json`), `superseded`/`withdrawn` statuses, size
warnings; the README rewording (`773e680`); the lock fix of `c74e63a` (a full
lock that changes no implementation file keeps the count of selective
patches; `UPGRADING.md` section 5 has a paragraph on it); the blind check's
final report; and, in `ocapn/`, the mutation evidence below (new `adv-`
checks, locks, `mutation.json` for four units, 13 hole records). `ocapn/` is
therefore no longer identical on both.

`spec:status`, run 2026-12-06 in a worktree without upstream clones:

| Unit | Target | State |
|---|---|---|
| syrup | ts | fresh; 573 checks; one selective patch |
| crypto | ts | fresh; 279 checks |
| locators | ts | fresh; 979 checks |
| messages | ts | fresh; 464 checks; has the `op:flush` wire record |
| ordering | tla | **stale-body**: the locked model is the pinned draft without flush (196 checks); the node carries the session-1 `op:flush` revision, unreviewed; 45 of 93 requirements changed (48%, past the 40% refusal: full regeneration) |

Decisions 98 (63 decided, 33 convention, 2 needs-owner). Upstream records 110
(`c300d75` recorded 0 changed with the clones present). Holes 11 open, none
blocking, 103 resolved. Reviews: 1,030 links, all never reviewed (no
`spec/reviews.json` yet). Size warnings: node `syrup` (1,414 lines),
requirements `ORD-WL-1` (6,295 characters), `MSG-REC-1`, `MSG-REC-2`. `npm run
check` exits 1 while `ordering` is stale. No unit has `provenance.json`.
Suites: workflow 267 at `c74e63a` (run by the agent that made the fix, not
re-run by the coordinator); targets/ts 101 and targets/tla 52 at `9c8427f`.

**Mutation evidence for the four TypeScript units (2026-12-06, complete).**
Each unit's `gen/<unit>/mutation.json` holds a full mechanical run against its
current checks, with every survivor classified and a note per survivor:

| Unit | Mutants | Killed | Timed out | Survive | Score |
|---|---|---|---|---|---|
| syrup | 1,046 | 865 | 70 | 109 equivalent | 935 of 935 |
| crypto | 554 | 471 | 4 | 74 equivalent, 2 unpromised | 475 of 475 |
| locators | 867 | 806 | 6 | 55 equivalent | 812 of 812 |
| messages | 1,020 | 897 | 18 | 103 equivalent, 1 unpromised | 915 of 915 |

How it was done: a first full run per unit (raw scores 88.7%, 84.9%, 93.4%,
89.2%); one check adversary per unit classified every survivor (368 in all:
341 equivalent, 24 gaps, 3 unpromised) and wrote a killing test per gap; the
coordinator recorded the gaps as holes with the tests as evidence
(`spec/holes/evidence/<unit>/mutation-2026-12-06/`); a port agent blind to the
implementation added them as `adv-` checks; each unit was locked with
`lock --regenerated "<reason>"`; and the full run was repeated. All 24 gap
mutants are now killed. Limits of this evidence:
- No semantic (hand-written) mutants were run in this round; the adversaries'
  untested suggestions are in their reports [session], among them a U+07FF
  boundary in `syrup`'s UTF-8 length and empty-chunk pushes in the `messages`
  frame decoder.
- Timeouts count as kills and were not re-run on a quiet machine (the tool
  measures its baseline at the run's own concurrency; the runs shared the
  machine with agents).
- Equivalence is a judgment. For `locators` and `messages` the adversary also
  ran every survivor against generated inputs and found no difference beyond
  the gaps; for `crypto`, two groups are equivalent only because no feasible
  distinguishing input was found (keys of density about 2^-240; an S < L
  check that Node's own crypto also enforces).
- Holes from the round: check-gaps `syrup-0028` to `-0032`, `crypto-0009`,
  `-0010`, `locators-0017`, `-0018`, `messages-0014`, `-0015` (all resolved by
  the `adv-` checks); clarifications `crypto-0011` (what calling the
  `PrivateKey` constructor does) and `messages-0016` (whether the frame
  decoder object is frozen), open until each node's next revision.
- 29 `adv-` check files now await promotion into their nodes.

**The blind check of the op:flush ordering question finished on 2026-12-06.**
Its final report, models and traces are `ocapn/research/pr277-blind-check/`
(`README.md` there says what the agent was given and what the coordinator
re-ran). Every result is for fixed workloads within TLC's bounds; the report
marks each as run, partial or not run. Three rules were compared:
- **PR #277 as written: the end-to-end guarantee (ORD-E2E-1) is violated.**
  With the trigger widened to objects, the concurrent-shortening rule fails on
  a three-link chain between two vats (`pp3`, 31-state trace) under every
  reading the agent tried, and on a four-link chain (`pp4`, narrowed; 37
  states; re-run by the coordinator). Reproduced from the PR text without the
  session-1 prototype.
- **Read literally ("D1"), the PR puts no barrier on resolution to an object
  on another peer**, and the guarantee fails in 10 of 13 workloads. The node
  already widens the trigger (decision `ordering-flush-trigger`, decided).
- **The violation needs a vat that forwards queued messages at once.** When
  every vat holds queued messages until the chain settles, the concurrent
  case is not reached in `pp2` or `pp3` and the guarantee holds.
- **The agent's own fix (delay answering the second flush until the Holder's
  response) is refuted**: it holds in the 13 small workloads but is violated
  on the narrowed `pp4` (32 states; re-run by the coordinator), and on a
  promise cycle both vats wait for each other for ever (12-state trace).
- **The node's working default ("C2" in the report: answer at once, queue
  everything at the own new promise, pass the end of the chain) held in every
  completed run**: safety and liveness in 13 workloads under three forwarding
  policies (`pp3`: 9.8M states) and on the narrowed `pp4` (re-run by the
  coordinator, 412,259 states under `forward`). The agent was given the rule
  without its origin.
- **Not established for the node's default:** liveness on a promise cycle
  (the state space does not close: flushes keep being exchanged with fresh
  promise pairs; no mutual wait seen in 2.7M states), `pp4` without the
  narrowing, and the concurrent case with three or more vats. The base model
  cannot represent a closed promise cycle (`End` has no visited set).

## 4. What happened, in order

Session 1 (2026-11-26/27): method and tool built on the four TypeScript units;
TLA+ added as a second target; `ordering` through two generations and a
selective patch; `op:flush` wire record in `messages` (first `compare`,
clean); `op:flush` added to the `ordering` node, whose reviser found the PR
#277 problem. Session 2, from `git log --reverse 77614d6..HEAD`:
1. Repository reviewed by four agents. For adopting the method elsewhere from
   one document on GitHub Pages: site and `pages.yml` (`7189abb`),
   `ADOPTING.md` (`8997158`). `WRITING-SPECS.md` (`69e06e5`); documents made
   project-agnostic (`6d0344c`); the guide revised against the 55 files its
   search had flagged (`1a71243`).
2. Precedent research: survey, six threads, a report with ten recommendations
   (`9ea0cd8`..`2ff1075`). The owner: "make it so".
3. Records (`c300d75`..`01e9f14`): 25 upstream records re-pinned (they had
   quoted a newer draft than their pin; hole `shared-0010` resolved); all 98
   decision records rewritten to the guide, text only; views regenerated.
4. Ten gate holes closed, each with a regression test (`212779c`); for the
   dependant gap the owner judged "tests are sufficient": every lock runs its
   dependants' checks.
5. Protocol and targets separated: design (`27ade4b`); documents (`16e1544`,
   `eced64e`); code in ten steps (`4858299`..`966fe48`), each checked against a
   byte-identical `ocapn` baseline; documents corrected and `UPGRADING.md`
   proven on a migrated project (`021fe89`).
6. The blind check was started, then paused by the owner (`c0ed006`); the
   owner then asked to finish the tooling and leave `ocapn` work for later.
7. Release to `main` (`d7a1a78`, 2026-12-02); "dont resume until instructed";
   four days later, "continue": `main` merged back and pushed (`35cfbe1`),
   `init`/`doctor` (`a41adb5`), `workspace`/`collect` (`0ff21ac`), review
   stamps and size warnings (`9c8427f`), usage rows (`404af80`).
8. Same day: the blind check finished and was saved (`56fe18d`); the owner
   said "then do it" to classifying the mutation survivors; the mutation
   evidence of section 3 was produced; re-locking `syrup` showed that a full
   lock erased its selective-patch count, fixed in the tool (`c74e63a`) and
   `syrup` re-locked with its count kept (`43bb78d`). The owner then asked for
   a graceful stop once the last mutation run was processed.

## 5. What is next

In order; stop for the owner where marked. The owner's priority [session]:
protocol documents and libraries first, target documents next, `ocapn`
implementation last.

**A. Release the branch's tool work (STOP for the owner).** Ask whether
`init`/`doctor`, `workspace`/`collect` and review stamps go to `main`. First
re-run typecheck and the three suites on the branch head, build the site, and
follow `UPGRADING.md` section 5 once in a scratch project.

**B. The concurrent-shortening decision (STOP for the owner).** The blind
check is done (section 3). Put `ordering-flush-concurrent-shortening` to the
owner: the PR verbatim (violated, found twice independently), the delay
(refuted), the node's default (held in every completed run; cycle liveness
open). If the owner takes the node's default, the decision becomes `decided`,
its "Model-checking results" passage and hole `ordering-0025` cite
`ocapn/research/pr277-blind-check/` in place of the unsaved prototype, and
`ordering` is regenerated (step D). No upstream report until the owner says
so.

**C. Decision-record proposals (STOP for the owner).** The rewrite agents'
proposals [session] were not applied and are not in the repository: about ten
`decided` records that should be `needs-owner` (delegated "PM judgment" on
limits or interop: `syrup-limits`, `syrup-limit-defaults`, `locator-limits`,
`locator-uri-grammar`, `query-plus-is-space`, `swiss-uri-percent-encoding`,
`all-query-params-are-hints`, part of `reject-small-order-keys`); seven
`decided` only by "another implementation does the same"; about twenty ids
naming the answer (four name one that later lost:
`designator-any-nonempty-string`, `nonempty-hint-keys`, `nonempty-swiss-num`,
`swiss-uri-percent-encoding`); five void or duplicate records
(`crypto-version-strings`, `follow-nov-2026-drafts`, `no-test-suite-profile`,
`no-legacy-shape-decoding`, `empty-gift-id-allowed`), which can now be marked
`withdrawn` or `superseded`; about a dozen node choices with no record (whether
`new-answer-pos` may be 0; the resolver label check; the owner's rule that the
drafts win over another implementation); `endo-pass-style-runtime` against
NODEPS-1; `regenerate-from-spec` against the owner's keep-the-code statement.
Afterwards baseline the stamps (`UPGRADING.md` section 5) and commit
`spec/reviews.json`.

**D. Regenerate `ordering` fully** once B is decided. Consider splitting the
node first (routing, handoff, flush): 1,354 lines, `ORD-WL-1` alone 6,295
characters. Remove the old model and checks (history keeps them). Run the
model author and property writer through `workspace implementer ordering` and
`workspace check-writer ordering` (the `tla` replacement briefs are picked up;
not yet used on a real unit), blind to each other, to git history and to
`ocapn/research/`. Flush off must reproduce the nine state counts (609, 143,
364, 2068, 22204, 176355, 537, 13866, 17904) and verdicts.

**E. Adversarial review of the new model** (`adversary-model.md`): liveness of
the chosen rule, hold versus forward-at-once, mixed flush settings, promise
cycles, fault injection. Then lock and `spec:recheck`.

**F. Evidence:** the full mutation runs are done (section 3). Left: promote
the 29 `adv-` files into their nodes at each node's next revision (with
`crypto-0011` and `messages-0016`); a round of semantic mutants per unit if
wanted.

**G. Housekeeping:**
- `workflow/README.md` was reworded for the report's "stop claiming" point
  (`773e680`) and now cites the full mutation runs. Check the root
  `README.md` against the owner's keep-the-code framing.
- The selective-patch count can still be reset without a regeneration
  [reported by the agent that fixed `c74e63a`, not fixed]: any change to an
  implementation file under `lock --regenerated` resets it; a node edit
  followed by a full lock resets it with no reason asked; `lock.json` is not
  hashed, so a hand edit of `generation` goes unnoticed; the `maxPatches`
  refusal suggests a plain `lock`, which is then refused for drift; a
  no-drift re-lock drops the previous `regenerated` reason.
- `spec/upstream/captp-pr277-op-flush.md`: add `ORD-FL-2`, `ORD-FL-3` to
  `affects`. Nine upstream records duplicate a `captp-d05-*` record.
- The `messages` implementer's five node silences are still not holes
  (signing throwing a syrup error; verify "never throws"; typed values outside
  their types; `null` options; retention through an error's stack).
- Open holes: `syrup-0026`, `crypto-0011`, `locators-0015`, `-0016`,
  `messages-0011`, `-0016`, `ordering-0001`, `-0003`, `-0005`, `-0022`,
  `-0025`.

**H. Later, ask first:** the TypeScript runtime layer (not started); model and
code tied by traces (report, recommendation 8); measurement (10). Of the ten,
1, 2 and 6 are done (2 and 6 on the branch only), 7 and 9 in part, the rest not.

## 6. Waiting on the owner

1. Whether the branch's work goes to `main` (A): the tool work and, since
   2026-12-06, the `ocapn` mutation evidence. Put to the owner on 2026-12-06
   with the next three items; no answer yet [session].
2. `ordering-flush-concurrent-shortening` (hole `ordering-0025`), after B;
   `e2e-reference-fifo` (the guarantee's wording goes beyond the pinned draft).
3. The decision-record proposals (C).
4. Two possible interop faults nobody has verified [session]: Syrup struct key
   order against another implementation; peer-locator field order against a
   third.
5. Not blocking: draft silences modelled as nondeterminism (`ordering-0003`,
   `-0005`, `-0022`); the all-promise chain workload (about 4.7M states);
   mixed flush settings; promise cycles and `break`; what "lands all the way
   through" means for the write-up; upstream reports once confirmed (PR #277
   covers resolution to a promise, not an object; `confirm-desc` names no
   existing label; `to-desc` that is not a resolver; the result in B).

## 7. Rules of the road

**The owner**
- Writes short. Restate your reading, its scope and its order in one line
  before spending. Session 1 had four misreadings; session 2 read "make it so"
  as all ten recommendations (eight agents) and put the documents after the
  code, when the owner wanted the published documents first.
- When a rule you set costs the owner time, offer the cheaper option (session
  2 held the documents back for the tool while the owner waited on them).
- Only what the owner said is `decided`; your choices are `convention`;
  upstream departures, interop, security and limits reachable by untrusted
  input are `needs-owner`. Records state the choice and its reason as
  consequences, never who chose it.
- A subagent's report is never the owner's approval. No pull requests unless
  asked; incremental commits; `main` only on the owner's word, each time.

**Separation of agents**
- Blind roles go through `workspace` (outside the repository) and `collect`.
  Otherwise give the agent a prepared directory outside the repository and
  tell it to read nothing else. A view records what it held, not what the
  agent read beyond it.
- Agents writing or checking the `ordering` model must not read
  `ocapn/research/` or `kumavis/ocapn-tla-plus`. Flush off must be exactly the
  pinned-draft model; one candidate protocol at a time.

**Verification**
- Re-run every agent's claimed result before merging, locking or calling it
  done; label unverified commits WIP.
- Check summaries and old handoffs against the primary text before repeating
  them: session 2's briefs carried a backwards description of the
  upstream-record drift and a wrong first name for a paper's author, both
  caught by the agents that read the sources.
- A model result holds for fixed workloads within bounds; say so every time.
  Absolute claims in spec prose ("never") are the commonest defect.

**Mechanics** [session, except what a file shows]
- Each task goes to an Opus subagent in its own worktree (`isolation:
  "worktree"`, under the git-ignored `.claude/worktrees/`); code agents commit
  per step on their branch. The coordinator merges into the main checkout,
  re-runs typecheck, the three suites, `spec:status` and each unit's `check`
  (TLC for `ordering`), then commits and pushes.
- Do not rewrite subagents' commit trailers; their briefs prescribe their own.
- A stop hook commits and pushes uncommitted files when the coordinator's turn
  ends; label such snapshots WIP, and if one lands between a lock and a
  selective change, pass `mutate --changed --ref <the commit holding the lock>`.
- Four cores: TLC, suites and mutation contend; a mutation timeout counts as a
  kill. Check for leftover `node --test` and `java` processes.
- `mutate` and `compare` refuse `tla` units; a `tla` selective lock has no
  mutation gate. A member added to an exported type changes the Contract and
  forces the reimplementation tier.

## 8. The write-up

The owner wants a post on the experience: what went well and what did not,
suggestions, further exploration, token usage per kind of task, candid about
the coordinator's mistakes. It was to follow "op:flush lands all the way
through"; confirm that, the audience and the length before drafting.

- Material: `blog/notes.md` (append only; a section per session) and
  `blog/agent-usage.tsv` (86 session-1 rows, about 19.9M tokens; 50 session-2
  rows, about 13.0M by plain sum; three rows are cumulative figures of resumed
  agents, so the sum counts some work twice). Append new rows. Figures are harness-reported, not billed; coordinator usage is
  unmeasured.
- Positioning: the report's last section, summarized in `blog/notes.md`
  (session 2). It advises publishing after the first project is green.
- The owner found space-time diagrams the most useful artifact of the earlier
  TLA+ attempt; render one or two from `ocapn/gen/ordering/traces/`.

## 9. What the next agent should watch for

- **The blind check's report**: keep its own labels (run, partial, not
  run); a queued run is not a result.
- **Flush on**: deadlock needs a promise cycle, which no workload has;
  require the witnesses (a flush happens, a message queues during it, the
  concurrent case is reached); a result under only one of hold and
  forward-at-once (`ordering-0022`) is not a result.
- **State-space growth**: `pp3` runs reach 4–7M states; restrict workloads
  and say what is excluded rather than weaken rules.
- **Documents behind the tool**: where a document and the tool disagree, the
  tool and its tests are the reference.
- **Environment** (session 1): Java and GitHub releases for TLC; codeberg.org
  and erights.org unreachable; no GitHub issue API for `ocapn/ocapn`.
