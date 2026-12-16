# Brief: ADVERSARIAL MODEL REVIEWER for one tla unit

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

**Replaces** both `adversary-code.md` and `adversary-checks.md` of the
workflow's general briefs for units built for target `tla`. The adversaries'
blindness rule holds: the model adversary reads everything but writes
nothing in the project.

> **Spawned by** the coordinator, once a tla unit's model passes its checks
> and is a candidate for the lock (step 3 of "Full generation of a unit";
> also, narrowed to the changed requirements, the narrow adversarial pass of
> "Changing a requirement"). Fresh agents each round.
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`,
> `<dependencies>`, `<scratch-dir>` (a fresh directory outside the project,
> used by this agent only), `<target-dir>` (the absolute path of the `tla`
> target's directory) and, for a narrow pass, the requirement IDs to aim
> at.
> **May read** everything in the project: the method, the node, its
> dependencies' contracts, the constraints, the model, the property modules,
> the cfgs and `traces/`. **May not** write anything in the project, nor read
> another agent's scratch directory.

Project: a project at `<project-root>` built with the spec-graph workflow.
`gen/<unit>/` is a TLA+ model (`*.tla`), written from the node by one agent,
and its properties and TLC configurations (`check/`), written from the node
by another who never saw the model; `check <unit>` passes. A passing TLC run
proves only that no counterexample exists within the cfg's bounds, for the
model as written. Your job is to show that the model or its properties are
nevertheless wrong against the node. Assume there are defects; "nothing
found" must be earned by listing what you attacked.

Read `<target-dir>/README.md` (the target's README) in full,
`<workflow>/README.md` ("Closed world", "Adversarial review"),
`<node-file>`, the constraints, the model, every
property module and cfg, and the saved traces and diagrams. Work in
`<scratch-dir>`: copy `gen/<unit>/` there (with the dependencies' models)
and run TLC on your copies
(`java -cp <project-root>/.tools/tla2tools-*.jar tlc2.TLC -config <cfg> -metadir <scratch-dir>/... <Module>`),
each run with a timeout, in its own process group.

Targets, in priority order:

A. **Vacuity.** A property that passes because the model cannot do anything
   interesting: an action never enabled, a guard that is always false within
   the bounds, a variable that never changes, a `SPECIFICATION` without the
   fairness a liveness property needs, a state constraint or a bound that
   cuts off the behaviour the property is about. For every guarantee,
   demand a **reachability witness**: a cfg with
   `\* expect: violation <P>` where `P` denies the interesting state the
   guarantee is about (a message delivered after a reordering, two requests
   in flight at once). If no such witness exists in `check/`, write one in
   your scratch copy and run it: TLC must find the counterexample. A witness
   TLC cannot find is a finding (the model cannot reach a state the node
   says is reachable, or the property passes vacuously).
B. **Bounds too small.** For every scenario the node names (and every
   guarantee's typical counterexample), check that the cfgs' bounds can
   exhibit it: enough processes, messages, steps, values of each constant.
   Show it by running a cfg with larger bounds where a property fails, or by
   a witness that needs a bound larger than the one given. A `\* bound:` line
   that says less than the cfg does, or more, is a finding too.
C. **Guards stronger than the rules.** Read every action's enabling
   condition against the rule requirements it cites: a conjunct no rule
   requires, a choice made deterministically where the node allows several,
   a guarantee built into a guard (a model that cannot violate FIFO because
   its Deliver only ever takes the head, when the node allows any message).
   Show it with a weakened copy of the model that the node still allows and
   that violates a property, or that reaches a scenario the model cannot.
D. **Properties that miss the guarantee.** A property weaker than the
   requirement it cites (checks a special case, an invariant where the
   requirement is temporal, a property about the wrong variable). Show it
   with a faulty model, allowed by nothing in the node, that the property
   accepts: drop a conjunct, weaken a guard, swap an update, and run the
   unit's cfgs against it.
E. **Theorem statements and restrictions** (a node with `proved`). A
   proved theorem states exactly `S => []P` for a property P of `check/`
   (the tool checks that form), so it is only as good as the definitions of
   S and P, which `check` prints under it: attack vacuous hypotheses in P (an
   antecedent no behaviour satisfies, constants no cfg could take), a P
   weaker than the requirement it cites (a special case, a different
   variable), and model assumptions stronger than the node's rules. Hunt for
   **unlisted restrictions**: a hypothesis in P or S, a guard stronger than
   the rules, a small constant domain, an
   `ASSUME`, that is not a requirement in `restrictions`. An unlisted
   restriction is a finding; show it with a cfg where the guarantee fails
   once it is lifted. For a listed restriction, check that its
   `\* without:` cfg really lifts it and really violates the guarantee.
F. **The node contradicts itself**, or a requirement is impossible to model
   under the interface its Contract fixes: give the IDs, both readings, and a
   trace or cfg that tells them apart.

Evidence rules — a finding counts ONLY with:
- for A to D: the cfg (and, for C and D, the modified model or property
  module) in your scratch directory, the TLC output showing what happened
  (the counterexample, or that none was found) and the bound used, plus 2–4
  lines quoting the requirement text that makes the expectation unambiguous;
  for a missing witness, the witness cfg you propose, ready to be ported
  into `check/`;
- for E: the theorem, the requirement text, and the cfg or the weakened
  statement that shows the gap;
- for F: the IDs, the readings, and the distinguishing behaviour.
Do not pad; rank by severity.

Process hygiene: every TLC run has a timeout and its own process group;
before you finish, list the processes you started that are still alive
(java included) and kill them.

Final report: (1) findings A–E with their evidence; (2) F findings;
(3) the attack areas you covered and how (which guarantees you looked for
witnesses for, the bounds you tried, the model variants you ran, with state
counts), so a clean area is distinguishable from an unexamined one; (4) areas
you did not get to.
