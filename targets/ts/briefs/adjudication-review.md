# Addendum for target `ts`: ADJUDICATION REVIEWER

> Read together with the general brief `adjudication-review.md` (the
> workflow's `briefs/`), which the coordinator hands over with this text in
> place of its `<target-addendum>`. The general brief's inputs, blindness,
> outputs and report stand; this addendum says how they are done for a unit
> built for target `ts`.

The project is a TypeScript project (Node 22.18 or later; `.ts` runs
directly via type stripping). To run a hole's evidence in `<scratch-dir>`,
import the unit by absolute path (`gen/<unit>/index.ts`); an evidence test
is a `node:test` file, run with `node --test <file>` and a timeout.
