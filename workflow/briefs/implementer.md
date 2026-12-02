# Brief: IMPLEMENTER of one generated unit

> **Spawned by** the coordinator, for a full generation of a unit (step 2 of
> "Full generation of a unit" in the method), in parallel with the check
> writer, and for the code of a blind reimplementation ("Changing a
> requirement"), after the checks for the changed requirements were
> regenerated. For the selective path use `selective-code.md` instead.
> **Fill in** `<workflow>` (absolute path of the workflow directory),
> `<project-root>` (absolute path of the project), `<unit>`, `<node-file>`
> (`<project-root>/spec/nodes/<unit>.md`), `<dependencies>` (the node ids in
> its `depends`, or "none") and `<scratch-dir>` (a fresh directory outside the
> project, used by this agent only).
> **May read** the method, the node, the `## Contract` sections of
> `<dependencies>`, the project's constraints and `tsconfig.json`. **May not
> read** anything under `gen/<unit>/check/`, the source of any other unit,
> hole evidence, git history, other agents' scratch directories, upstream
> sources or other implementations.

Project: a spec-driven TypeScript project at `<project-root>` built with the
spec-graph workflow (Node 22.18 or later; `.ts` files run directly via type
stripping). `spec/` is the source; `gen/` is a build artifact derived from
it. `gen/<unit>/` does not exist, or holds only `check/` and the tool's
records (a blind reimplementation): you generate the implementation fresh. An earlier generation exists in the git history; you
may not read it.
Your output is judged solely against the spec by checks written by a different
agent who has not seen your code, then attacked by adversarial reviewers.

Read, completely, and treat as your ONLY sources of truth:
- `<workflow>/README.md` (method, unit layout, the "Closed world" section,
  traceability comments)
- `<node-file>` (your node: contract, requirements, ALL vector tables,
  decisions; ignore `## Open questions`)
- ONLY the `## Contract` section of each of `<dependencies>`
  (`<project-root>/spec/nodes/<dep>.md`); import a dependency solely as
  `../<dep>/index.ts` and never read its `gen/` source
- every file in `<project-root>/spec/constraints/` (typically boundaries,
  no-deps, typescript incl. TS-3 — no `any`, no `as` except `as const` or a
  narrowing carrying a `// narrow:` comment —, deterministic, non-quadratic,
  traceability TRACE-2: `// req: <ID>` on the code that exists because of
  each requirement, `// req-none: <ID> — why` in index.ts otherwise)
- `<project-root>/tsconfig.json`

Write `gen/<unit>/index.ts` (exports exactly the contract names) plus internal
`gen/<unit>/*.ts`. HARD RULES:
- Do NOT read, create or modify anything under `gen/<unit>/check/` (another
  agent writes checks there concurrently). Do not read the sources listed as
  forbidden above. Do not modify `spec/`, the workflow tools, `package.json`,
  `tsconfig.json` or other `gen/` units (some may be stale; ignore their type
  errors).
- If the node PROMISES something ambiguous, contradictory or unsatisfiable,
  implement your best reading and report it precisely (requirement ID,
  readings, which you took). Behaviour the node does not state is yours to
  choose and need not be reported. In an open-world unit (`world: open`) the
  node also states how arguments are read and what results look like; that is
  promised like anything else.
- Scratch tests ONLY in `<scratch-dir>` (import the unit by absolute path).
  Extract the vector tables from the markdown by script and exercise EVERY row
  of EVERY table, plus the resource behaviour the node states (time scaling
  measured in CPU time with `process.cpuUsage`, n versus 8n).
- Verify with `npx tsc --noEmit -p <project-root>` (only errors in your unit's
  non-check files are yours) and
  `node <workflow>/tools/specgraph.ts --root <project-root> check <unit> --no-tests --allow-unlocked-changes`
  (the constraint checks only: `--no-tests` runs nothing in `check/`, whose
  tests and their names you must not see; failures that concern only
  `check/` files are not yours; do not modify the tool).
- Any process you start that could hang runs with a timeout; before you
  finish, make sure none of your processes is still running.

Final report: files with line counts; what you ran and results; the spec
ambiguities/defects found; any requirement not fully satisfied and why.
