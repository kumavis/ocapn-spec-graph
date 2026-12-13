# The `ts` target

*About this document: it is written for the agents, and the people directing them, who use the spec-graph method. Its instructions are the method's own, addressed to a reader who has chosen to follow it; it is published with the method, not inserted into other content.*

This is a reference target for the spec-graph protocol in
`workflow/README.md`: a unit of target `ts` is TypeScript code, run directly
by Node through type stripping and checked by tests under `node --test`. It
names no particular project; the examples use the protocol's invented
`pricing` and `invoice` units. Everything the protocol leaves to "the unit's
target" is stated here: the layout of a unit, how files cite requirements,
how checks run and how a failing check is classified, the constraints the
target brings and what the tool checks of each, its mutation operators and
comparison cases, which briefs it completes, and its limits. Setting it up
in a project is `targets/ts/ADOPTING.md`. What a target is in general:
`workflow/WRITING-TARGETS.md`.

A project uses the target by naming it in `spec/config.json` under
`"targets"`, and makes it its default with `"defaultTarget": "ts"`: a node
without `target:`, and a constraint without `targets:`, are then `ts`.

## Project files

Beside the protocol's layout (`workflow/README.md`, "Project layout"), a
project with `ts` units has:

```
package.json            "type": "module"; the scripts that call the tool
tsconfig.json           strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes,
                        erasableSyntaxOnly; includes gen/
spec/config.json        "targets": { "ts": "<path of targets/ts/target.ts, relative to the spec root>" }
```

This target needs the `typescript` package (its compiler API) and
`@types/node` at the repository root: it parses and type-checks `ts` units
with them. The tool's core loads no package; a project without `ts` units
needs neither.

## Layout of a unit

```
gen/<id>/index.ts            exports exactly the contract, nothing else
gen/<id>/*.ts                internals
gen/<id>/check/*.test.ts     checks: tests run with node --test
gen/<id>/check/adv-*.test.ts gap-closing tests from adversarial review, until promoted
gen/<id>/check/compare.ts    the cases for comparing generations (optional, recommended)
```

plus the protocol's records (`lock.json`, `redfirst.json`, `recheck.json`,
`mutation.json`, `compare.json`). The implementation is every file outside
`check/` (the `.ts` files are what is analysed and mutated); the checks are
the `check/*.test.ts` files and their helpers. The target writes no evidence
directory.

## In-place units

