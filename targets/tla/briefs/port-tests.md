# Addendum for target `tla`: PORT ADVERSARY TESTS

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `port-tests.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says how they are done for a unit built
> for target `tla` (a TLA+ model).

What is ported: the model adversary's findings come as TLC configurations
(and, for some, a property module) in its scratch directory, not as test
files. A missing witness, or any other finding, is ported as a cfg in
`gen/<unit>/check/`, not a test file: `<Props>.adv-<topic>.cfg`, which runs
the property module `<Props>` (the cfg's name up to its first dot). A
property the cfg names that no property module defines goes in a new
property module of its own, never into a blind one. Do not open the model:
use only the names the node's `## Contract` fixes.

Same assertion: the same constants, the same properties, the same
expectation (`\* expect: violation <Property>` for a witness).

Citations and constraints: each property's definition has its
`\* check: <IDs>` line right above it (`TLA-7`); every cfg has its
`\* bound:` line (`TLA-4`) and runs a property module with a
`SPECIFICATION` or `INIT` and `NEXT` (`TLA-3`).

Run the suite with
`node <workflow>/tools/specgraph.ts --root <project-root> check <unit> --allow-unlocked-changes`
(SANY parses every module first; TLC then runs each cfg), with a timeout;
afterwards stop any `java` process you started.
