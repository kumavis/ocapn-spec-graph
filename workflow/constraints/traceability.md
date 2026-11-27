---
id: traceability
kind: constraint
scope: all
check: trace
---
# Traceability

> Library entry. A project copies this file into its own `spec/constraints/`
> and may narrow `scope` (to a list of node ids) there. The workflow tool
> mechanises checks by the requirement IDs below, so keep them unchanged.

- **TRACE-1** Every requirement ID in a node appears at the start of at least
  one test name in `gen/<id>/check/`.
- **TRACE-2** Every requirement ID in a node appears in at least one
  `// req: <ID>` comment in `gen/<id>/` outside `check/`, placed on the code
  that exists because of it. A requirement that needs no code of its own is
  listed in a `// req-none: <ID> — <why>` comment in `index.ts`.
- **TRACE-3** No `// req:` comment or test name cites an ID that does not exist
  in the spec.
