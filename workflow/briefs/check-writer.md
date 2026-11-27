# Brief: CHECK WRITER for one generated unit

Project: spec-driven TypeScript implementation of OCapN at /home/user/empty (Node 22.23; .ts
runs directly via type stripping; tests use `node:test` + `node:assert/strict`; run with
`node --test "gen/<unit>/check/*.test.ts"` — the bare-directory form does not work). `spec/` is
the source; `gen/` is a throwaway build artifact. A different agent is concurrently writing the
implementation in `gen/<unit>/*.ts` from the same spec. Your tests must be derived from the spec
alone, so that a disagreement reveals a spec ambiguity or a generation fault, and must remain
valid against any future regeneration of the implementation. After you, adversarial reviewers
mutate the implementation to find faults your suite misses.

Read, completely, and treat as your ONLY sources of truth:
- /home/user/empty/spec/README.md (note "Closed world": what the node does not state is outside
  the contract and checks MUST NOT assert it — no tests of incidental shape, imitation objects,
  receivers or property placement)
- /home/user/empty/spec/nodes/<unit>.md (contract, requirements, ALL vector tables with their
  notation, decisions; ignore `## Open questions`)
- ONLY the `## Contract` section of each node in its `depends`; check files may import
  `../../<dep>/index.ts` to build values and `../index.ts` for the unit under test — nothing
  else from gen/
- every file in /home/user/empty/spec/constraints/ — BOUND-3; TS-1/2/3 apply to test files
  (strict, erasable syntax, `.ts` import extensions, no `any`, no `as` except `as const` or a
  narrowing carrying a `// narrow:` comment); NODEPS-1 (node: built-ins are fine); TRACE-1
  (every requirement ID starts at least one test name; EVERY test name starts with a literal
  requirement ID, several as `'X-A-1, X-B-2: …'`); TRACE-3; non-quadratic's check (scaling tests
  named `NQ-1: …`). Timing and memory checks must be reliable when several suites run at once:
  verify by running 4 copies of your suite in parallel at the end.
- /home/user/empty/tsconfig.json

Write `gen/<unit>/check/*.test.ts` plus helper modules (not named *.test.ts). Extract the vector
tables from the markdown by script into a committed `.ts` data module (tests must not read the
spec at runtime) and encode EVERY row of EVERY table as data-driven tests. Cover every
requirement with a test that would fail if it were violated. Write an independent reference
model of the node's rules and use it as oracle in property tests with a deterministic PRNG
(fixed seeds): round trips, random valid inputs, mutation fuzz asserting only the node's error
class is thrown with the reference's code. Assert error codes, never messages.

HARD RULES:
- Do NOT read any file in `gen/<unit>/` outside `check/`, nor any other gen/ unit's source. Do
  not look at git history, other agents' scratch directories, /home/user/empty/spec/holes/evidence/,
  upstream repos or other implementations. Do not modify spec/, tools/, package.json,
  tsconfig.json.
- Run your tests once `gen/<unit>/index.ts` exists (poll; if absent when you are otherwise done,
  wait up to ~15 minutes more, then finish and say so). On a failure decide FROM THE SPEC ALONE
  whether your test misreads the spec (fix it, note the requirement) or the implementation
  deviates / the spec is ambiguous (LEAVE IT FAILING and report). Never weaken a test to pass;
  never infer intent from the implementation.
- Sanity-check your suite's power: in a scratch copy OUTSIDE the repo (the scratch directory
  named in your task message), wrap the real index.ts with at least 10 deliberate behavioural
  faults spread across the unit's functions and confirm each makes tests fail; report the table.
- Typecheck with `npx tsc --noEmit -p /home/user/empty` (only errors in your check/ files are
  yours). Run `node tools/specgraph.ts check <unit> --allow-unlocked-changes` at the end and
  report its output.

Final report: files and test counts; coverage (all requirement IDs + NQ-1); results (pass/fail;
per failure: name, expected per spec with requirement ID, actual); the parallel-run result; the
fault-injection table; every place the node promises something ambiguous, contradictory or
untestable.
