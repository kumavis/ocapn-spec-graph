# Addendum for target `ts`: ADVERSARIAL REVIEWER OF A CHECK SUITE

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `adversary-checks.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says how they are done for a unit built
> for target `ts`.

Runtime: Node 22.18 or later; `.ts` runs directly via type stripping. The
implementation is `gen/<unit>/*.ts`; the checks are `node:test` files in
`gen/<unit>/check/`.

Mutation is supported for this target: `mutate` makes the target's
mechanical mutants of `gen/<unit>/*.ts` (operators in the target's README).

Semantic mutants the mechanical operators do not make, beyond those the
general brief lists: an `await` dropped, or two awaited steps swapped.

Killing test for a gap: a minimal `node:test` file in `<scratch-dir>`, its
test name starting with the requirement ID(s), importing the mutated tree
and the original unit each by absolute path. The coordinator ports it as an
`adv-*.test.ts` file.
