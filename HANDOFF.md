# Handoff

Written 2026-11-27 by the coordinating agent at the end of a long session, for
whoever picks this up next (agent or person). Read this, then
`workflow/README.md` (the method), then `ocapn/research/owner-decisions-flush.md`.

## 1. What this project is

The product is `workflow/`: a **spec-graph driven development** method and tool.
The spec is a graph of nodes; generated code is never fixed by hand; a spec
change invalidates and regenerates only what it touches; findings flow back into
the spec as hole records. `ocapn/` is one project that uses it: an
implementation of OCapN/CapTP from the draft specifications, in TypeScript, plus
a TLA+ model of message ordering. Keep the two cleanly separate: `workflow/`
must stay project-agnostic (a guard test enforces it).

The owner is kumavis. The agent's role so far: project manager and quality
control. Individual tasks go to subagents (Opus-class, general-purpose), each
with a role brief from `workflow/briefs/`. The coordinator writes the briefs'
fill-ins, verifies every result itself, rules on findings, and commits.

## 2. Where everything is

- `workflow/README.md` — the method. `workflow/briefs/` — one brief per role
  (spec-author, spec-reviser, implementer, check-writer, selective-checks,
  selective-code, model-author, property-writer, adversary-code,
  adversary-checks, adversary-model, adjudication-review, port-tests,
  coordinator). `workflow/constraints/` — constraint library.
  `workflow/tools/` — the tool (`specgraph.ts`, `mutate.ts`, `compare.ts`,
  `targets.ts`, `tla.ts`, `spacetime.ts`) and its tests (`tools/check/`).
