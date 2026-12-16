# Addendum for target `lean`: SPEC REVISER

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `spec-reviser.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says how they are done for a unit built
> for target `lean` (a Lean 4 model with proved statements).

Contract form: the node's `## Contract` is prose (with a `lean` block if
useful) that fixes the model's interface exactly: the module and namespace,
the state's types and fields, the initial state, the transition relation
with its parameters, the reachability predicate and every helper a
statement may name. The model author and the statement writer each work
from the node alone, so a name the revised Contract drops or changes breaks
the statements that use it; say so in the report.

Keys to keep true with the requirements: `checked-only: [<ID>...]` lists
every guarantee (stated in `check/`, proved in `proofs/`); a rule (cited by
the model with `-- req:`) is never listed there. A requirement that moves
from one kind to the other moves in or out of `checked-only`. `models:` is
changed only if the revision is about it.

**Restrictions.** When a proof needs a restriction (the proof writer's hole,
with the counterexample that shows the guarantee false without it), add the
restriction as a requirement of its own, list it in `restrictions`, and
write a decision record that affects that requirement ID (not only the
node) with `status: needs-owner`, saying what is narrowed and why, with the
counterexample: the owner signs it off, not you. Keep the guarantee itself
as wide as before: the restriction is a requirement beside it, so the
statement writer can state the narrowed guarantee and, with
`-- without: <ID>`, its broader failure. Where the restriction narrows the
model (a behaviour switched off), have the Contract keep the broader
behaviour expressible as a parameter.

Report: the new `## Contract` verbatim, any change to `checked-only` and
`restrictions`, and the decision records written.
