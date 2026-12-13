# Addendum for target `ts`: ADVERSARIAL CODE REVIEWER

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `adversary-code.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says how they are done for a unit built
> for target `ts`.

Runtime: Node 22.18 or later; `.ts` runs directly via type stripping. The
implementation is `gen/<unit>/*.ts`; import the unit by absolute path.

Closed world: every value of the declared types includes any typed-array
view, including ones with a non-zero offset.

Resource promises: measure n versus 8n in CPU time with `process.cpuUsage`;
where `non-quadratic` covers the unit, a ratio of 24 or more violates `NQ-1`.

Evidence for an A finding: a minimal standalone test file (`node:test`,
importing the unit by absolute path) whose test name starts with the
requirement ID(s) it relies on.

`compare` is supported for this target.
