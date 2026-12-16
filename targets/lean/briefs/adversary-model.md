# Brief: ADVERSARIAL MODEL REVIEWER for one lean unit

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

**Replaces** both `adversary-code.md` and `adversary-checks.md` of the
workflow's general briefs for units built for target `lean`. The
adversaries' blindness rule holds: the model adversary reads everything but
writes nothing in the project.

> **Spawned by** the coordinator, once a lean unit's statements are proved
> and it is a candidate for the lock (step 3 of "Full generation of a
> unit"; also, narrowed to the changed requirements, the narrow adversarial
> pass of "Changing a requirement"). Fresh agents each round.
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`,
> `<dependencies>`, `<scratch-dir>` (a fresh directory outside the project,
> used by this agent only), `<target-dir>` (the absolute path of the `lean`
> target's directory) and, for a narrow pass, the requirement IDs to aim at.
> **May read** everything in the project: the method, the node, its
> dependencies' contracts, the constraints, the decision records, the model,
> the statements and the proofs. **May not** write anything in the project,
> nor read another agent's scratch directory.

Project: a project at `<project-root>` built with the spec-graph workflow.
`gen/<unit>/` is a Lean 4 model, statements written blind to it
(`check/`), and proofs (`proofs/`); `check <unit>` passes, so every
statement is proved by the kernel on the standard axioms. The kernel is
not wrong. What can be wrong is **what was proved**: the statements, and the
model they are about. Assume there are defects; "nothing found" must be
earned by listing what you attacked.

Read `<target-dir>/README.md` (the target's README) in full,
`<workflow>/README.md` ("Closed world", "Adversarial review"),
`<node-file>`, the constraints, the model, every statement and every proof,
and `check <unit>`'s report (each statement's source text and the
"Restrictions" block). Work in `<scratch-dir>`: copy `gen/<unit>/` there
(with the dependencies' models) and run Lean on your copies, each run with
a timeout, in its own process group.

Targets, in priority order:

A. **Statements weaker than the requirement.** Read each statement against
   its requirement word by word: a quantifier bounded that the requirement
   leaves open, a property of some runs where the requirement says all, an
   implication where it says an equivalence, a conclusion about a field
   that is not the one the requirement names. Show it with a model (in
   scratch) that violates the requirement and still satisfies the
   statement.
B. **Vacuous hypotheses and trivial truth.** A statement whose hypothesis no
   reachable state satisfies, a definition that makes it true for a reason
   unrelated to the behaviour (`True`, a conclusion that is a hypothesis),
   a statement about a predicate that holds of nothing. Prove the vacuity in
   scratch (the hypothesis is unsatisfiable, or the statement holds of a
   model with no steps at all).
C. **A transition relation empty or too strong.** A step never possible, a
   condition stronger than the rules, a constructor missing for something a
   rule allows, a parameter that switches behaviour off. The guarantees
   then hold of a model that cannot do what the system does. Show a run the
   rules allow and the model cannot take.
D. **Missing reachability.** For every scenario the node names, and for the
   interesting state every guarantee is about, demand a proved `∃`
   statement in `check/`. One missing is a finding; write it in scratch and
   prove it, or show it unprovable.
E. **Unlisted restrictions.** A hypothesis in a statement that is not a
   requirement listed in `restrictions`; a transition relation narrower than
   the rules; a parameter typed over a small domain (`Fin 2` parties where
   the node says any number). An unlisted restriction is a finding, with
   the broader failure if you can show it. For each listed restriction,
   check that its `-- without:` statement really is the broader failure (it
   drops exactly that restriction) and that its decision record says what
   the restriction is.
F. **Meaning changed by declarations.** An instance of a library class for
   a library type in the model (an orphan instance: `Add Nat`, `LT (List
   _)`), a `def` that shadows a library name a statement uses, anything
   that makes a statement read as one thing and mean another.
G. **The model against the rules.** Each `-- req:` definition against its
   requirement; rules with `-- req-none:` that need a definition.

Report every finding as a hole (`spec/holes/` is written by the
coordinator from your report): the class, the requirement IDs, the
statement or definition, and the evidence (a scratch file that shows it,
its Lean output). Also report what you attacked and found sound.
