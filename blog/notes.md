# Notes for the write-up (not the post)

Running notes, appended as things happen. The post is written after `op:flush`
lands end to end. Usage figures are in `agent-usage.tsv` (see caveats at the end).

## The idea as it started

- "Extreme" spec-driven development: the code is never wrong, only the spec is;
  generated code affected by a spec change is thrown away and regenerated.
- The spec is a graph, so a change has a minimal blast radius, and each piece of
  code is linked to the spec parts it realises.
- Goals the owner stated along the way: no doc–code drift; not being stuck on
  the current implementation; spec iteration able to drive architectural change;
  an adversarial review loop as part of implementation; a protocol for flowing
  spec holes back into the spec; a graph of arbitrary depth.
- Reframing midway: the workflow is the product; the OCapN spec graph and the
  OCapN implementation are one project that uses it and must stay separate.

## What exists now

- `workflow/`: method document, role briefs, constraint library, the tool
  (status, check, lock in three forms, recheck, plan, redfirst, mutate, compare,
  trace, impact, holes, fetch-upstream, fetch-tools, diagram).
- `ocapn/`: four TypeScript units (syrup, crypto, locators, messages) and one
  TLA+ unit (ordering), with decisions, upstream records and holes as nodes.

## What went well

- Blind split (implementer and check writer never see each other's output).
  Agreement on first contact is real evidence. TLA+ generation 1: 55/55 on first
  run; generation 2: 142/142, with state counts matching the spec reviser's
  independent predictions exactly.
- Adversarial review found things nothing else did. In the final TypeScript
  generations: no code faults, 28 check gaps, several spec defects. In TLA+
  generation 1: 13 of 23 injected faults survived the checks, one real spec
  defect (a listener that is never answered), four rule branches no workload
  reached.
- "Are the counterexamples real?" The reviewer walked each reorder trace against
  the pinned draft, step by step, and found each step licensed. This was the
  failure mode of the owner's earlier TLA+ attempt (violations produced by the
  model's own invented behaviour).
- Holes as records with a class and a ruling. Findings did not get lost, and
  owner decisions are distinguishable from the coordinator's conventions.
- Expected-violation checks: "this bad behaviour is reachable" becomes a passing
  check, and a guard against vacuous passes.
- Space-time diagrams generated from the model checker's traces, coloured by
  application reference, with out-of-order deliveries marked.
- Selective path, first real use (string length cap): two-line patch, 13 new
  failing tests on old code, 9/9 changed-line mutants killed.
- One spec graph, two languages: the TLA+ unit goes through the same lock,
  staleness and plan machinery as the TypeScript units.
- Owner rulings were cheap to apply: "promises and answers can be gifts" went
  from a sentence to a regenerated, checked model in one revision cycle.

## What did not go well

- Coordinator misread terse owner instructions several times: "accept three" for
  `op:listen`; "we'll likely throw all this away"; a triage instruction turned
  into a standing rule; the answers-as-gifts sentence (the wrong reading made
  the state space infinite and needed an artificial bound, which was the clue).
  Lesson: restate the reading before applying a spec change.
- Absolute claims in spec prose ("never", "nothing else") are the commonest spec
  defect. The coordinator wrote one too.
- Tool bugs that only real use exposed: string constants blanked before reaching
  TLC; supervisor truncating large output by exiting before the write flushed;
  red-first counting a crashed test as capturing the change; a dependant staying
  "fresh" while its test failed because the dependency's contract text had not
  changed.
- Old-format locks blocked the selective path until every unit was re-locked.
- Orphaned test processes from finished agents slowed the machine; led to
  process-group supervision.
- First spec graph was too coarse; first SVG of the graph was sent without being
  looked at.
- TLA+ compromise: the model checks every interleaving of nine fixed workloads,
  not every program. A nondeterministic application blew up the state space. The
  four-vat scenario is still out of reach.
- Nodes grow. The ordering node went from 713 to 918 lines in one revision; a
  contract that is sufficient for two blind agents is close to a model itself.
- Wall-clock: full mutation runs are roughly half an hour to an hour per unit;
  some check-writing agents ran over two hours.
- Mid-task snapshots: the stop hook forced commits of unverified agent work,
  which then had to be labelled WIP and could confuse an agent reading `git log`.
- External sources not reachable from the sandbox (collapsed issue comments,
  codeberg, erights.org).

## Method observations

- Three tiers for a change (selective patch; blind reimplementation with
  comparison; full regeneration) and thresholds for choosing between them
  (patch count, fraction of requirements changed). Thresholds are guesses so far.
- Red-first proves the new check rejects one wrong program (the old one).
  Mutation of the changed lines is what shows it rejects near misses; hence the
  selective lock refuses without it.
- Closed-world rule (what a contract does not state is outside it) removed a
  large class of findings that were about hostile callers the unit never has.
- Tests written by an adversary who saw the code are kept but must be promoted
  into the node, so the next blind check writer derives them from the spec.
- Lock is mechanical; independence is required of adjudication, not of locking.
- A clarification to any node now costs one recheck run of each dependant.
- The model author and the property writer both produce useful spec feedback as
  a by-product ("the contract was not enough to write this without seeing the
  other side").

## Ideas for improvement and further exploration

- Mutation for TLA+ models (weaken a guard, expect a property to fail); the
  adversary did this by hand with good results.
- Comparison of two model generations (refinement check) — not built.
- Vector rows citing requirement IDs everywhere, so red-first never reports
  "unrelated failures" for project tests.
- Nondeterministic workloads with symmetry reduction or a state constraint,
  instead of fixed programs; the four-vat concurrent-shortening scenario.
- Linking the two languages: model-checker traces promoted to vectors that the
  TypeScript runtime replays.
- Measuring the thresholds instead of guessing them.
- A third target language to test whether the target interface is really small.
- Runtime layer in TypeScript, then the Python test suite and live interop.
- Cost accounting per tier: what a selective patch costs against a full
  regeneration, as a function of requirement count.

## Open items the post should report honestly

- Guarantee wording goes beyond the pinned draft (owner sign-off pending).
- `op:flush` exists upstream only on PR branches, in incompatible shapes.
- TLA+ selective locks skip the mutation gate (not supported for that target).
- CapTP upstream records still pinned to an older commit in 25 cases.

## Usage data caveats

- `agent-usage.tsv` holds what the harness reported per delegated agent:
  tokens, tool calls, minutes. What exactly the token figure counts is not
  documented to me; present it as reported, not as billed cost.
- An agent resumed with a follow-up reports again with a cumulative figure, so
  a plain sum double-counts those runs.
- Coordinator usage is not included; no figure is available for it.
- At the time of writing: 76 runs, about 17.3 million subagent tokens by plain
  sum. Rough sizes: implement a unit 140–210k; write its checks 200–390k;
  author or revise a node 170–400k; adversarial review 160–280k; tool-building
  tasks 190–470k; the string-cap selective path about 370k in total, of which
  the code patch was 87k.

## To add after op:flush

- How much of the node, model, properties and TypeScript changed; which tier the
  tool chose; whether the expected-violation checks flipped to passing for the
  right reason; what the adversary found; total cost of the change.

## Log: TLA+ baseline, second review round (selective path on a model)

- Review of generation 2: 69 mutants, 49 killed, 6 equivalent, 14 gaps; no model
  fault; no reachable defensive guard. One coordinator ruling (that a state
  witness pinned the route/notify order) was refuted by the reviewer: identical
  reachable state sets, so only a step-level witness can tell the orders apart.
- The reviewer compared the node with Endo and found a place where the node
  modelled only one of two readings the draft allows (forward queued messages at
  once, or hold until the promise chain settles). Both are now modelled.
- The revision was written to leave the Contract section alone, and the tool
  offered the selective path: 15 of 73 requirements changed (21%). Red-first on
  the old model: 195/196, only the new hold witness failing, as the reviser and
  the check writer had each predicted. Model patch: one file, about 40 lines.
  Locked with 196 checks. Agents: reviser 249k tokens, check writer 151k, model
  patch 143k. For comparison the full regeneration of generation 2 was
  reviser 344k (cumulative), property writer 142k, model author 181k.
- TLA+ selective lock had no mutation gate (not supported for that target).
- Owner correction: PR #277 does cover two vats (Holder may be the Terminator);
  what it leaves out is resolution to an object. The coordinator had stated this
  wrongly from a research summary and corrected it after reading the PR text.

## Log: op:flush wire record in the TypeScript messages unit (middle tier, first use of compare)

- Node change: one new operation, 3 of 41 requirements (7%), ten vectors. The
  exported `Op` union changed, so the Contract section changed and the tool
  refused the selective path. Used the middle tier: blind reimplementation of
  the code, checks regenerated only for the changed requirements, then compare.
- The new code is structured differently from the old (nine files, not seven).
- compare, old generation against new: 2000 cases, 1535 same, 465 explained by
  the changed requirements, 0 unexplained; old checks on new code: 0 failures;
  new checks on old code: 26 failures, all citing changed requirements, 0
  findings. Verdict clean. Bench: one walk 1.6x slower (noted, under the 2x
  threshold).
- The implementer's first run failed three tests, all real faults in its own
  code, fixed from test names and expected-versus-actual only (a stored error's
  stack trace keeping a 160 MiB payload alive; reading the caller's chunk in
  place while a callback mutated it).
- A constraint (no uncommented casts) caught the check writer's new file; sent
  back to its author, fixed by removing the casts.
- Agents: reviser 200k tokens, check writer 289k (cumulative, incl. the fix),
  implementer 271k. A 7% requirement change cost about 760k tokens in this
  tier, mostly because the whole unit's code is rewritten and the check
  generators had to learn the new operation everywhere.
- Observation: "a type gained a member" forcing the Contract-changed path is
  blunt. An additive Contract change with no dependants could have been a
  selective patch; worth a tool rule.

## Log: op:flush added to the ordering node (spec revision only; not yet regenerated)

- The reviser was told to prototype before finalising and not to patch silently.
  Its prototype found the end-to-end guarantee violated under PR #277's own
  concurrent-shortening rule (as amended by 7db1e2f) when three shortenings are
  chained, in a two-vat chain where every link is promise-to-promise, i.e.
  inside the PR's own trigger. Shortest traces 22 to 32 steps. Of five rule
  variants tried, one holds in all twelve workloads. UNREVIEWED: this is one
  agent's scratch model; it has not been through blind regeneration or
  adversarial review, and the reading of the PR's sentences is the agent's.
- Flush off reproduces the pinned-draft model exactly (nine state counts and
  all verdicts unchanged) — the constraint that a fix may not change baseline
  semantics held.
- The owner had accepted "no parking, follow the PR" an hour earlier on the
  coordinator's recommendation; the model contradicted that recommendation
  within one revision. Decisions were committed before the impact was known, at
  the owner's request, and the impact is revisited separately.
- Size: node 1,051 → 1,354 lines; 45 of 93 requirements changed (48%); Contract
  changed; tool verdict: full regeneration.
- The reviser also caught a false claim the previous revision had made (two
  whole orders reach the same states as every interleaving: false in one
  workload, 17,828 against 17,904).

## Log: end of session (handoff written)

- State at handoff: four TypeScript units fresh (messages includes the op:flush
  wire record); the TLA+ ordering node carries the op:flush revision,
  unreviewed, model and checks not regenerated. See `HANDOFF.md`.
- New notes for the post:
  - The owner chose to commit decisions first and assess impact later. The
    decision log (`ocapn/research/owner-decisions-flush.md`) records each
    question as asked next to the answer, because several answers were one word
    and only make sense with the question.
  - A coordinator recommendation ("follow the PR's concurrent-shortening rule")
    was accepted and then contradicted by the model inside one revision cycle.
    The method made that cheap to find; it did not stop the recommendation from
    being made on a hand argument.
  - Scale of the session: 86 delegated runs, about 19.9M subagent tokens by
    plain sum, of which the TLA+ work from tool support to the flush revision is
    roughly a quarter.
  - Blind agents repeatedly predicted each other's results exactly (state
    counts, which single check would fail red-first). That agreement is the
    strongest evidence the method produces, and it costs two agents per unit.
  - Stop-hook commits of half-finished agent work happened about ten times; the
    selective path's "compare against the last locked commit" needed a manual
    `--ref` each time. A tool-recorded "last locked commit" would remove that.
  - Renaming finished agents' scratch directories is how blindness between
    agents was enforced. It is a convention, not a mechanism.

## Session 2 (2026-12-01 to 2026-12-06): the method published, separated and compared

A different coordinating agent. The owner's instructions, in order and in
short: review the repository; recommend how to adopt the method in a new
repository "from scratch or from an existing project" by pointing an agent at
one document, published as a GitHub Pages link; a guide to writing spec text
("'user said x' and 'same as endo' doesnt make sense here"); research whether
the method has precedent, then deep research and recommendations, then "make
it so"; "clear separation in the general spec-graph workflow protocol and the
ocapn project (typescript, TLA+ are ocapn specifics)"; "implementation is
lower priority than" the published protocol; then main, and an update summary
for projects on the previous version. Mid-session: "guess im just confused why
its such a big effort and taking sol ong".

### What went well

- One URL for an agent: the site (landing page, `llms.txt`, `llms-full.txt`,
  raw files, reproducible tarballs with checksums) and `ADOPTING.md` were the
  session's first two working commits. Each document was proven by doing:
  `ADOPTING.md` followed in scratch repositories, `UPGRADING.md` by migrating
  a project built with the previous published version (byte-identical check
  output, no lock rewritten), `init` followed in four layouts.
- The protocol/target separation, ten code steps over two stages, changed no
  output of the first project: before and after each step, `status --json`
  and `check --json` of all five units were compared (timings normalised),
  lock hashes stayed unchanged, and the real checks were re-run (568, 275,
  977, 462, and 196 TLC checks with the same 20 expected-violation rows). A
  byte-identical baseline turned a large refactor into a series of mechanical
  yes/no checks.
- A toy third target (plain text units) now runs the core's own tests, and a
  copy of `workflow/` with no reference target beside it passes them. That is
  the test of whether the target interface is small, which session 1 listed as
  an idea.
- The ten gate holes were closed with regression tests, and the reviewer's
  original bypass experiments, re-run against the fixed tool, were each
  refused.
- The writing guide, run against the project's own corpus, found what the
  owner had objected to: its search flagged 55 files, then 196 once sharpened.
  Rewriting all 98 decision records found records that had drifted from the
  nodes they shaped (five in `messages`; nine in the locators group and four
  more elsewhere still stating a choice their own appended rulings had
  reversed; one contradicting a requirement). That led straight to review
  stamps for records.
- Re-pinning 25 upstream records took `status` from 25 "changed" to 0.
- Research recommendations turned into tool features cheaply (about 300k
  tokens each): blind views and provenance, review stamps, size warnings,
  `init` and `doctor`.
- The blind check of the session-1 PR #277 finding, given only the PR text,
  the pinned draft, the pre-flush node and the locked model, reproduced the
  violation independently (interim result; see `HANDOFF.md`).
- Agents that read primary sources corrected the coordinator's briefs twice.

### What did not go well

- Coordinator mistakes:
  - Read "make it so" as a mandate for all ten recommendations at once and
    started eight agents; the owner's priority was the published protocol
    documents. Scope and order should have been restated in one line first.
  - Read the separation instruction as a code refactor as well as a document
    change, and sequenced the document split after the code; the owner had to
    say the documents were the priority, and asked why it was "such a big
    effort". The separation (design, document split, two code stages,
    corrections) took about 3.2M subagent tokens, roughly a third of the
    session.
  - Held to the owner's earlier "documents and tool go to main together" while
    the owner was waiting on the documents; offering "publish the documents
    first" sooner would have saved the owner's time.
  - Described the upstream-record drift backwards in a brief (copied from the
    session-1 handoff, which had it backwards: the records quoted a newer
    draft than their pin, not an older one), and gave a wrong first name for a
    paper's author in another brief. The agents reading the sources caught
    both.
  - Rewrote one subagent's commit trailers to the coordinator's own line
    before merging; the subagents' briefs prescribe a different line, and later
    merges left theirs alone.
