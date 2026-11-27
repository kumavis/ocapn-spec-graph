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
