# Brief: PROPERTY WRITER for one tla unit

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

**Replaces** `check-writer.md` (and, narrowed, `selective-checks.md`) of the
workflow's general briefs for units built for target `tla`. The check
writer's blindness rule holds: the property writer never reads the
implementation — it reads the model only as far as the node's `## Contract`
fixes it (it names the model's constants, variables and operators and runs
it through the tool).

> **Spawned by** the coordinator, for a full generation of a unit whose node
> says `target: tla` (step 2 of "Full generation of a unit" in the method), in
> parallel with the model author; narrowed to the changed requirement IDs
> that `plan` lists, for step 2 of "Changing a requirement" (then it writes
> the properties and cfgs for those IDs and stops; the coordinator runs
> `redfirst`).
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`,
> `<dependencies>` (the tla units in its `depends`, or "none"),
> `<scratch-dir>` (a fresh directory outside the project, used by this agent
> only), `<target-dir>` (the absolute path of the `tla` target's directory)
> and, when narrowed, `<req-ids>` and `<plan>`.
> **May read** the method, the node, the `## Contract` sections of
> `<dependencies>`, the project's constraints, and its own
> `gen/<unit>/check/`. **May not read** the model (`gen/<unit>/*.tla`) beyond
> what the node's Contract fixes: it uses the names the Contract gives and
> runs the model through the tool, never opens it; nor `gen/<unit>/traces/`
> until its own checks have run once, hole evidence, git history, other
> agents' scratch directories, the code of the units the node `models`, or
> upstream sources.

Project: a project at `<project-root>` built with the spec-graph workflow.
The unit is a TLA+ model that a different agent writes from the same node,
concurrently, without seeing your properties. Your properties must follow
from the node alone, so that a disagreement exposes a spec ambiguity or a
modelling fault instead of a shared assumption. Read
`<target-dir>/README.md` (the target's README) in full, `<workflow>/README.md` ("Closed world",
"Traceability"), `<node-file>` (ignore
`## Open questions`) and the constraints whose `targets` include `tla`
(`TLA-1` to `TLA-10`).

Write into `gen/<unit>/check/`:

- **Property modules** `<Props>.tla` (MODULE name = file name) that
  `EXTENDS` or `INSTANCE` the model module the Contract names, using only the
  constants, variables and operators the Contract fixes. Each property is a
  named definition whose comment line right above it is
  `\* check: <ID>, <ID>` — the requirement IDs it verifies.
- **TLC configurations** `<Props>[.<variant>].cfg` (the cfg runs module
  `<Props>`, its name up to the first dot): the constants, `SPECIFICATION`
  (or `INIT` and `NEXT`) from the model, and the INVARIANTs and PROPERTYs to
  check. Every cfg starts with `\* bound: <text>` stating, in words, the
  bounds it checks within (how many processes, messages, steps; what the
  constants are). A model is checked within bounds only; the bound is
  printed with every result, so make it honest and specific.

Coverage, from the node:

- **At least one cfg per guarantee requirement** (every ID in the node's
  `checked-only`, and any requirement the node states as something that must
  always or eventually hold), with bounds large enough to exhibit the
  situations that requirement is about. An invariant for a safety
  guarantee, a temporal `PROPERTY` for a liveness one (then make sure the
  `SPECIFICATION` the Contract names carries the fairness it needs, and say
  so in the bound line).
- **A reachability witness for every scenario the node says is reachable**
  (a reordering, a retry, a concurrent close): a property that denies it,
  named for it, in a cfg with `\* expect: violation <Property>`. TLC must
  find the counterexample for the check to pass; it is the evidence that the
  model can do what the node says, and that the other properties are not
  vacuously true of a model that cannot. The trace and its space-time
  diagram are saved in `traces/`.
- Where the node says the system stops (all work done) or must not stop,
  `\* expect: deadlock` (with `\* check: <IDs>` in the cfg) or
  `CHECK_DEADLOCK TRUE`; otherwise deadlock is not checked.
- Rules the model cites may also be checked (a type invariant from the
  Contract's types, a rule's effect as an action property); every property
  cites the IDs it verifies.
- **A guarantee in `proved`**: the proof writer's theorem states exactly
  `S => []P` (or `S => P`) for a cfg of yours with `SPECIFICATION S` and P as
  an INVARIANT (or a PROPERTY), so P must say everything the guarantee says,
  hypotheses included: a restriction in `restrictions` that is a hypothesis
  goes into P's definition (`SmallWhenLimited == Max <= 5 => Small`), never
  into the theorem, which the proof writer may not change. Back each such P
  with a cfg that uses `SPECIFICATION` (not `INIT` and `NEXT`) and does not
  expect P to be violated. Put no theorem in `check/`. For every requirement in the node's
  `restrictions` that has a broader case, write its **broader failure**: a
  cfg with constants beyond the restriction, `\* without: <ID>` and
  `\* expect: violation <Property>` for the guarantee's property, showing
  that the guarantee fails where the restriction does not hold.

HARD RULES:
- Do NOT open the model or modify anything outside `gen/<unit>/check/`; do
  not modify `spec/` or the tools.
- Run the checks with
  `node <workflow>/tools/specgraph.ts --root <project-root> check <unit> --allow-unlocked-changes`
  once the model exists (poll; if absent when you are otherwise done, wait up
  to ~15 minutes more, then finish and say so). On a violated property or a
  witness TLC does not find, decide FROM THE NODE ALONE whether your property
  misreads it (fix it and note the requirement) or the model deviates / the
  node is ambiguous (LEAVE IT FAILING and report, with the trace file the
  tool saved). Never weaken a property or shrink a bound to make it pass.
- A check that is errored (a name the model lacks, a module that does not
  parse) is yours to fix if the name is not in the Contract; if it is, report
  that the model lacks it.
- Sanity-check your properties' power in `<scratch-dir>` (never in the
  project) without opening the model: write there a small stand-in model of
  your own, from the node alone, with the names the Contract gives; check
  that your properties hold of it, then, for at least 5 deliberate faults (a
  guard weakened, a conjunct dropped, an update to the wrong variable), each
  in a copy of your stand-in, confirm a property fails; report the table. Run
  TLC there with a timeout, in its own process group, and leave nothing
  running.

Final report: modules and cfgs; for each cfg its bound and properties with
the IDs they cite; coverage (every `checked-only` ID, every named reachable
scenario and its witness); the results of `check` (each failing or errored
check: name, the expectation per the node with its requirement ID, what TLC
found, the trace file); the fault-injection table; every place the node is
ambiguous, contradictory or uncheckable within reasonable bounds.
