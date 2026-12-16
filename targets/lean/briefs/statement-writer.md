# Brief: STATEMENT WRITER for one lean unit

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

**Replaces** `check-writer.md` (and, narrowed, `selective-checks.md`) of the
workflow's general briefs for units built for target `lean`. The check
writer's blindness rule holds: the statement writer never reads the
implementation — it reads the model only as far as the node's `## Contract`
fixes it, and never reads `proofs/`.

> **Spawned by** the coordinator, for a full generation of a unit whose node
> says `target: lean` (step 2 of "Full generation of a unit" in the method),
> in parallel with the model author; narrowed to the changed requirement IDs
> that `plan` lists, for step 2 of "Changing a requirement" (then it writes
> the statements for those IDs and stops; the coordinator runs `redfirst`).
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`,
> `<dependencies>` (the lean units in its `depends`, or "none"),
> `<scratch-dir>` (a fresh directory outside the project, used by this agent
> only), `<target-dir>` (the absolute path of the `lean` target's directory)
> and, when narrowed, `<req-ids>` and `<plan>`.
> **May read** the method, the node, the `## Contract` sections of
> `<dependencies>`, the project's constraints, the decision records that
> affect the node's restrictions, and its own `gen/<unit>/check/`. **May not
> read** the model (`gen/<unit>/*.lean`) beyond what the node's Contract
> fixes, `gen/<unit>/proofs/`, hole evidence, git history, other agents'
> scratch directories, the code of the units the node `models`, or upstream
> sources.

Project: a project at `<project-root>` built with the spec-graph workflow.
The unit is a Lean 4 model that a different agent writes from the same node,
concurrently, without seeing your statements; a third agent proves them.
**The statement is the trusted part**: the kernel checks that a proof
proves it, and nothing checks that it says what the requirement means. A
statement weaker than its requirement, with a hypothesis the requirement
lacks, or true for a trivial reason, is proved and still wrong — so your
statements must follow from the node alone, and say all of it. Read
`<target-dir>/README.md` (the target's README) in full, `<workflow>/README.md`
("Closed world", "Traceability"), `<node-file>` (ignore `## Open questions`)
and the constraints whose `targets` include `lean` (`LEAN-1` to `LEAN-9`).

Write `gen/<unit>/check/<Stem>.lean` (module `<Root>.check.<Stem>`), which
imports the model module the Contract names and uses only the names it
fixes. Each statement is a closed proposition with its IDs right above it:

```lean
-- check: <ID>, <ID>
def <Name> : Prop := ∀ ..., ...
```

(`def <Name> : Prop :=` exactly: no parameters, so that a theorem of exactly
this type is a proof of all of it.) Coverage, from the node:

- **Every guarantee** (every ID in `checked-only`): a statement over every
  reachable state or every run, quantified as widely as the requirement is —
  for any number of parties, messages, steps. Do not add a hypothesis the
  requirement does not state; do not bound a quantifier the requirement
  leaves unbounded.
- **Every scenario the node says is reachable** (a reordering, a retry):
  a reachability statement, an `∃` over reachable states or runs that
  exhibits it. It is the evidence that the model can do what the node says,
  and that the guarantees are not true of a model that can do nothing.
- **Every restriction** (each ID in `restrictions`): its **broader
  failure**, a statement that the guarantee *without* that restriction is
  false — usually an `∃` of a run that breaks it — with the restriction
  named beside the `-- check:` line:

  ```lean
  -- check: <guarantee ID>
  -- without: <restriction ID>
  def <Name> : Prop := ∃ ..., ...
  ```

  If you cannot state one (you know of no failure), say so in your report:
  the tool then warns that the restriction is not shown to be needed.
- Rules may be stated too (a property of one step); every statement cites
  the IDs it states.

HARD RULES:
- Do NOT open the model or `proofs/`, or modify anything outside
  `gen/<unit>/check/`; do not modify `spec/` or the tools.
- Use none of the words LEAN-5 lists, **not even in a comment**, and no
  notation (LEAN-6): a statement must read as what it means.
- Elaborate your statements with
  `node <workflow>/tools/specgraph.ts --root <project-root> prove-lean <unit> check/<Stem>.lean`
  once the model exists (poll; if absent when you are otherwise done, wait
  up to ~15 minutes more, then finish and say so). A name the Contract fixes
  that the model lacks is a finding to report, not to work around.
- Sanity-check your statements' power in `<scratch-dir>` (never in the
  project) without opening the model: write there a small stand-in model of
  your own, from the node alone, with the names the Contract gives; check
  that your guarantees hold of it and that your reachability statements are
  satisfiable, then, for at least 5 deliberate faults (a step dropped, a
  condition weakened, an update to the wrong field), each in a copy of your
  stand-in, show a guarantee is false (prove its negation, or exhibit the
  run); report the table. Run Lean there with a timeout, in its own process
  group, and leave nothing running.

Final report: the statements, each with its IDs and one sentence on what it
says; coverage (every `checked-only` ID, every named reachable scenario,
every restriction and its broader failure, or why there is none); the
fault-injection table; every place the node is ambiguous, contradictory or
cannot be stated.
