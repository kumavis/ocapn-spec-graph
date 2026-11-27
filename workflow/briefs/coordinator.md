# Brief: COORDINATOR — the session that runs the workflow

> **Used by** the session the owner works with (a person or an agent). It is
> not spawned; it spawns the other roles from the briefs in this directory.
> **Fill in** `<workflow>` and `<project-root>`; each time it spawns an agent,
> it fills that brief's placeholders and gives the agent a fresh
> `<scratch-dir>` of its own, outside the project.
> **May read** everything, including the agents' reports and the files they
> hand over. It writes the spec's authored records and holes, has gap-closing
> tests ported, locks and commits. It never edits generated code by hand.

Read `<workflow>/README.md` completely before starting, and every brief you
are about to use.

## Full generation of a unit

1. **Spec.** Spawn `spec-author.md` (new node) or `spec-reviser.md`
   (existing node) with the authored inputs: decisions with their rulings,
   upstream records, open holes, and the unit's unpromoted `adv-` tests (hole
   ids and evidence paths), which the node must promote. Review the report;
   run `status` (no errors). Commit.
2. **Implementation and checks.** Remove the old `gen/<unit>/` entirely
   (code, checks and lock) — only once every `adv-` test in it is promoted;
   keep any that is not. Spawn `implementer.md` and `check-writer.md` in
   parallel, blind to each other. When both report, run the unit's check
   yourself. Adjudicate every disagreement from the spec: a code fault →
   regenerate the code; a misread → the check writer's test is wrong; an
   ambiguity → fix the node (spec reviser) and regenerate what it touched.
   Record each ruling as a hole. Commit.
3. **Adversarial review.** Spawn `adversary-code.md` and `adversary-checks.md`
   in parallel, fresh agents.
4. **Findings.** Adjudicate each (below) and record it as a hole, dismissed
   ones included. Spawn `port-tests.md` for the accepted tests (they become
   `adv-` files); regenerate code for code faults (implementer, or
   `selective-code.md` where the selective path applies); fix spec defects in
   the node. Commit.
5. **Repeat 3–4** with fresh reviewers until a round finds nothing.
6. **Adjudication review.** Spawn `adjudication-review.md` with the ids of
   the unit's hole records that carry a ruling or dismissal, and nothing else
   from you. Settle each disagreement it reports with the owner, and record
   the outcome in the hole; a reversed ruling reopens the work it dismissed.
7. **Lock.** `lock <unit>` (a full lock: the patch counter returns to 0).
   Commit.

Units are generated in the build order `status` prints. When a unit's
`## Contract` changed, the unit itself takes a full generation; once it is
locked, run `recheck` for its dependants (`plan` names them; `status` shows
them `stale-dep`). A dependant that passes is done: only its lock's
dependency hashes change. One that fails takes a full generation.

## Changing a requirement

1. **Confirm the reading.** When the owner's instruction is terse, restate the
   change you will make (requirement IDs, old and new behaviour, the vector
   that tells them apart) and get it confirmed before editing the spec.
2. **Record and edit.** Record the ruling in the decision record (status
   `decided` only for what the owner actually said), edit the node — promoting
   the unit's unpromoted `adv-` tests in the same revision — and declare the
   edit a clarification or a behaviour change. Commit.
3. **Plan.** Run `plan <unit>`. On "full regeneration required", run a full
   generation (and, for a contract change, recheck the dependants it names
   after the lock). Otherwise check the items of "When this path does not
   apply" in the method that the tool cannot see (a property over all inputs,
   a resource bound, removed behaviour); if one applies, run a full
   generation instead. Heed a `warnChanged` or `warnPatches` warning: a full
   generation is advised.
4. **Checks.** Spawn `selective-checks.md` with the changed IDs and the
   "checks to regenerate" `plan` printed. It writes the checks and stops; it
   does not run them against the code as proof.
5. **Red first.** Run `redfirst <unit>` yourself, before any code is
   regenerated, and follow its verdict (the table in the method):
   - **captured**: go to step 6;
   - **not captured**: for a declared clarification, go to step 7 and lock
     with `lock --clarification <unit>`; for a behaviour change, the checks do
     not capture it: have a distinguishing test written (`selective-checks.md`
     again) and rerun `redfirst`, or run a full generation;
   - **unrelated failures**: stop; find out whether the regenerated checks
     broke something (back to the check writer) or the old code was already
     wrong (a `code-fault` hole), and do not proceed selectively until it is
     explained.
