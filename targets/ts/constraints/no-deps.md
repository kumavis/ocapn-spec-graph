---
id: no-deps
kind: constraint
scope: all
targets: [ts]
check: imports
---
# No runtime dependencies

> Library entry. A project copies this file into its own `spec/constraints/`
> and may narrow `scope` (to a list of node ids) there. The workflow tool
> mechanises checks by the requirement IDs below, so keep them unchanged.

- **NODEPS-1** Generated code imports no npm package. Only `node:` built-ins
  (Node 22) and web-standard globals.

A choice, not the method: it suits a library that ships with no
dependencies. Removing this file does not allow npm packages: `BOUND-1` (in
`boundaries`) also refuses every import that is not a file of the unit, a
dependency's `index.ts` or a `node:` built-in, and removing that too loses
the check that a unit uses only the units its node `depends` on. A unit that
needs what a package provides takes it through its contract (a parameter or
a callback), and the code that imports the package stays outside `gen/`.
