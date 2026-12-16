# Addendum for target `lean`: SPEC AUTHOR

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `spec-author.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says what a node for a unit built for
> target `lean` (a Lean 4 model with proved statements) states.

Also read `<target-dir>/README.md` (the target's README; `<target-dir>` is
the absolute path of the target's directory, filled in by the coordinator)
in full: how a lean unit is laid out, checked and proved, and
"Restrictions and sign-off".

Contract form: the model's interface, as the **Contract** item below says;
the node's other sections follow the general brief.

A node for a lean unit. Two agents write the model and the statements from
the node without seeing each other's work, and a third proves the
statements, so the node fixes what all of them rely on:

- **Frontmatter**: `target: lean`; `depends` naming lean units only;
  `models: [<unit>...]`, the units of another target whose behaviour the
  model abstracts; `checked-only: [<ID>...]`, the guarantees (below); and
  `restrictions: [<ID>...]` if any are already known (below).
- **Contract**: the model's interface, exactly: the module (`<Root>.<Stem>`,
  `<Root>` the unit id in UpperCamelCase) and its namespace; the types of
  the state, with every field and its type; the initial state; the
  transition relation, with its parameters (a switch for a behaviour a
  restriction turns off is a parameter, so the broader behaviour stays
  expressible); the reachability predicate; and every helper a statement
  may name. A name the Contract does not fix cannot be used by a statement.
- **Requirements**, each one of two kinds, and say which: **rules** that the
  model implements (when a step is possible, what it changes; the model
  cites them) and **guarantees** that must hold of every reachable state or
  every run (listed in `checked-only`, stated and proved, never built into
  the model). Write each guarantee as wide as the system makes it: for any
  number of parties, messages or steps. State every nondeterministic choice
  the system has as something a step *may* do.
- **Scenarios that must be reachable**: name each behaviour the system must
  be able to exhibit (a reordering, a retry), with an ID; the statement
  writer states it as an `∃` and the proof writer proves it, so the
  guarantees are not true of a model that can do nothing.
- **Restrictions**: where a guarantee is known to hold only in a narrower
  case (no reordering, a bound on a parameter), state the narrowing as a
  requirement of its own, list it in `restrictions`, and write a decision
  record that affects that requirement ID with `status: needs-owner`: the
  owner signs it off. Prefer none: the proof writer tries the widest
  statement first.
- **Vectors**: short runs (a sequence of steps and the states they lead to)
  that the model must allow, or must not.
