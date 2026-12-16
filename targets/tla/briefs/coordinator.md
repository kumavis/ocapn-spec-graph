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
`prover.md` (the proof writer) is a role of this target with no general
counterpart; `spec-author.md` is an addendum to the general spec-author
brief. Fill in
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

**A node with `proved`** takes one more step: once the model and the
properties are adjudicated and the TLC checks pass, and before the model
adversary, spawn `prover.md`, the proof writer, which writes
`proofs/` (it reads the model and the property modules: the prover is
the judge). Run `fetch-tools` (it installs the prover once a node says
`proved`) before it starts. A counterexample it finds, or a restriction a
proof would need, is a hole like any other; a restriction goes to the spec
reviser, who states it as a requirement, lists it in `restrictions` and
writes its decision record with `status: needs-owner`, and the property
writer adds its broader-failure cfg (`\* without: <ID>`). Ask the proof
writer for the unrestricted proof first. **Never report a guarantee as
proved without naming its restrictions and their sign-off state** (the
`restrictions` block of `check`); ask the owner to sign each one that is not
`decided`, and do not stop the work while they decide: an unsigned
restriction is warned, never refused. The model adversary then also attacks
the theorem statements and hunts for unlisted restrictions.

The proofs (`gen/<unit>/proofs/`) are on the implementation side of the
unit, beside the model. A **blind reimplementation** or a **full
regeneration** of the model removes them too: the model author writes a new
model without them, and once that model and the properties are adjudicated
the proof writer writes the proofs again (it may not reuse the old ones
unread: they were proofs about another model). For a **selective patch**
of a proved guarantee, the property writer changes its property, `redfirst`
captures the failing checks (TLC's and the proof's), and the model author
(narrowed) and the proof writer patch the model and the proofs; the proof
writer runs after the model patch, then `lock --selective`.
