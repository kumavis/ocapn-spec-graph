# Addendum for target `lean`: COORDINATOR

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `coordinator.md` (the workflow's
> `briefs/`), before generating a unit built for target `lean` (a Lean 4
> model with proved statements). The playbook stands; this addendum says
> which of its steps differ for such a unit, and which briefs of this target
> to spawn.

Briefs of this target (in this directory): `model-author.md` replaces
`implementer.md` (and, narrowed, `selective-code.md`); `statement-writer.md`
replaces `check-writer.md` (and, narrowed, `selective-checks.md`);
`proof-writer.md` is a role of its own; `adversary-model.md` replaces
`adversary-code.md` and `adversary-checks.md`; `spec-author.md` and
`spec-reviser.md` are addenda to the general briefs. Fill in `<target-dir>`
(the absolute path of this target's directory) in each.

**A lean unit** (`target: lean`) takes the same steps with its own roles: in
step 2, `model-author.md` and `statement-writer.md` in parallel, blind to
each other (the statement writer reads the model only as far as the node's
Contract fixes it); then `proof-writer.md`, which reads both. Adjudicate a
statement that will not be proved from the node: the statement misreads
the node, the model deviates from it, or the guarantee is false (a hole,
with the proof writer's counterexample). In steps 3–5, `adversary-model.md`
in place of the code and check adversaries; its findings (weak or vacuous
statements, missing reachability, a transition relation too narrow,
unlisted restrictions) become holes. `fetch-lean` once per checkout, before
the first check of a lean unit. `mutate` and `compare` do not support lean
units, so a selective lock of a lean unit has no mutation gate: aim the
narrow adversarial pass at the changed requirements with particular care.

**Restrictions.** Prefer the widest statement: have the proof writer try the
unrestricted proof first. When a proof needs a restriction, the proof writer
stops on that guarantee and reports a hole with the counterexample; the
spec reviser adds the restriction (a requirement, listed in
`restrictions`, with a decision record of `status: needs-owner`); the
statement writer writes the narrowed statement and its broader failure
(`-- without:`); the proof writer proves both. **Never report a guarantee as
proved without naming its restrictions and their sign-off state** (the
"Restrictions" block of `check`), and ask the owner to sign each restriction
still awaiting it (`holes --owner` lists the `needs-owner` records). An
unsigned restriction does not stop the work or the lock; it must never be
silent.
