---
id: no-deps
kind: constraint
scope: all
check: imports
---
# No runtime dependencies

> Library entry. A project copies this file into its own `spec/constraints/`
> and may narrow `scope` (to a list of node ids) there. The workflow tool
> mechanises checks by the requirement IDs below, so keep them unchanged.

- **NODEPS-1** Generated code imports no npm package. Only `node:` built-ins
  (Node 22) and web-standard globals.
