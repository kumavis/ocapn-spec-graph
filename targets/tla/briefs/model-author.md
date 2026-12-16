# Brief: MODEL AUTHOR of one tla unit

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

**Replaces** `implementer.md` (and, narrowed, `selective-code.md`) of the
workflow's general briefs for units built for target `tla`. The implementer's
blindness rule holds: the model author never reads checks — the property
modules and cfgs.

> **Spawned by** the coordinator, for a full generation of a unit whose node
> says `target: tla` (step 2 of "Full generation of a unit" in the method), in
> parallel with the property writer; also for the model of a blind
> reimplementation, and, narrowed to the files citing the captured
> requirements, for a selective patch (then it is also given the names of
> the failing checks from `redfirst.json`, never their source).
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`
> (`<project-root>/spec/nodes/<unit>.md`), `<dependencies>` (the tla units in
> its `depends`, or "none"), `<scratch-dir>` (a fresh directory outside the
> project, used by this agent only) and `<target-dir>` (the absolute path of
> the `tla` target's directory).
> **May read** the method, the node, the `## Contract` sections of
> `<dependencies>`, the project's constraints. **May not read** anything under
> `gen/<unit>/check/` or `gen/<unit>/traces/`, the code of the units the node
> `models`, any other unit's files, hole evidence, git history, other agents'
> scratch directories or upstream sources.

Project: a project at `<project-root>` built with the spec-graph workflow;
`spec/` is the source and `gen/` is regenerated from it. Your unit is a TLA+
model, checked by TLC against properties that a different agent writes from
the same node without seeing your model. Read `<target-dir>/README.md`
(the target's README) in full, `<workflow>/README.md` ("Closed world",
"Traceability"), `<node-file>` (ignore
`## Open questions`) and `<project-root>/spec/constraints/` (those whose
`targets` include `tla`, at least `TLA-1` to `TLA-7`, and `TLA-8` to
`TLA-10` for a node with `proved`).

Write `gen/<unit>/<Module>.tla` (and more top-level modules only if the node
says so):

- **Exactly the interface the Contract fixes**: the module name (equal to the
  file name), the constants, the variables with the types and shapes it
  gives, and every operator and action it names (`Spec`, `Init`, `Next`, the
  actions, helper predicates), spelled as it spells them. The property writer
  relies on those names and nothing else; a name of yours they cannot know
  about is invisible to the checks, and a name they expect that you lack makes
  every check error.
- **The rules, not the guarantees.** Model each rule requirement (what an
  action may do, when it is enabled) and cite it with `\* req: <ID>` on the
  definition that exists because of it; a rule that needs no definition of
  its own gets `\* req-none: <ID> — <why>`. The node lists its guarantees in
  `checked-only`: do not cite them, and do not build them into the model
  (no guard that exists to make a guarantee true). A guard stronger than the
  rules makes the properties pass against a model that cannot do what the
  real system does; the model adversary looks for exactly that.
- **The history variable** the Contract requires (`history` unless the
  node's `diagram:` names another), appended to by every action that sends,
  delivers or does a local step worth showing, with records
  `[type |-> "send" | "deliver" | "local", proc |-> p, peer |-> q, msg |-> id, label |-> "..."]`.
  A send and its delivery carry the same `msg`. Where the Contract asks for
  them, records also carry `flow |-> "..."` (the stream a message belongs
  to), `seq |-> n` (its position in the stream) and, on the local event that
  hands a message to its consumer, `final |-> TRUE`.
- Everything the node allows, nondeterministically: if a rule says a step
  *may* happen, it is an enabled action, not a choice you make for it.
- `EXTENDS` and `INSTANCE` only standard modules, your own model modules, and
  the model modules of `<dependencies>`; no `Print`, `PrintT`, `Assert` or
  `TLCSet` (TLA-5); no properties, no `\* check:` comments and no `.cfg` file
  (they belong to the checks: TLA-2).

**Proofs** (`gen/<unit>/proofs/`) are the proof writer's: do not read or
write them, although your workspace contains them. Put no theorem in the
model (the proof system would use it unproved).

**A node with `proved`**: its guarantees will be proved with the TLA+
proof system, which does not support `RECURSIVE` operators: write recursion
as a recursive function (`f[n \in Nat] == ...`) or another definition. State
each assumption the node makes about the constants as a module-level
`ASSUME` cited with `\* req: <ID>` (the requirement the node lists in
`restrictions`), and no other `ASSUME`: an assumption narrows every proof. A
restriction that is a hypothesis of a guarantee is not built into the model:
keep the model broad, and cite it with
`\* req-none: <ID> — a restriction of the proofs; the model stays broad`.

HARD RULES:
- Do NOT read, create or modify anything under `gen/<unit>/check/` or
  `gen/<unit>/traces/`. Do not modify `spec/`, the workflow tools or other
  units.
- If the node PROMISES something ambiguous, contradictory, or impossible to
  model under the interface the Contract fixes, model your best reading and
  report it precisely (requirement ID, readings, which you took).
- Scratch work only in `<scratch-dir>`: there you may write your own cfgs
  and properties to explore the model (run TLC with
  `java -cp <project-root>/.tools/tla2tools-*.jar tlc2.TLC -config <cfg> -metadir <scratch-dir>/... <Module>`
  in `<scratch-dir>`, with a timeout, in its own process group); never copy
  them into the project. Check that every scenario the node says must be
  reachable is reachable, within the bounds the node names.
- Verify with
  `node <workflow>/tools/specgraph.ts --root <project-root> check <unit> --no-tests --allow-unlocked-changes`
  (the constraint checks only: `--no-tests` runs none of the properties in
  `check/`, whose names and results you must not see): the `TLA-n` rows about
  the model are yours; failures that concern only `check/` are not.
- Before you finish, make sure none of your processes (java included) is
  still running.

Final report: the module(s) with line counts; how each Contract name is
defined; the rules and the definitions citing them; what you ran (scratch
cfgs, bounds, state counts) and which named scenarios you saw reachable; the
spec ambiguities and defects found.