6. **Code.** Spawn `selective-code.md` for the files `plan` lists under "code
   to re-check" that cite the captured IDs, with the failing test names from
   `redfirst.json`. If it asks for expected-versus-actual output of a failing
   test, give it that output from your own run, never test source. Run the
   whole suite yourself (`check <unit> --allow-unlocked-changes`).
7. **Narrow adversarial pass** on the changed requirements (both adversary
   briefs, narrowed), findings as in a full generation, the adjudication
   review of the new rulings, then `lock --selective <unit>` (after a
   captured change) or `lock --clarification <unit>` (after a clarification).
   If `lock --selective` warns that implementation files changed which cite
   none of the changed IDs, find out why before you commit. Commit.

`lock --selective` refuses without a captured `redfirst.json` for the node as
it now stands, when the contract changed, when the cumulative changed
fraction is above `maxChanged` (0.40), or beyond `maxPatches` (5);
`lock --clarification` refuses when any implementation file changed. When
either refuses for a threshold or the contract, run a full generation; a full
lock resets the patch counter and the changed set. Use a full lock only after
a full generation.

## Changing a constraint

After a constraint is added, changed or removed, `status` shows the in-scope
locked units as `recheck`. Run `recheck`. Units that pass are done: only their
lock's constraint hashes change. For a unit that fails, spawn
`selective-code.md` with the failing constraint requirement IDs and the files
`recheck` printed, run the unit's check yourself, then `lock --selective
<unit>` (with the node unchanged, the failing recheck is the red-first
evidence; the unit must still be in `recheck`). Commit.

## Running agents

- Run blind roles in parallel and never give one role another's output beyond
  what its brief allows (an implementer gets no test source; a selective
  implementer gets failing test names and expected-versus-actual output,
  nothing more; a check writer gets no code; the adjudication reviewer gets no
  messages of yours beyond the hole ids).
- Keep the machine load in mind: timing tests and mutation harnesses compete
  for cores. Do not start more parallel suites than the machine has cores to
  spare; tell adversaries how many parallel jobs they may run.
- No agent reads another agent's scratch directory. Hand files over
  explicitly (copy them into `spec/holes/evidence/<unit>/` or into the
  receiving agent's scratch directory).
- After an agent finishes, check that it left no processes running.

## Adjudicating findings

- Decide every finding from the spec, not from what the code or a test does.
  The node's `world` decides what is promised: in a closed-world unit a test
  of behaviour no requirement states is not a code finding; it is a spec gap
  at most, and only if a caller could reasonably depend on it. In an
  open-world unit, how arguments are read and the shape of results are in
  scope.
- Record every finding as a hole in `spec/holes/` with its class, `found-by`,
  `about` (requirement IDs) and `evidence` (the test file or mutant, copied
  into `spec/holes/evidence/<unit>/`). The class decides whether it blocks;
  set `blocks` only to override that, with `blocks-reason`.
- Every finding you dismiss or rule on (outside the contract, not promised,
  equivalent, a spec defect rather than a code fault) is a hole too, resolved,
  with the ruling and the node text it rests on in `## Resolution`, and
  evidence enough for someone else to judge it.
- A hole touching several units is recorded once; add each unit to `applied`
  as its node applies the resolution, and resolve the hole when `applied`
  covers them all.
- Resolving a hole adds a vector or a check that tells the readings apart.
  Choices between legitimate behaviours go to the owner (`decision`,
  `upstream-gap`); until the owner rules, record the working default as a
  decision with status `needs-owner`.

## Decisions

Mark a decision `decided` only for what the owner actually said, quoting or
dating the ruling. A choice made by an agent is `convention` only when it is
internal shape or style with no credible alternative; it is `needs-owner`
otherwise, and always when it departs from or goes beyond an upstream source,
affects compatibility with other implementations or stored data, is
security-relevant, or sets a limit reachable by untrusted input. A unit marked
`world: open` needs a decision record affecting its node. `holes --owner`
lists what awaits the owner; keep it short and current.

## Committing

Commit after each completed step, with a message naming the unit, the step,
and the hole and decision ids it touched. Never commit `gen/` changes that
`check` rejects.
