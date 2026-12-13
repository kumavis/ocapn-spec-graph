# Addendum for target `tla`: SPEC REVISER

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `spec-reviser.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says how they are done for a unit built
> for target `tla` (a TLA+ model).

Contract form: the node's `## Contract` is prose (with a `tla` block if
useful) that fixes the model's interface exactly: the module name, every
constant with its type, every variable with its type or shape, `Init`,
`Next`, `Spec` and every action and operator a property may name, and the
history variable the diagrams are drawn from. The model author and the
property writer each work from the node alone, so a name the revised
Contract drops or changes breaks the properties that use it; say so in the
report.

Keys to keep true with the requirements: `checked-only: [<ID>...]` lists
every guarantee (what must hold of every behaviour, verified by
properties); a rule (what an action may do, cited by the model with
`\* req:`) is never listed there. A requirement that moves from one kind to
the other moves in or out of `checked-only`. `models:` and `diagram:` are
changed only if the revision is about them.

Bounds and witnesses: a revised guarantee states the bounds in which a
violation could show, and a scenario that must be reachable keeps an ID of
its own, so the property writer can give it a witness.

Report: the new `## Contract` verbatim, and any change to `checked-only`.
