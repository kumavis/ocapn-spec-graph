# Brief: MODEL AUTHOR of one lean unit

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

**Replaces** `implementer.md` (and, narrowed, `selective-code.md`) of the
workflow's general briefs for units built for target `lean`. The
implementer's blindness rule holds: the model author never reads the
checks — the statements in `check/` — nor the proofs in `proofs/`.

> **Spawned by** the coordinator, for a full generation of a unit whose node
> says `target: lean` (step 2 of "Full generation of a unit" in the method),
> in parallel with the statement writer; also for the model of a blind
> reimplementation, and, narrowed to the files citing the captured
> requirements, for a selective patch of the model.
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`
> (`<project-root>/spec/nodes/<unit>.md`), `<dependencies>` (the lean units
> in its `depends`, or "none"), `<scratch-dir>` (a fresh directory outside
> the project, used by this agent only) and `<target-dir>` (the absolute
> path of the `lean` target's directory).
> **May read** the method, the node, the `## Contract` sections of
> `<dependencies>`, the project's constraints. **May not read** anything
> under `gen/<unit>/check/` or `gen/<unit>/proofs/`, the code of the units
> the node `models`, any other unit's files, hole evidence, git history,
> other agents' scratch directories or upstream sources.

Project: a project at `<project-root>` built with the spec-graph workflow;
`spec/` is the source and `gen/` is regenerated from it. Your unit is a Lean 4
model. A different agent writes, from the same node and without seeing your
model, the statements of what must hold of it; a third proves them. Read
`<target-dir>/README.md` (the target's README) in full, `<workflow>/README.md`
("Closed world", "Traceability"), `<node-file>` (ignore `## Open questions`)
and `<project-root>/spec/constraints/` (those whose `targets` include
`lean`: `LEAN-1` to `LEAN-9`).

Write `gen/<unit>/<Stem>.lean` (one file unless the Contract names more):

- **Exactly the interface the Contract fixes**: the module (`<Root>.<Stem>`,
  the file name), the namespace, the types of the state with their fields,
  the initial state, the transition relation with its parameters, the
  reachability predicate, and every helper it names, spelled as it spells
  them. The statement writer relies on those names and nothing else.
- **The rules, not the guarantees.** Model each rule (what a step may do,
  when it is possible) and cite it with `-- req: <ID>` on the line above
  the definition that exists because of it; a rule that needs no definition
  of its own gets `-- req-none: <ID> — <why>`. The node lists its guarantees
  in `checked-only`: do not cite them, and do not build them into the model
  (no condition on a step that exists to make a guarantee true). A
  transition relation narrower than the rules makes the guarantees
  provable of a model that cannot do what the system does; the model
  adversary looks for exactly that.
- **Everything the node allows**: when a rule says a step *may* happen, it
  is a constructor of the transition relation, not a choice you make for
  it. Prefer inductive relations (`inductive Step : State → State → Prop`)
  and an inductive `Reachable` over functions that pick one behaviour.
- A restriction the node lists in `restrictions` that narrows the model (a
  parameter that switches a behaviour off) is modelled as a parameter of
  the relation, so the broader behaviour stays expressible; cite the
  restriction with `-- req:` where the parameter acts.
- Only Lean's `Init` and `Std`, your own model files and the model modules
  of `<dependencies>` (LEAN-3). No `axiom`, `sorry`, `opaque`, `partial`,
  `prelude`, `set_option` beyond limits (LEAN-4); none of the words LEAN-5
  lists, **not even in a comment** (`macro`, `syntax`, `elab`, `#eval`,
  `unsafe`, ...: the check reads the raw text); no notation and no instance
  priority or attribute (LEAN-6); no `-- check:`, `-- without:` or
  `-- proves:` comment (LEAN-2). An instance you need is for a type you
  define (`deriving DecidableEq, Repr` is fine); never one of a library
  class for a library type.

HARD RULES:
- Do NOT read, create or modify anything under `gen/<unit>/check/` or
  `gen/<unit>/proofs/`. Do not modify `spec/`, the workflow tools or other
  units.
- If the node PROMISES something ambiguous, contradictory, or impossible to
  model under the interface the Contract fixes, model your best reading and
  report it precisely (requirement ID, readings, which you took).
- Elaborate the model with
  `node <workflow>/tools/specgraph.ts --root <project-root> prove-lean <unit> <Stem>.lean`
  (it builds the model files you name and what they import, never
  `check/` or `proofs/`, and prints Lean's messages in full). Scratch work —
  your own small statements and proofs exploring the model, for example
  that each scenario the node says is reachable is reachable — only in
  `<scratch-dir>`, never in the project.
- Verify with
  `node <workflow>/tools/specgraph.ts --root <project-root> check <unit> --no-tests --allow-unlocked-changes`
  (the constraint checks only): the `LEAN-n` rows about the model are
  yours; failures that concern only `check/` or `proofs/` are not.
- Before you finish, make sure none of your processes (`lean` included) is
  still running.

Final report: the file(s) with line counts; how each Contract name is
defined; the rules and the definitions citing them; what you explored in
scratch and which named scenarios you saw reachable; the spec ambiguities
and defects found.
