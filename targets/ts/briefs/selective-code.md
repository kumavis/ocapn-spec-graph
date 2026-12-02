# Addendum for target `ts`: SELECTIVE IMPLEMENTER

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
