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
build artifact derived from it. A different agent is concurrently writing the
implementation in `gen/<unit>/*.ts` from the same spec. Your tests must be
derived from the spec alone, so that a disagreement reveals a spec ambiguity or
a generation fault, and must remain valid against any future regeneration of
the implementation. After you, an adversarial reviewer runs mutation testing
(`specgraph mutate`) to find faults your suite misses, and when the unit is
regenerated one day, your `check/compare.ts` (below) compares the old and the
new generation.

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
  (scaling tests named `NQ-1: …`), if that constraint covers the unit. Which
  constraints apply is the project's choice: follow those present, no
  others.
- `<project-root>/tsconfig.json`

Write `gen/<unit>/check/*.test.ts` plus helper modules (not named
`*.test.ts`). Extract the vector tables from the markdown by script into a
committed `.ts` data module (tests must not read the spec at runtime) and
encode EVERY row of EVERY table as data-driven tests. Cover every requirement
with a test that would fail if it were violated. Write an independent
reference model of the node's rules and use it as oracle in property tests
with a deterministic PRNG (fixed seeds), as far as the node's operations
allow: random valid inputs; round trips where the node has inverse
operations; invalid or fuzzed inputs, asserting only the errors the node
states, as the reference model predicts them. Assert what the node states
about an error (its class, `code` or kind), never its message unless the
node fixes it. Where the unit acts through callbacks or handles its contract
takes, pass in recording fakes and assert the calls the node promises.

Also write `gen/<unit>/check/compare.ts`, from the spec alone like the
tests. It is not a test: `specgraph compare <unit>` runs its cases against
two generations of the unit, each in its own process, and compares their
outcomes after a canonical serialisation (values, bytes of typed arrays,
sorted keys of plain objects, and for a throw the error's constructor name
and `code`). A difference counts as explained only when one of the
requirement IDs a case names has changed between the generations; any other
difference is put to the owner. Its interface (see the method, "Comparing
generations"):

```ts
import type * as Unit from '../index.ts';
export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown; }
export function cases(seed: number, count: number): Iterable<CompareCase>;
export function bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }>; // optional
```

- `cases(seed, count)` yields at most `count` cases (the tool asks for 2000
  by default) and depends on its arguments only: a PRNG seeded by `seed`, no
  clock, no `Math.random`, nothing read from the unit while generating, since
  the same cases must come out for both generations. Names are unique.
- **`ids` on every case**: the requirement IDs whose text decides that
  case's outcome — all of them and no others. Too few, and a legitimate
  change of one of the missing requirements shows as unexplained; too many,
  and a regression hides behind an unrelated change.
- `run(unit)` uses the unit through its contract only and returns the
  outcome as plain data that captures what the node promises and nothing it
  does not (closed world: no prototypes, no incidental fields, no key order
  the node leaves open), including, for a unit that acts through callbacks
  or handles, the calls it made to the fakes `run` passed in; or it lets the
  unit's error propagate.
- What a good generator covers, spreading `count` across the families: every
  vector row; every error code, and the precedence when several faults
  coincide; both sides of every limit and option (n − 1, n, n + 1); empty,
  minimal and maximal inputs; the defaults of optional arguments; random
  valid inputs across the whole input space, and the same inputs mutated
  (fuzzed) into invalid ones; round trips where there are inverse
  operations; for resumable or streaming APIs,
  every split point of a few inputs. Reuse your reference model's
  generators; you may import check helpers, never test files.
- `bench()` (optional): for each operation with a resource requirement, a
  `run(unit, n)` doing work of size `n` and increasing `sizes` (say
  `[1000, 8000]`), each run well under 100 ms. The tool measures CPU time in
  both generations and notes a slowdown; it is never a failure.
- Check it: run `cases(1, 2000)` twice and compare the names, and run every
  case against the unit once `index.ts` exists (outside the project, in
  `<scratch-dir>`). It is a check file: the constraints apply to it.

Timing and memory checks, where the node or a constraint asks for them:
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

Final report: files and test counts; coverage (all requirement IDs, and NQ-1 where it
applies);
the case families of `check/compare.ts` and how `count` is spread over them;
results (pass/fail; per failure: name, expected per spec with requirement ID,
actual); the parallel-run result; the fault-injection table; every place the
node promises something ambiguous, contradictory or untestable.
