# Addendum for target `tla`: SPEC AUTHOR

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `spec-author.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says what a node for a unit built for
> target `tla` (a TLA+ model) states.

Also read `<target-dir>/README.md` (the target's README; `<target-dir>` is
the absolute path of the target's directory, filled in by the coordinator)
in full: how a tla unit is laid out, checked and diagrammed. "Diagrams"
below is its section.

Contract form: the model's interface, as the **Contract** item below says;
the node's other sections follow the general brief.

A node for a tla unit. Two agents generate the model and its properties
from the node without seeing each other's work, so the node fixes what both
rely on:

- **Frontmatter**: `target: tla`; `depends` naming tla units only;
  `models: [<unit>...]`, the units of another target whose behaviour the
  model abstracts;
  `checked-only: [<ID>...]`, the guarantees (below);
  `proved: [<ID>...]`, the guarantees among them that must also be proved
  for every value of the constants (each also in `checked-only`, so TLC
  keeps a bounded check of it), and `restrictions: [<ID>...]` if any are
  already known (below); and, if the history
  variable is not called `history`, the lifelines should come in a given
  order, or diagrams should colour messages by the application-level stream
  they belong to, `diagram: { history: <var>, processes: [<p>, ...], flowFromLabel: "<regex>" }`
  (the regex's one capture group takes the flow from a history record's
  label, for a model that does not record `flow` itself; "Diagrams").
  Where the node's guarantees are about the order of a stream end to end,
  have the Contract require `flow` (and `seq`, or `final |-> TRUE` on the
  consumer's local event) in the history records, so a diagram marks a
  delivery out of the stream's order even across channels.
- **Contract**: the model's interface, exactly: the module name (and file
  name); every constant with its type (a natural, a set of model values, a
  boolean) and what it means; every variable with its type or shape (a
  sequence of records with these fields, a function from processes to sets
  of message ids); `Init`, `Next`, `Spec` (with the fairness it carries, if a
  liveness property needs it) and every action and helper operator a
  property may name, with its parameters; and the history variable: a
  sequence of records `[type |-> "send" | "deliver" | "local", proc, peer,
  msg, label]` that every sending, delivering or noteworthy step appends to.
  A name the Contract does not fix cannot be used by a property.
- **Requirements**, each one of two kinds, and say which: **rules** that the
  model implements (when an action is enabled, what it changes; the model
  cites them) and **guarantees** that must hold of every behaviour (an order
  kept, a bound never exceeded, something eventually happening; listed in
  `checked-only`, verified by properties, never built into the model). State
  every nondeterministic choice the real system has as something an action
  *may* do; a model that makes the choice for it hides behaviour.
- **Bounds**: for each guarantee, the smallest instance (processes,
  messages, steps, constant values) in which a violation could show, and the
  bounds the checks should use; a model is checked within its bounds only.
- **Scenarios that must be reachable**: name each behaviour the system must
  be able to exhibit (a reordering, a retry, two operations in flight), with
  an ID; the property writer writes a cfg that expects a counterexample for
  each, a reachability witness that keeps the other properties from passing
  vacuously.
- **Vectors**: short behaviours (a sequence of actions and the states they
  lead to) that the model must allow, or must not.
- **With `proved`**: state every assumption about the constants (a natural
  number, a non-empty set) as a requirement, which the model will state as a
  cited `ASSUME`; each such requirement is a **restriction** of the proofs,
  listed in `restrictions`, with a decision record (`status: needs-owner`
  until the owner rules) that affects it. State a restriction that has a
  broader case (a constant at most some size) as a requirement too, and make
  it a hypothesis of the proved guarantee (the property writer writes it
  into the property's definition), not an assumption of the model:
  the model stays broad, so TLC can show the broader failure. Prefer no
  restriction: write the guarantee as wide as the system makes it. Such a
  node's model must not need recursion: say in the Contract that recursive
  operators are written as recursive functions (the proof system does not
  support `RECURSIVE`).
