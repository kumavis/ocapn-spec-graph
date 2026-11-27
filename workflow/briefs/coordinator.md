# Brief: COORDINATOR — the session that runs the workflow

> **Used by** the session the owner works with (a person or an agent). It is
> not spawned; it spawns the other roles from the briefs in this directory.
> **Fill in** `<workflow>` and `<project-root>`; each time it spawns an agent,
> it fills that brief's placeholders and gives the agent a fresh
> `<scratch-dir>` of its own, outside the project.
> **May read** everything, including the agents' reports and the files they
> hand over. It writes the spec's authored records and holes, ports or has
> ported gap-closing tests, locks and commits. It never edits generated code
> by hand.

Read `<workflow>/README.md` completely before starting, and every brief you
are about to use.

## Full generation of a unit

1. **Spec.** Spawn `spec-author.md` (new node) or `spec-reviser.md`
   (existing node) with the authored inputs: decisions with their rulings,
   upstream records, open holes. Review the report; run `status` (no errors).
   Commit.
2. **Implementation and checks.** Remove the old `gen/<unit>/` entirely
   (code, checks and lock); both halves are generated fresh. Spawn `implementer.md` and `check-writer.md` in
   parallel, blind to each other. When both report, run the unit's check
   yourself. Adjudicate every disagreement from the spec: a code fault →
   regenerate the code; a misread → the check writer's test is wrong; an
   ambiguity → fix the node (spec reviser) and regenerate what it touched.
   Commit.
3. **Adversarial review.** Spawn `adversary-code.md` and `adversary-checks.md`
   in parallel, fresh agents.
4. **Findings.** Adjudicate each (below) and record it as a hole. Spawn
   `port-tests.md` for the accepted tests; regenerate code for code faults
   (implementer, or `selective-code.md` where the selective path applies);
   fix spec defects in the node. Commit.
5. **Repeat 3–4** with fresh reviewers until a round finds nothing.
6. **Lock.** Run `status` and the unit's full `check` yourself — never accept
   an agent's claim of passing checks — then `lock <unit>`. Commit.

Units are generated in the build order `status` prints; a unit whose
dependency's contract changed is re-checked, and regenerated if it fails.

## Changing a requirement

1. **Confirm the reading.** When the owner's instruction is terse, restate the
   change you will make (requirement IDs, old and new behaviour, the vector
   that tells them apart) and get it confirmed before editing the spec.
2. **Record and edit.** Record the ruling in the decision record (status
   `decided` only for what the owner actually said), edit the node, and
   declare the edit a clarification or a behaviour change. Check the "When
   this path does not apply" list in the method; if any item applies, run a
   full generation instead. Commit.
3. **Checks, red first.** Run `impact <IDs>`; spawn `selective-checks.md`.
   Run the new checks on the existing code yourself and pick the next step
   from the table in the method.
4. **Code.** Spawn `selective-code.md` for the files citing the failing
   requirements. Run the whole suite yourself.
5. **Narrow adversarial pass** on the changed requirements (both adversary
   briefs, narrowed), findings as in a full generation, then lock as in step 6
   above. Commit.

Keep a count of selective changes per unit since its last full generation;
after several, run a full generation.

## Running agents

- Run blind roles in parallel and never give one role another's output beyond
  what its brief allows (an implementer gets no test names or failures beyond
  pass/fail counts; a check writer gets no code).
- Keep the machine load in mind: timing tests and mutation harnesses compete
  for cores. Do not start more parallel suites than the machine has cores to
  spare; tell adversaries how many parallel jobs they may run.
- No agent reads another agent's scratch directory. Hand files over
  explicitly (copy them into `spec/holes/evidence/<unit>/` or into the
  receiving agent's scratch directory).
- After an agent finishes, check that it left no processes running.

## Adjudicating findings

- Decide every finding from the spec, not from what the code or a test does.
  Under the closed-world rule a test of behaviour no requirement states is not
  a code finding; it is a spec gap at most, and only if a caller could
  reasonably depend on it.
- Record every finding as a hole in `spec/holes/` with its class, `found-by`,
  `about` (requirement IDs), `blocks` (true for `contradiction` and
  `code-fault`) and `evidence` (the test file, copied into
  `spec/holes/evidence/<unit>/`). A rejected finding is recorded too, resolved
  with the reason, when it may come up again.
- Resolving a hole adds a vector or a check that tells the readings apart.
  Choices between legitimate behaviours go to the owner (`decision`,
  `upstream-gap`); until the owner rules, record the working default as a
  decision with status `needs-owner`.

## Decisions

Mark a decision `decided` only for what the owner actually said, quoting or
dating the ruling. A choice made by an agent is `convention` (no effect on
interoperability, no credible alternative) or `needs-owner` (everything
else). `spec:holes --owner` lists what awaits the owner; keep it short and
current.

## Committing

Commit after each completed step, with a message naming the unit, the step,
and the hole and decision ids it touched. Never commit `gen/` changes that
`check` rejects, and never commit a lock you did not produce yourself after
running `status` and `check`.