- Stage 1 of the code separation was merged before the coordinator's own
  verification finished (`a709a2c` says so in its message); the verification
  passed afterwards, but the order was wrong.
- A pause by the owner cut work mid-step: a WIP commit of unverified code
  (`dce9b8b`), a saved bundle and an unrun draft, and the blind check stopped
  with part of its runs queued. Its TLC metadata (2.1 GB) was deleted for
  space, and its working directory is outside the repository.
- The 4-core machine: two timing-sensitive TLA+ tests failed once under load
  and passed alone; mutation runs (where a timeout counts as a kill) could not
  share the machine with TLC or the suites, so full mutation runs were never
  done.
- The site was first published (2026-12-01) with five documented, unfixed gate
  bypasses; the research report called this out, and the fixes shipped the
  next day.
- The decision-record rewrite surfaced about ten `decided` records that were
  delegated "PM judgment" on limits and interop, not the owner's words:
  session 1's rule ("only what the owner said is decided") had leaked. The
  proposals still wait on the owner, and the first project is still not green
  (`ordering` stale).
- "Spec graph" is not a new term (below).

### Method observations

- Spec text written for blind agents attracts history and attribution
  ("decided — X does the same"); a writing guide with a mechanical search, run
  against the real corpus, is what finds it.
- Records that are not hashed into locks drift silently. The rewrite found
  the drift by reading; review stamps (per-link hashes, `suspect`, `review`
  with a role and a reason) now make it visible. Not yet baselined in the
  first project.
