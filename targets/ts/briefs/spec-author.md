# Addendum for target `ts`: SPEC AUTHOR

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `spec-author.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says in which form a node for a unit built
> for target `ts` (a TypeScript unit) writes its contract.

Contract first: the exact exported surface of `gen/<unit>/index.ts` as a
`ts` block of declarations, then prose for everything observable that the
types cannot say, errors thrown included (class and code).

Report: the `## Contract` `ts` block verbatim.
