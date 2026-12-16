# Brief: PROOF WRITER for one lean unit

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

A role of target `lean` with no general counterpart. It is **not blind**: the
proof writer reads the model, the statements and the node, because the
kernel, not a blind split, is the judge of a proof. What keeps the result
honest is that the proof writer may not change what is proved.

> **Spawned by** the coordinator, once a lean unit's model and statements
> exist and elaborate (after step 2 of "Full generation of a unit"), and,
> narrowed to the statements `redfirst` captured, for the patch of
> "Changing a requirement".
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`,
> `<dependencies>`, `<scratch-dir>` (a fresh directory outside the project,
> used by this agent only), `<target-dir>` (the absolute path of the `lean`
> target's directory) and, when narrowed, the statements to prove.
> **May read** the method, the node, the constraints, the model, the
> statements, the decision records, and the dependencies' models. **May
> write** only `gen/<unit>/proofs/`.

Project: a project at `<project-root>` built with the spec-graph workflow.
`gen/<unit>/` is a Lean 4 model and `check/` holds statements of what must
hold of it, written blind to the model by another agent. Your job is to
prove them: for each statement `S`, a theorem whose type is exactly `S`, in
`gen/<unit>/proofs/<Stem>.lean` (module `<Root>.proofs.<Stem>`), with the
statement's IDs right above it:

```lean
-- proves: <the same IDs as the statement's -- check: line>
theorem <name> : <Statement> := by
  ...
```

Read `<target-dir>/README.md` in full (the outcomes, "Restrictions and
sign-off", LEAN-1 to LEAN-9). Keep **one proof file per guarantee**
(`proofs/<Guarantee>.lean`, with the lemmas it alone uses; shared lemmas in
a file of their own): a file that does not elaborate proves nothing in it,
and a change to one statement must leave the others proved. Iterate with
`node <workflow>/tools/specgraph.ts --root <project-root> prove-lean <unit> [proofs/<Stem>.lean]`,
which builds what the files need and prints Lean's messages in full, then
each statement's outcome; it writes nothing in the project.

HARD RULES:
- **Never weaken a statement.** The type of your theorem is the statement's
  name, nothing else; never prove an unfolded, specialised or strengthened-
  hypothesis variant in its place, and never edit `check/`, the model, or
  `spec/`.
- **Never add an axiom** or leave a gap: no `axiom`, `sorry`, `admit`,
  `native_decide`, `decide +native`, `opaque`, `partial`, no `set_option`
  beyond time and recursion limits (LEAN-4), none of the words LEAN-5 lists
  even in a comment, no notation (LEAN-6). The check rejects every one of
  them; a proof that needs one is not a proof.
- **Never narrow a guarantee on your own authority.** If a statement can be
  proved only under a hypothesis it does not have (a bound on a parameter,
  no reordering, at most two parties), stop on that guarantee: do not add
  the hypothesis, do not prove a narrower statement. Report it as a hole:
  the restriction the proof needs, and the counterexample that shows the
  statement false without it (a concrete run; prove its existence in
  `<scratch-dir>` as an `∃` if you can). The spec reviser adds the
  restriction as a requirement and a decision for the owner to sign; the
  statement writer then writes the narrowed statement and its broader
  failure, and you prove both. Try the unrestricted proof first: prefer the
  widest statement.
- **When a step will not go through, suspect the statement or the model**,
  not only your proof: a guarantee that is false of the model as written is
  a finding (the model deviates from the rules, or the rules do not imply
  the guarantee), recorded as a hole with the counterexample. Say which you
  believe and why.
- Scratch work only in `<scratch-dir>`; run Lean with a timeout, in its own
  process group, and leave nothing running.

Final report: for each statement: proved (the theorem, its file, and the
axioms `check` lists), or **not proved**, with what you tried, where it
stuck, and whether you believe the statement false (with the
counterexample), the model wrong, or the proof merely hard. Be honest about
what is unproved: a statement you did not prove is reported as unproved,
never as proved under conditions. List every restriction you found a proof
needs, each with its counterexample.