- Blindness was a convention (renamed scratch directories). It is now partly a
  mechanism: `workspace` builds the view, `collect` refuses changes outside
  the role's side and records provenance. It records what a view held, not
  what an agent read beyond it, and it has not yet been used on a real unit.
- The owner's "tests are sufficient" for the dependant-staleness gap became a
  tool behaviour (every lock runs its dependants' checks) rather than advice.
- Independent reproduction applied to a research finding both confirmed and
  complicated it: the blind check reproduced the violation, found a second,
  separate gap (under the PR's literal text, resolution to an object on
  another peer has no barrier at all), and proposed a fix different from the
  node's.
- Documents went stale faster than the tool changed: a correction pass after
  each code stage was needed to remove statements the code had made untrue.

### The research, for positioning the write-up

From `reports/Spec graph precedents and recommendations.md`:
- Inherited, to be credited: spec-as-source (Böckeler's taxonomy);
  per-requirement hashes are Doorstop-style suspect links applied to generated
  code; the blind split descends from Cleanroom's independent certification
  and AgentCoder's separate test designer; "never edit generated code" has its
  regulated analogue in qualified code generators. The name "spec graph"
  predates this repository (oco-adam's Spec Graph, February 2026; Grabowski's
  Spec Growth Engine, June 2026); spx has a test-gated hash lock over spec and
  tests; Jouaid a per-requirement selective-regeneration planner; AfterVibe
  blind re-implementation as a test of a spec; traceSDD the measured cost of
  requirement citations.
- Possibly new (no surveyed work combines them, and most have no direct
  precedent): a lock over generated files, contracts and constraints; tiers
  with drift thresholds; the red-first plus changed-line mutation gate;
  generation comparison that sorts differences into explained and unexplained
  by changed requirement; hole classes that block locks; a TLA+ model and an
  implementation generated blind from one graph.
- Stop claiming: that blind first-contact agreement (55/55, 142/142) shows
  correctness (it shows the text was unambiguous to these readers; adversaries
  and mutation found 13 of 23 and 20 of 69 faults the agreeing suites missed);
  that mutation "found real gaps every time" until the results are in the
  repository; that `fresh` means proven; "the code is never wrong" and "thrown
  away and regenerated" (the owner's position is that code is kept); a coined
  term; the PR #277 finding as established.
- The report's advice: publish after the first project is green, and report
  costs with the coordinator unmeasured. Its most distinctive suggestion: the
  method could publish the first measurements of what selective patching saves
  over regeneration, and of whether blind agreement predicts residual faults.

### Ideas for further exploration

- Adopt the method in the owner's new repository with `init`, from the
  published `ADOPTING.md` only, and log where the agent stalls.
- Usage logging by the tool, per role and tier, including the coordinator,
  instead of a hand-kept TSV with cumulative rows.
- Measure spec-review time against code-review time on the next changes.
- Additive contract changes (a type gains a member) without the middle tier.
- TLA+ model mutation; trace validation tying the model to the TypeScript
  runtime once it exists; TLC counterexamples replayed as test vectors.
- A different-vendor adversary for the hardest requirements (bounds,
  properties over all inputs).
- The agreement-versus-residual-faults statistic, which nobody has published.
- Record the last locked commit in the tool, so WIP commits stop needing a
  manual `--ref`.

### Usage, session 2

From the 39 rows appended to `agent-usage.tsv` (data rows 87–125):
- Plain sum: 10,964,432 tokens, 3,427 tool uses, 647 agent-minutes (agents ran
  in parallel; this is not elapsed time). Two rows are cumulative reports of
  resumed agents (the agnosticism audit; code separation stage 1); counting
  each of those runs once gives about 10.15M tokens over 37 runs. Session 1:
  86 rows, about 19.9M by plain sum.
- By kind of work (counted once): repository review 0.84M (four agents); new
  documents and the writing guide 1.57M; research 1.53M; record rewrites and
  re-pinning 1.42M; gate fixes and the separation design 0.70M; code
  separation 1.22M; document split and corrections 1.69M; three new tool
  features 0.92M; the blind check so far 0.28M (84 minutes before the pause).
- Rough per-kind costs:
  - A document split: about 260k per agent (four agents, 209k–303k, 1.05M in
    all, the consistency pass included); correcting the documents after the
    code moved: three agents, 634k.
  - A code refactor stage: stage 1 (six steps) about 543k across a pause and a
    resume, about 90k per step; stage 2 (four steps, one a large move) 673k,
    about 170k per step, 62 minutes, 319 tool uses.
  - A decision-record rewrite: about 12.5k tokens per record (1.23M for 98;
    10.9k to 14.9k by group, highest for `messages`). Re-pinning upstream
    records: about 7.6k per record (190k for 25).
  - A research thread: 147k–230k, about 180k on average (six threads, 1.08M);
    with the survey (217k) and the report writer (235k), 1.53M.
  - A tool feature with tests and document updates: 282k–397k (ten gate fixes
    397k; `init`/`doctor` 282k; `workspace`/`collect` 319k; review stamps 317k).
- For scale: a blind first generation of a TypeScript unit cost 580k–790k in
  session 1; the whole protocol/target separation cost about 3.2M.
- Caveats as before: harness-reported, not billed; coordinator usage not
  included and not available; the blind check's resumed run is not yet in the
  file, and when it reports its figure will be cumulative.

### 2026-12-06, later: mutation evidence for the four TypeScript units

- Every unit's suite was fully green and had been through adversarial review.
  A full mechanical mutation run still found 24 mutants, of 3,487, that
  violate a stated requirement and pass: 9 in `syrup`, 7 in `crypto`, 2 in
  `locators`, 6 in `messages`. None is a fault in the code.
- The raw scores (85% to 93%) say little: 341 of the 368 survivors are
  equivalent. The classification is where the work is, and it took one agent
  per unit about 10 to 13 minutes and 180k to 230k tokens each.
- The gaps cluster: boundaries one step from a tested value (U+0080 and U+07FF
  in UTF-8 length; 31 bytes where only 33 was tried; a valid key one byte
  pattern from the 40 rejected encodings), and time on a path where only
  memory was measured (pushes while values pile up behind a throwing callback,
  the same gap in two units written by different agents).
- Two adversaries, unasked, ran every survivor against hundreds of thousands
  of generated inputs to back their equivalence calls. That is worth putting
  in the brief.
- Re-locking after adding checks exposed a hole in the tool: a full lock
  erased the count of selective patches. Using the tool on a real unit found
  what its own tests had asserted as intended behaviour.
- The coordinator's sequencing mistake: classification agents ran while other
  mutation runs were still going, so timeouts in those runs are less
  trustworthy than they would be on a quiet machine. They were not re-run.
- Wall-clock: about 6.5 hours, nearly all of it mutation runs (each unit
  twice). Tokens for the round: about 1.4M across 9 agents.
