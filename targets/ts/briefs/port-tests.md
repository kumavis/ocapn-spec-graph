# Addendum for target `ts`: PORT ADVERSARY TESTS

> Read together with the general brief `port-tests.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says how they are done for a unit built
> for target `ts`.

Imports: the unit only as `../index.ts`, dependencies as
`../../<dep>/index.ts`, instead of absolute paths; never read the
implementation files of `gen/<unit>/`.

Names: each test name starts with the requirement ID(s) (TRACE-1, TRACE-3).

Constraint violations to fix while porting: TS-3 casts, npm imports
(NODEPS-1), unseeded randomness (fixed seeds), wall-clock timing (CPU time
with `process.cpuUsage`).

Files: an `adv-<topic>.test.ts` file for the test's topic when there is one,
otherwise a new `adv-*.test.ts` file.

Run the suite with `node --test "gen/<unit>/check/*.test.ts"` from
`<project-root>`, with a timeout, and typecheck with
`npx tsc --noEmit -p <project-root>`.
