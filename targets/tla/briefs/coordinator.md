# Addendum for target `tla`: COORDINATOR

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `coordinator.md` (the workflow's
> `briefs/`), before generating a unit built for target `tla` (a TLA+
> model). The playbook stands; this addendum says which of its steps differ
> for such a unit, and which briefs of this target to spawn.

Briefs of this target (in this directory): `model-author.md` replaces
`implementer.md` (and, narrowed, `selective-code.md`); `property-writer.md`
replaces `check-writer.md` (and, narrowed, `selective-checks.md`);
`adversary-model.md` replaces `adversary-code.md` and `adversary-checks.md`;
`spec-author.md` is an addendum to the general spec-author brief. Fill in
`<target-dir>` (the absolute path of this target's directory) in each.

**A tla unit** (`target: tla`) takes the same steps with its own roles:
in step 2, `model-author.md` and `property-writer.md` in parallel, blind to
each other (the property writer reads the model only as far as the node's
Contract fixes it), and no `compare`; adjudicate a violated property or a
witness TLC does not find from the node, with the trace the tool saved in
`traces/` (and its diagram) as evidence. In steps 3–5, `adversary-model.md`
in place of the code and check adversaries; its findings (vacuous
properties, missing witnesses, bounds too small, guards stronger than the
rules) become holes, and a missing witness becomes a cfg in `check/`
(`port-tests.md`, for a cfg instead of a test file). Commit `traces/` with
the unit: it is the evidence. `fetch-tools` once per checkout, before the
first check of a tla unit. `mutate` and `compare` do not support tla units
yet, so `lock` does not warn about their evidence, and a selective lock of a
tla unit has no mutation gate: aim the narrow adversarial pass at the
changed requirements with particular care.
