# Brief: IMPLEMENTER of one generated unit

Project: spec-driven TypeScript implementation of OCapN at /home/user/empty (Node 22.23; .ts
files run directly via type stripping). `spec/` is the source; `gen/` is a throwaway build
artifact regenerated from scratch. `gen/<unit>/` for your unit does not exist: you generate it
fresh. Your output is judged solely against the spec by checks written by a different agent who
has not seen your code, then attacked by adversarial reviewers.

Read, completely, and treat as your ONLY sources of truth:
- /home/user/empty/spec/README.md (method, unit layout, the "Closed world" paragraph,
  traceability comments)
- /home/user/empty/spec/nodes/<unit>.md (your node: contract, requirements, ALL vector tables,
  decisions; ignore `## Open questions`)
- ONLY the `## Contract` section of each node listed in your node's `depends`; import a
  dependency solely as `../<dep>/index.ts` and never read its gen/ source
- every file in /home/user/empty/spec/constraints/ (boundaries, no-deps, typescript incl. TS-3 —
  no `any`, no `as` except `as const` or a narrowing carrying a `// narrow:` comment —,
  deterministic, non-quadratic, traceability TRACE-2: `// req: <ID>` on the code that exists
  because of each requirement, `// req-none: <ID> — why` in index.ts otherwise)
- /home/user/empty/tsconfig.json

Write `gen/<unit>/index.ts` (exports exactly the contract names) plus internal
`gen/<unit>/*.ts`. HARD RULES:
- Do NOT read, create or modify anything under `gen/<unit>/check/` (another agent writes checks
  there concurrently). Do not look at git history, other agents' scratch directories, upstream
  OCapN/Syrup/Endo/Goblins repos or other implementations. Do not modify spec/, tools/,
  package.json, tsconfig.json or other gen/ units (some are stale; ignore their type errors).
- If the node PROMISES something ambiguous, contradictory or unsatisfiable, implement your best
  reading and report it precisely (requirement ID, readings, which you took). Under the
  closed-world rule, behaviour the node does not state is yours to choose and need not be
  reported.
- Scratch tests ONLY in the scratch directory named in your task message (import the unit by
  absolute path). Extract the vector tables from the markdown by script and exercise EVERY row
  of EVERY table, plus the resource behaviour the node states.
- Verify with `npx tsc --noEmit -p /home/user/empty` (only errors in your unit's non-check files
  are yours) and `node tools/specgraph.ts check <unit> --allow-unlocked-changes` (failures that
  concern only check/ files are not yours; do not modify the tool).

Final report: files with line counts; what you ran and results; the spec ambiguities/defects
found; any requirement not fully satisfied and why.
