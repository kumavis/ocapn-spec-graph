# Brief: CHECK WRITER for one generated unit

> **Spawned by** the coordinator, for a full generation of a unit (step 2 of
> "Full generation of a unit" in the method), in parallel with the
> implementer. For the selective path use `selective-checks.md` instead.
> **Fill in** `<workflow>` (absolute path of the workflow directory),
> `<project-root>`, `<unit>`, `<node-file>`
> (`<project-root>/spec/nodes/<unit>.md`), `<dependencies>` (the node ids in
> its `depends`, or "none") and `<scratch-dir>` (a fresh directory outside the
> project, used by this agent only).
> **May read** the method, the node, the `## Contract` sections of
> `<dependencies>`, the project's constraints and `tsconfig.json`, and its own
> `gen/<unit>/check/`. **May not read** any file in `gen/<unit>/` outside
> `check/` (it may only import `../index.ts` and run it), any other unit's
> source, hole evidence, git history, other agents' scratch directories,
> upstream sources or other implementations.

Project: a spec-driven TypeScript project at `<project-root>` built with the
spec-graph workflow (Node 22.18 or later; `.ts` runs directly via type
stripping; tests use `node:test` + `node:assert/strict`; run with
`node --test "gen/<unit>/check/*.test.ts"` from `<project-root>` — the
bare-directory form does not work). `spec/` is the source; `gen/` is a
throwaway build artifact. A different agent is concurrently writing the
implementation in `gen/<unit>/*.ts` from the same spec. Your tests must be
derived from the spec alone, so that a disagreement reveals a spec ambiguity or
a generation fault, and must remain valid against any future regeneration of
the implementation. After you, adversarial reviewers mutate the implementation
to find faults your suite misses.

Read, completely, and treat as your ONLY sources of truth:
- `<workflow>/README.md` (note "Closed world": what the node does not state is
  outside the contract and checks MUST NOT assert it. The node's `world`
  (default `closed`) decides what that covers: in a closed-world unit, no
  tests of incidental shape, imitation objects, receivers or property
  placement; in an open-world unit, how arguments are read and the shape of
  results are promised as far as the node states them, and you test exactly
  that, with arguments any untrusted caller could construct)
- `<node-file>` (frontmatter `world`, contract, requirements, ALL vector
  tables with their notation, decisions; ignore `## Open questions`)
- ONLY the `## Contract` section of each of `<dependencies>`; check files may
  import `../../<dep>/index.ts` to build values and `../index.ts` for the unit
  under test — nothing else from `gen/`
- every file in `<project-root>/spec/constraints/` — BOUND-3; TS-1/2/3 apply
  to test files (strict, erasable syntax, `.ts` import extensions, no `any`,
  no `as` except `as const` or a narrowing carrying a `// narrow:` comment);
  NODEPS-1 (`node:` built-ins are fine); TRACE-1 (every requirement ID starts
  at least one test name; EVERY test name starts with a literal requirement
  ID, several as `'X-A-1, X-B-2: …'`); TRACE-3; the non-quadratic check
  (scaling tests named `NQ-1: …`).
- `<project-root>/tsconfig.json`

Write `gen/<unit>/check/*.test.ts` plus helper modules (not named
`*.test.ts`). Extract the vector tables from the markdown by script into a
committed `.ts` data module (tests must not read the spec at runtime) and
encode EVERY row of EVERY table as data-driven tests. Cover every requirement
with a test that would fail if it were violated. Write an independent
reference model of the node's rules and use it as oracle in property tests
with a deterministic PRNG (fixed seeds): round trips, random valid inputs,
mutation fuzz asserting only the node's error class is thrown with the
reference's code. Assert error codes, never messages.

Timing and memory checks:
- measure time as CPU time with `process.cpuUsage`, never wall-clock time;
  compare n with 8n and assert the ratio is below 24;
- give each scaling test a time budget, so a quadratic implementation fails
  fast instead of running for hours;
- they must be reliable when several suites run at once: verify by running 4
  copies of your suite in parallel at the end.

HARD RULES:
- Do NOT read the sources listed as forbidden above. Do not modify `spec/`,
  the workflow tools, `package.json`, `tsconfig.json`.
- Run your tests once `gen/<unit>/index.ts` exists (poll; if absent when you
  are otherwise done, wait up to ~15 minutes more, then finish and say so). On
  a failure decide FROM THE SPEC ALONE whether your test misreads the spec (fix
  it, note the requirement) or the implementation deviates / the spec is
  ambiguous (LEAVE IT FAILING and report). Never weaken a test to pass; never
  infer intent from the implementation.
- Sanity-check your suite's power by fault injection: in a scratch copy in
  `<scratch-dir>` (never inside the project), wrap the real `index.ts` with at
  least 10 deliberate behavioural faults spread across the unit's functions
  and confirm each makes tests fail; report the table.
- Every test run that could hang runs with a timeout, in its own process group
  that is killed whole on timeout; before you finish, make sure none of your
  processes is still running.
- Typecheck with `npx tsc --noEmit -p <project-root>` (only errors in your
  `check/` files are yours). Run
  `node <workflow>/tools/specgraph.ts --root <project-root> check <unit> --allow-unlocked-changes`
  at the end and report its output.

Final report: files and test counts; coverage (all requirement IDs + NQ-1);
results (pass/fail; per failure: name, expected per spec with requirement ID,
actual); the parallel-run result; the fault-injection table; every place the
node promises something ambiguous, contradictory or untestable.
