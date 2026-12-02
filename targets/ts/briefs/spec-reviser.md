# Addendum for target `ts`: SPEC REVISER

> Read together with the general brief `spec-reviser.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says how they are done for a unit built
> for target `ts` (a TypeScript unit).

Contract form: the node's `## Contract` holds the exported surface of
`gen/<unit>/index.ts` as a `ts` block of declarations, then prose. Under the
closed-world rule, arguments are assumed to be genuine values of their
declared TypeScript types.

Report: the new `## Contract` `ts` block verbatim.