- `ocapn/spec/` — nodes, constraints, decisions, upstream records, holes,
  `sources.json` (pinned upstream commits, including PR #277 as `ocapn-pr277`).
- `ocapn/gen/<unit>/` — generated code or model, `check/`, `lock.json`,
  evidence (`traces/` with JSON traces and SVG space-time diagrams for the
  TLA+ unit; `compare.json` for `messages`).
- `ocapn/research/` — `op-flush.md` (protocol research), `flush-design.md`
  (design input, unchecked, written for a parking rule that was later dropped),
  `owner-decisions-flush.md` (the owner's decisions in their own words),
  `flush-prototype/` (evidence for hole `ordering-0025`), `reviews/` (adversarial
  reviewers' witness properties), `prior-tla-attempt.md` (post-mortem of the
  owner's earlier attempt — coordinator only).
- `blog/notes.md`, `blog/agent-usage.tsv` — material for the write-up (section 8).

Commands (from `ocapn/`): `npm run spec:status`, `spec:plan -- <unit>`,
`spec:redfirst -- <unit>`, `spec:lock -- [--selective|--clarification] <unit>`,
`spec:recheck`, `spec:mutate -- <unit> [--changed --ref <sha>]`,
`spec:compare -- <unit> --ref <sha>`, `spec:holes`, `spec:fetch-upstream`,
`spec:fetch-tools` (downloads TLC into `.tools/`; needs Java), `npm run check`.
Tool tests (from `workflow/`): `npx tsc --noEmit -p . && node --test "tools/check/**/*.test.ts"`
(285 tests, about two minutes; quoted glob is required on Node 22).

Reference clones used in the session lived outside the repo and may be gone in a
new environment: the OCapN drafts (pinned commit
`d05fd192be530b448e6d80c14714b9ff16644c4e`; PR #277 head `054a400`), Endo
(`endojs/endo` master `04974c80`), the Python test suite, and
`kumavis/ocapn-tla-plus`. `spec:fetch-upstream` restores the hash-checked ones
into `ocapn/.upstream/`.

## 3. State right now

`spec:status`: **4 fresh, 1 stale-body**. Tool tests 285/285. Project check
passes for the four fresh units.

| Unit | Target | State |
|---|---|---|
| syrup | ts | fresh; 568 checks; one selective patch (string length cap) |
| crypto | ts | fresh; 275 checks |
| locators | ts | fresh; 977 checks |
| messages | ts | fresh; 462 checks; includes `op:flush` wire record (PR #277 shape); blind reimplementation, comparison with previous generation clean |
| ordering | tla | **stale**: locked model is the pinned draft with no ordering fix (196 checks, nine workloads, end-to-end guarantee violated in six). The node has since been revised to add `op:flush` (**unreviewed**); model and checks are **not** regenerated |

Decisions: 98 (63 decided by the owner, 33 conventions, 2 awaiting the owner).
Holes: 10 open, none blocking, 91 resolved. 25 upstream records show "changed"
(hole `shared-0010`: CapTP records still pinned to an older commit).

## 4. What happened, in order

1. Method and tool built on four TypeScript units (syrup, crypto, locators,
   messages), each through spec author → blind implementer and blind check
   writer → adversarial code and check review → holes → lock, two to three
   generations each.
2. Workflow separated from the OCapN project; repo moved to
   `kumavis/ocapn-spec-graph`.
3. Tool grew the change tiers: per-requirement hashes, `plan`, `redfirst`,
   selective and clarification locks, `recheck`, `mutate`, `compare`, the
   selective lock's mutation gate. First real selective patch: syrup string cap.
   That run exposed two tool faults (a crashed test counted as red; a dependant
   left "fresh" while its test failed), both fixed.
4. TLA+ added as a second target (TLC, expected-violation checks, traces,
   space-time diagrams). `ordering` node authored for the pinned draft with no
   fix. Generation 1: 55/55 on first contact between blind model and blind
   properties. Adversarial review: counterexamples are real draft behaviour; 13
   of 23 mutants survived. Node revised; owner ruled on gifts; generation 2:
   142/142; second review: 20 of 69 survived (6 equivalent); node revised again
   and patched through the selective path (196 checks).
5. `op:flush`: research, design document, owner decisions, wire record landed in
   `messages` (first use of blind reimplementation + `compare`, clean).
6. `op:flush` added to the `ordering` node. The reviser's scratch prototype
   found the end-to-end guarantee **violated under PR #277's own
   concurrent-shortening rule**. The owner asked to commit the decisions and
   revisit the impact later. That is where the session stopped.

## 5. What is next

Do these in order. Stop for the owner where marked.

**A. Bring the owner the impact of the PR #277 finding (STOP for the owner).**
Read hole `ordering-0025`, decision `ordering-flush-concurrent-shortening`
(needs-owner) and the reviser's variant table. The claim: on a chain of three
promise-to-promise shortenings between two vats, the PR's rule ("continue to
forward the Holder's messages to the second Shortener until the flush response;
then pass that reference even if a shorter one is available") lets a later
message overtake an earlier one. One of five variants holds in all twelve
workloads (no forwarding after confirming; pass the shortest reference at
confirmation) and is the node's working default. This is **one agent's
prototype and its own reading of the PR's sentences**. Do not present it as
established, and do not suggest reporting it upstream, until step C has
confirmed it. The owner must decide: accept the departure, or keep the PR
verbatim and record the violation as expected.

**B. Full regeneration of `ordering` from the revised node** (the tool requires
it: Contract changed, 48% of requirements changed). Remove the old model and
checks first (history keeps them), then run `model-author.md` and
`property-writer.md` in parallel, blind to each other, to git history, to
`ocapn/research/` and to all scratch directories. Expect two configurations per
workload family: flush off (must reproduce today's nine state counts: 609, 143,
364, 2068, 22204, 176355, 537, 13866, 17904, and today's verdicts) and flush on
(end-to-end guarantee passes in all twelve workloads). Largest run reported:
about 412k states.

**C. Adversarial review aimed at the finding** (`adversary-model.md`). Ask it
to: reproduce the PR-verbatim counterexample independently from the PR text
(not from the reviser's prototype); check each step against PR #277 at
`054a400`; judge whether the reviser read "forward" and "prevent any other
messages" correctly; attack the working default (does it lose liveness, does it
break with hold versus forward-at-once, with mixed flush settings, with a
promise cycle); run fault injection. Only after this is the upstream question
ripe. Then lock.

**D. Flush in the TypeScript runtime.** There is no session/runtime layer yet;
`messages` only encodes and decodes. The runtime (passable values on
`@endo/pass-style` and `@endo/eventual-send`, netlayer, session, bootstrap,
handoffs, flush) is not started. It would be the unit the `ordering` model's
`models:` frontmatter points at, and is what "op:flush lands all the way
through" finally means. Ask the owner how far "all the way through" goes before
the blog post is due.

**E. Housekeeping, any time:**
- Record the `messages` implementer's five reported node silences as
  clarification holes (signing throwing a syrup error; verify "never throws";
  typed values outside their types; `null` options; retention through an
  error's stack trace).
- Add `ORD-FL-2`, `ORD-FL-3` to `affects` of `spec/upstream/captp-pr277-op-flush.md`.
- Run `spec:mutate` on `messages` (its lock warned there are no results) and on
  the other units in full (only samples were run).
- Open holes: `syrup-0026`, `locators-0015`, `locators-0016`, `messages-0011`,
  `shared-0010`.
- `adv-` tests in the TypeScript units still need promoting into their nodes.

## 6. Waiting on the owner

1. PR #277 concurrent shortening: accept the node's departure or keep the PR
   verbatim (`ordering-flush-concurrent-shortening`, hole `ordering-0025`).
2. Wording of the end-to-end reference FIFO guarantee, which goes beyond the
   pinned draft (`e2e-reference-fifo`).
3. Not blocking: draft silences modelled as nondeterminism (`ordering-0003`,
   `-0005`, `-0022`); whether to add the all-promise chain as a workload with a
   bigger TLC budget (about 4.7M states); mixed flush settings across sessions;
   promise cycles and `break`.
4. Possible upstream reports once confirmed: PR #277 does not cover resolution
   to an **object** (it does cover two vats); `confirm-desc` "MUST be a
   `desc:import`" names no existing label; the confirmation's descriptor is
   unspecified; behaviour when `to-desc` is not a resolver; the finding in A.

## 7. Rules of the road (learned the hard way)

**The owner**
- Writes short. **Restate your reading of an instruction before applying a spec
  change.** Four misreadings happened this session (see `blog/notes.md`); the
  last one made a state space infinite.
- Only what the owner actually said is a `decided` record. Your own choices are
  `convention`; anything that departs from upstream, affects interop, security,
  or a limit reachable by untrusted input is `needs-owner`.
- Never treat a subagent's report as the owner's approval.
- Wants incremental commits. No pull requests unless asked.
- "Thrown away" means the generated code affected by a spec change, not the
  whole build.

**Separation of agents**
- Implementer and check writer (model author and property writer) never see
  each other's output. Move finished agents' scratch directories out of reach
  (they were renamed to dot-directories) before starting the next blind agent.
- Agents that write or check the `ordering` model must not read
  `ocapn/research/prior-tla-attempt.md`, `ocapn/research/flush-prototype/`,
  `ocapn/research/reviews/` (property writers), or `kumavis/ocapn-tla-plus`.
  The owner asked explicitly that the new model not be shaped by the old one.
- A fix proposal may not change baseline semantics: flush off must be exactly
  the pinned-draft model. One candidate protocol at a time.

**Verification**
- Re-run every agent's claimed result yourself before locking or calling it
  done. Label unverified commits as WIP.
- Check claims taken from a research summary against the primary text before
  repeating them to the owner (the PR #277 two-vat claim was wrong as first
  relayed).
- A model result is within bounds and for fixed workloads. Say so every time.
- Absolute claims in spec prose ("never", "nothing else") are the commonest
  defect; reviewers find them.

**Mechanics**
- Child processes: everything goes through the tool's supervisor (process
  groups). Check for leftover `node --test` and `java` after agents finish.
- `mutate --changed` and `lock --selective` compare against the commit that
  holds the last locked generation. If a stop hook forces a WIP commit of the
  patched code, pass `--ref <that earlier commit>`; note it down first.
- Any node edit sends dependants to `recheck`; run `spec:recheck` after locks.
- `mutate` and `compare` refuse TLA+ units; a TLA+ selective lock has no
  mutation gate.
- Adding a member to an exported type changes the Contract section and forces
  the reimplementation tier even for a small change.

## 8. The blog post

The owner wants a post on the development experience of working with the spec
graph: what went well, what did not, suggestions for improvement and further
exploration, and, where possible, summaries of token usage per kind of task.
**It is due after `op:flush` lands all the way through** (confirm with the owner
what that means; see 5.D). Until then, keep taking notes.

- Material: `blog/notes.md` (themed notes plus a dated log; append, do not
  rewrite) and `blog/agent-usage.tsv` (per-agent tokens, tool calls, minutes).
- Refreshing the usage file: it was extracted from the session transcript's
  task-notification entries (`<summary>`, `<subagent_tokens>`, `<tool_uses>`,
  `<duration_ms>`). A new session has a new transcript: append its rows rather
  than regenerating, or the earlier rows are lost. At handoff: 86 runs, about
  19.9 million subagent tokens by plain sum.
- Caveats to state in the post: the figure is what the harness reports, not
  billed cost; a resumed agent reports a cumulative figure again, so a plain sum
  double-counts; the coordinator's own usage is not included and no figure for
  it is available.
- Be honest about the coordinator's mistakes and about what is unreviewed. The
  owner asked for what did not go well as much as what did.
- Things worth measuring for the post that are not yet measured: cost of the
  flush change per artifact and per tier; how many requirements, model lines and
  check lines changed; whether the expected-violation checks flipped to passing
  for the right reason; what the adversary found; how the selective tier's cost
  compares with full regeneration as a function of requirements changed.
- The owner found the space-time diagrams the most useful artifact of the
  earlier attempt; include one or two (render SVGs from `gen/ordering/traces/`).
- Ask the owner about audience and length before drafting. Write prose, not a
  changelog.

## 9. What the next agent should watch for

- **Whether the PR #277 finding survives independent reproduction.** If the
  blind model with the PR-verbatim rule does not reproduce it, the reviser
  misread the PR, and the node's "departure" is wrong.
- **Vacuity with flush on.** A guarantee that passes because no flush ever
  happens, or because the model can no longer shorten, proves nothing. The node
  asks for witnesses (a flush happens; a message is queued at the Holder during
  a flush; the confirmation arrives behind an earlier pipelined message; a
  second flush arrives while the first is outstanding). Check they are found.
- **Liveness of the working default.** It has no waits by the reviser's account;
  have the adversary look for a flush that never completes and for starvation.
- **Hold versus forward-at-once** (hole `ordering-0022`): Endo holds queued
  messages until a promise chain settles; the model allows both. A flush result
  that holds under only one is not a result.
- **State-space growth.** Largest workload is about 412k states with flush on;
  the all-promise chain is 4.7M and was left out. If a run exceeds a few
  minutes, restrict the workload and say what is excluded; do not weaken rules.
- **Node size.** The ordering node is 1,354 lines. A contract detailed enough
  for two blind agents approaches a model in prose. If the next revision grows
  it again, consider splitting the node (routing; handoff; flush) so changes
  have a smaller blast radius. That is the point of the graph.
- **Tool gaps showing up as method gaps**: no mutation or comparison for TLA+;
  thresholds (25% warn, 40% refuse, 3 and 5 patches) are guesses; additive
  Contract changes force the expensive tier.
- **Environment**: Java and network access to GitHub releases are needed for
  TLC; codeberg.org and erights.org were unreachable; GitHub issue APIs were not
  available for `ocapn/ocapn` (public pages only).
