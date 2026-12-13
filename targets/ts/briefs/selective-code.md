# Addendum for target `ts`: SELECTIVE IMPLEMENTER

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `selective-code.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says how they are done for a unit built
> for target `ts`. The `ts` addendum of `implementer.md` applies too.

Citations: the implementation files to rewrite are those carrying
`// req:` comments for the captured IDs; in every file you rewrite, the
`// req:` comments (and the `// req-none:` comments in `index.ts`) must stay
accurate.

Do not change the unit's exported surface: the names `gen/<unit>/index.ts`
exports and their types.

Verification: after the tool's `check <unit> --allow-unlocked-changes`, also
`npx tsc --noEmit -p <project-root>`.
