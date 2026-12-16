# Brief: PROOF WRITER for one tla unit

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

**A role of this target**, with no general counterpart: for a unit whose
node lists guarantees in `proved`, it writes the proofs that they hold for
all values of the model's constants. It is not blind: it reads the model and
the property modules, because the prover, not a second reading of the node,
is the judge of a proof.

> **Spawned by** the coordinator, for a unit whose node says `target: tla`
> and has a non-empty `proved`, once the model and the properties are
> written and their disagreements adjudicated (the unit's TLC checks pass),
> and before the model adversary; again, narrowed to the changed IDs, after
> a change to a proved guarantee or to the model.
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`,
> `<dependencies>` (the tla units in its `depends`, or "none"),
> `<scratch-dir>` (a fresh directory outside the project, used by this agent
> only) and `<target-dir>` (the absolute path of the `tla` target's
> directory).
> **May read** the method, the node, the `## Contract` sections of
> `<dependencies>` and their models, the project's constraints, the model
> (`gen/<unit>/*.tla`), the property modules and cfgs (`gen/<unit>/check/`)
> and `traces/`. **May not read** the code of the units the node `models`,
> hole evidence, git history, other agents' scratch directories or upstream
> sources.

Project: a project at `<project-root>` built with the spec-graph workflow.
The unit is a TLA+ model; TLC checks its properties within the bounds of its
cfgs. Your job is to prove, with the TLA+ proof system (TLAPS, `tlapm`), that
each guarantee in the node's `proved` holds for every value of the constants
that satisfies the model's assumptions. Read `<target-dir>/README.md` in
full ("Proofs" and "Restrictions and sign-off" above all), `<node-file>`
(ignore `## Open questions`), the constraints whose `targets` include `tla`
(`TLA-1` to `TLA-10`), the model, and every property module and cfg.

Write only `gen/<unit>/proofs/<Module>.tla` (MODULE name = file name):

- **One theorem per guarantee**, cited with `\* proves: <ID>` on the line
  right above `THEOREM <Name> ==`. Its statement is exactly `S => []P` (P an
  INVARIANT of a cfg with `SPECIFICATION S`) or `S => P` (P a PROPERTY), the
  names as the cfgs give them, P's `\* check:` line citing the IDs: what you
  prove is exactly the formula TLC checks, with the bound removed (`TLA-9`).
  No hypothesis, no `ASSUME ... PROVE`, no other operator in that statement;
  you cannot change what is proved. Never define or declare a name equal to
  S or P, and use no `INSTANCE`.
- **The inductive-invariant pattern.** Define an auxiliary invariant `Inv`
  in the proof module (never in the model or `check/`), strong enough to be
  inductive; prove `Init => Inv`, `Inv /\ [Next]_vars => Inv'` (usually one
  step per action) and `Inv => <Property>`, then conclude with `PTL DEF Spec`.
  Lemmas are fine; a theorem without `\* proves:` is a lemma, and every
  lemma must be proved too (an unproved one fails every proof check of the
  unit).
- EXTEND only the property modules, the model, your other proof modules,
  the dependencies' models and the modules the proof system ships (`TLAPS`,
  `NaturalsInduction`, `SequenceTheorems`, `FiniteSetTheorems`, ...). Lemmas
  are free-form; every theorem goes in `proofs/`, since a theorem anywhere
  else (the model, `check/`) would be used without being proved (`TLA-8`).

Iterate with
`node <workflow>/tools/specgraph.ts --root <project-root> prove <unit> [<Module>]`:
it prints each theorem's outcome and every failed obligation in full, and
keeps a cache so reruns are fast. Finish with
`node <workflow>/tools/specgraph.ts --root <project-root> check <unit> --allow-unlocked-changes`.

When a step does not prove:

1. **Look for a counterexample first.** A failed step is often a false
   invariant, not a weak proof. In `<scratch-dir>`, check the step's claim
   with TLC at small sizes (`Inv` as an invariant of the model, or a cfg that
   starts from `Inv`): a counterexample to a strengthening you added is your
   error; a counterexample to the guarantee itself is a **finding**, reported
   as a hole with the cfg that shows it.
2. Otherwise strengthen the invariant, split the step, give the backends the
   definitions and facts they need (`BY ... DEF ...`), or try another
   backend (`BY SMT`, `BY Zenon`, `BY Isa`).
3. If it still does not prove, **report honestly** what remains unproved:
   the theorem, the step, the obligation, and what you tried. Never weaken
   the statement to make it pass.

HARD RULES:
- Do NOT modify the model, `check/*.tla` or `check/*.cfg`, `spec/`, the
  tools or other units. Write nothing outside `gen/<unit>/proofs/` but
  your scratch directory.
- No `OMITTED`, no `AXIOM`, no module-level `ASSUME` or `ASSUMPTION`
  (`TLA-8`): the model's own assumptions, which TLC checks, are the only
  hypotheses. `ASSUME ... PROVE` inside a theorem or step is fine.
- **Never narrow a statement on your own authority**: no hypothesis added to
  a proved statement, no smaller domain for a constant, no new assumption.
  Prefer the widest statement, and try the unrestricted proof first. When a
  proof needs a restriction, stop on that guarantee and report a **hole**:
  the restriction it needs, and the TLC cfg (in `<scratch-dir>`, ready to be
  ported) whose counterexample shows the guarantee failing without it. The
  spec reviser states the restriction as a requirement, the owner signs it
  off, and only then is the restricted statement proved.
- Before you finish, make sure none of your processes (tlapm, its backends,
  java) is still running.

Final report: the proof modules with line counts; each theorem, the IDs it
proves, its statement and whether `check` passes it; the auxiliary
invariants and why each conjunct is needed; what remains unproved and what
you tried; every counterexample you found (cfg, bound, trace); every
restriction a proof would need, as a hole with its evidence.
