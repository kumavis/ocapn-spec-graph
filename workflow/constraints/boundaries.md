---
id: boundaries
kind: constraint
scope: all
check: imports
---
# Unit boundaries

- **BOUND-1** A file in `gen/<id>/` imports only: files inside `gen/<id>/`,
  `gen/<dep>/index.ts` for a `<dep>` listed in the node's `depends`, and
  `node:` built-ins.
- **BOUND-2** `gen/<id>/index.ts` exports every name in the node's contract and
  no other name.
- **BOUND-3** Files under `gen/<id>/check/` import the unit under test only
  through `gen/<id>/index.ts`.

Why: the dependency graph in the spec is only true if the code cannot reach
around it. BOUND-3 keeps checks valid across regenerations.
