# Addendum for target `ts`: SELECTIVE CHECK WRITER

> Read together with the general brief `selective-checks.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says how they are done for a unit built
> for target `ts`. The `ts` addendum of `check-writer.md` applies too.

Checks import the unit only as `../index.ts`.

Citations: every test name starts with the requirement IDs it checks.

Comparison: bring the cases of `check/compare.ts` in line with the changed
requirements.

Assertions: a test must fail by an assertion (`node:assert`); anything else
it throws, a timeout, or a file that does not load is **errored** in the
red-first run.

Verification: typecheck with `npx tsc --noEmit -p <project-root>` (only
errors in `check/` are yours).