The target reads in-place units (`workflow/README.md`, "Behaviour node
format"): a `ts` node with `code:` names existing TypeScript where it is, and
`checks:` its tests. For such a unit:

- its code is the `.ts` files among those `code:` names; its checks are the
  `.ts` files among those `checks:` names, of which the `*.test.ts` files run,
  with `node --test` from the spec root (the others are helpers); it has no
  `index.ts`, and a `// req-none:` counts in any of its code files;
- citations are the same as a generated unit's (below);
- of the constraints below, only those whose `scope` names the unit apply to
  it. Then its files are typechecked against the root `tsconfig.json` in a
  program of their own (`TS-1`, `TS-2`), so a diagnostic of existing code
  never reaches a generated unit; `BOUND-1` allows its own files, a
  dependency's `gen/<dep>/index.ts` and an in-place dependency's code;
  `BOUND-2` and `BOUND-3` (an `index.ts` against the contract, checks through
  `index.ts`) do not apply and report nothing;
- its `## Contract` is still a ```` ```ts ```` block, which dependants use;
- `mutate` and `compare` refuse it (exit 2).

A generated `ts` unit may depend on an in-place unit in the graph (staleness,
`recheck` and the dependant checks after a lock work), but `BOUND-1` still
allows a generated unit to import only `gen/<dep>/index.ts`, and the copy of
the project that `mutate` and `compare` run in holds only `gen/`: code
generated against an in-place dependency needs `boundaries` narrowed for now.

## Contract

A `ts` node's `## Contract` holds a ```` ```ts ```` block of declarations:
the exact exported surface of `gen/<id>/index.ts`. Prose beside it says what
types cannot: errors thrown (class and `code`), ordering, mutation, resource
use. A `ts` node whose Contract has no ```` ```ts ```` block, or whose
declarations cannot be read, is a graph error. The names it declares are what
`BOUND-2` holds `index.ts` to.

```ts
export interface Line { readonly sku: string; readonly cents: number; readonly qty: number }
/** Throws RangeError with code 'PRICE_RATE' when taxRate is negative. */
export function total(lines: readonly Line[], taxRate: number): number;
```

## Node keys

- `randomness: true|false` (default false): lets the unit call `node:crypto`
  random or key-generation functions (`DET-2`). The tool reads it on any node;
  only `ts` units are scanned for it.

The `tla` target's keys (`models`, `checked-only`, `diagram`) on a `ts` node
are graph errors. A `ts` unit depends only on `ts` units.

## Citations

- **Checks**: every test name starts with the requirement ID(s) it checks:
  `test('PRICE-TAX-1: ...')`, several as `'PRICE-TAX-1, PRICE-TAX-2: ...'`.
  A test is one check.
- **Implementation**: `// req: PRICE-TAX-1` on the code that exists because
  of that requirement, in any file of `gen/<id>/` outside `check/`; a
  requirement that needs no code of its own is listed in a
  `// req-none: <ID> — <why>` comment in `index.ts` (only there).

`trace` of a path also reads a `.ts` file outside every unit.

## How checks run

`check`, `redfirst`, `recheck`, `mutate` and `compare` run the unit's
`check/*.test.ts` files with `node --test --test-reporter=tap`, under the
tool's supervisor (a process group of its own, killed whole when the run ends
or times out; 10 minutes for a unit's suite). A unit with no
`check/*.test.ts` file fails. The TAP output is read per test:

- an **assertion failure** is a test that failed with a node `AssertionError`
  (code `ERR_ASSERTION`): the test itself, or, for a test that failed through
  its subtests, every failing subtest;
- **errored** is anything else: another thrown error (a helper that throws
  before the unit is reached), a timeout, a cancelled subtest, a failing hook,
  a check file that does not load;
- a todo test that fails is not a failure.

**Tests that ran.** A test file that ends before its tests run (a
`process.exit`, a module that returns early) exits 0; so `check` reads the
tests each file declares and fails the unit when one never reports a result.
A name built from a template literal is matched by its text before the first
substitution; one with no such text is not matched (the check warns that the
name cannot be traced). A test in a loop that reports once stands for its
siblings. Start every test name with its requirement ID as literal text.

## Constraints

The library is `targets/ts/constraints/`: `typescript`, `boundaries`,
`no-deps`, `deterministic`, `non-quadratic`. Each says `targets: [ts]` and
what it costs; a project copies those it wants. The protocol's `traceability` constraint is
checked for `ts` units in the forms above. What the tool mechanises, by ID:

| ID | Requires | Mechanised by |
|---|---|---|
| `TS-1` | `tsc --noEmit` passes under the project's `tsconfig.json` | the compiler API over the unit |
| `TS-2` | erasable syntax only; relative imports carry `.ts` | `erasableSyntaxOnly` and a scan of relative import extensions |
| `TS-3` | no `any`, no `as` casts but `as const` and a commented `// narrow:`, no `@ts-` directives; `check/` too | a syntax-tree scan |
| `BOUND-1` | imports only the unit's files, a dependency's `index.ts`, `node:` built-ins | import specifiers |
| `BOUND-2` | `index.ts` exports exactly the contract's names | exports versus the contract's declarations |
| `BOUND-3` | checks import the unit only through `index.ts` | imports of `check/` files |
| `NODEPS-1` | no npm package | import specifiers |
| `DET-1` | no `Math.random`, `Date`, `performance`, `process.hrtime`; no leak of caller-supplied insertion order | a syntax-tree scan (the ordering clause is not mechanised) |
| `DET-2` | crypto randomness only with `randomness: true` | a syntax-tree scan for `node:crypto` random functions |
| `NQ-1` | O(n log n) or better in untrusted input sizes | that a test named `NQ-1: ...` exists |
| `TRACE-1` | every requirement cited by a test name | test names |
| `TRACE-2` | every requirement cited by `// req:` or `// req-none:` | the comments, `req-none` in `index.ts` only |
| `TRACE-3` | no citation of an ID that does not exist | cited IDs |

`NQ-2` is manual. `boundaries` is the protocol's boundary rule
(`workflow/README.md`, "Generated unit layout") in this target's terms.

## Mutation operators

`mutate` generates mutants of every `.ts` file of `gen/<unit>/` outside
`check/`, from the TypeScript syntax tree, by these operators (the keys of
`mutation.json`'s `operators`):

- `cmp`: each of `<` `<=` `>` `>=` swapped for its neighbours, `===` for
  `!==` and back;
- `num`: an integer literal ±1;
- `arith`: `+ 1` and `- 1` swapped, `+` and `-` between numeric-looking
  operands;
- `cond`: an `if`, `while` or ternary condition replaced by `true` and by
  `false`;
- `guard`: a `throw` or `return` statement, or an `if` whose only body throws
  or returns, deleted;
- `str`: an error code swapped for another one of the same file;
- `call`: `Object.freeze(x)` to `x`, `.slice(` and `.subarray(` swapped, a
  `new Uint8Array(x)` copy dropped;
- `swap`: the arguments of a two-argument call inside a comparator or a sort
  callback exchanged.

Type-only syntax, import and export declarations and `// req:` comments are
never touched. A mutant is **invalid** when the mutated file does not parse
or the mutated unit does not load (a dynamic import of `index.ts` and of the
mutated file). Mutants
run in a copy of the unit and its dependencies outside the project, with
`package.json` and `tsconfig.json` copied and `node_modules` linked, not
copied; `--materialize <mutant> <dir>` writes that same tree. A semantic
mutant names a file such as `"file": "decode.ts"`. Gap-closing tests are
`check/adv-<topic>.test.ts`.

## Comparison cases

`compare`'s cross-check A reads `gen/<unit>/check/compare.ts`, written by the
check writer from the spec alone:

```ts
import type * as Unit from '../index.ts';
export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown; }
export function cases(seed: number, count: number): Iterable<CompareCase>;
export function bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }>; // optional
```

`ids` are the requirement IDs a case exercises; `cases` must depend on its
arguments only. An outcome is what `run` returns, or what it throws,
serialised canonically: primitives as themselves, with `undefined`, `-0`,
`NaN`, infinities and `bigint`s tagged; a symbol by its registry key, or its
description; typed arrays and buffers by their bytes; arrays element by
element; plain objects by sorted keys; a thrown value as its constructor name
and its `code`; anything else by a tagged description. Without a
`check/compare.ts`, cross-check A is skipped with a note, and B and C still
run.

**Bench.** When `check/compare.ts` exports `bench`, each item runs at each
size in both generations, alone: CPU time (`process.cpuUsage`), the minimum
of 5 runs after a warm-up. More than twice as slow at the largest size is a
note, never a failure.

## Briefs

The general briefs in `workflow/briefs/` apply to `ts` units with this
target's addenda, `targets/ts/briefs/<role>.md`, which state the file layout
above, the citation forms, how to run and type-check (`check <unit>
--no-tests` for a blind implementer, `npx tsc --noEmit`), the test library
(`node:test`, `node:assert`), the format of `check/compare.ts` and the `NQ-1`
timing recipe. The `ts` target replaces no brief: implementer, check writer,
code adversary and check adversary are the general roles. Per role:

| General brief | `ts` |
|---|---|
| `coordinator.md`, `spec-author.md`, `spec-reviser.md`, `implementer.md`, `check-writer.md`, `adversary-code.md`, `adversary-checks.md`, `port-tests.md`, `adjudication-review.md`, `selective-checks.md`, `selective-code.md` | addendum, the file of the same name in `targets/ts/briefs/` |

Lessons from the project the method was developed with: timing checks use
CPU time (`process.cpuUsage`), not wall-clock time, and must pass with
several suites running at once.

## Status

What the tool enforces for `ts` units, besides the protocol's list
(`workflow/README.md`, "Status"):

- the contract's ```` ```ts ```` block, and the `randomness` value;
- the mechanical constraint checks of the table above: imports and
  boundaries, exported surface versus contract, typecheck, erasable syntax,
  casts, clocks and randomness, presence of an `NQ-1` test, traceability in
  both directions;
- tests that ran: a test file that ends before its declared tests report
  fails the check, whatever its exit status;
- mutation with the operators above and comparison with the canonical
  serialisation and the bench.

What is convention, not enforced:

- what the scaling test measures (the tool checks only that an `NQ-1` test
  exists), and the insertion-order clause of `DET-1`. A scaling test compares
  CPU time at two sizes, so a loaded host can fail a good unit and can also
  let a superlinear one pass (one run in three, in an adopter's report, at a
  load average of about 25): the test is a backstop. Superlinear behaviour
  is for the adversarial code reviewer to find, by reading the code and by
  measuring input families of its own (`adversary-code.md`);
- that every test name starts with its requirement ID as literal text (a
  name that starts with a substitution is not matched to its result).

## This directory

The target's code is here, beside its documents; the tool's core loads it
from the path `spec/config.json` gives and imports nothing else of it.

```
target.ts                the module spec/config.json names: its default export is the
                         factory of workflow/tools/target-api.ts
analyze.ts typecheck.ts  contracts, citations and the constraint scans; the typecheck
tap.ts                   node --test runs, read from TAP
mutants.ts               the mutation operators
compare-runner.ts        runs check/compare.ts in a process of its own
host.ts                  the services the core lends the target
check/                   the target's own tests; tsconfig.template.json is the project
                         tsconfig of targets/ts/ADOPTING.md, which their fixtures copy
```

Its tests: `npm test` in `targets/ts/` (`node --test "check/**/*.test.ts"`,
about a minute), with `workflow/` and `targets/tla/` beside it
(`../../workflow/`, `../tla/`: its fixtures configure both reference
targets) and `typescript` and `@types/node` installed at the repository
root.

## Limits

- A unit is ES modules behind a declared contract, tested with `node --test`
  and `node:assert`; with `boundaries` and `no-deps`, neither code nor tests
  import an npm package.
- The operators change comparisons, arithmetic, conditions, error paths,
  freezing and copies of byte arrays; none changes an `await`, the order of
  effects or an I/O call, so for code that is mostly effects the semantic
  mutants carry the weight.
- `compare` compares what each case returns or throws; effects count only
  where a case returns them.
- `targets/ts/ADOPTING.md` gives the setup and the limits that bear on
  bringing an existing project in.
