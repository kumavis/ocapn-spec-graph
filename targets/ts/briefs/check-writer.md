# Addendum for target `ts`: CHECK WRITER

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `check-writer.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says how they are done for a unit built
> for target `ts`. `selective-checks.md` and `port-tests.md` apply these
> rules too.

Runtime and runner: Node 22.18 or later; `.ts` runs directly via type
stripping; tests use `node:test` + `node:assert/strict`; run with
`node --test "gen/<unit>/check/*.test.ts"` from `<project-root>` — the
bare-directory form does not work.

Files and layout:
- The implementation is `gen/<unit>/*.ts`, with its contract surface in
  `gen/<unit>/index.ts`. Check files may import `../../<dep>/index.ts` to
  build values and `../index.ts` for the unit under test — nothing else from
  `gen/`.
- Write `gen/<unit>/check/*.test.ts` plus helper modules (not named
  `*.test.ts`). The vector data goes into a committed `.ts` data module.
- Also read `<project-root>/tsconfig.json` (the project configuration file
  of this target). Do not modify `package.json` or `tsconfig.json`.

Constraints as they bear on check files: BOUND-3; TS-1/2/3 apply to test
files (strict, erasable syntax, `.ts` import extensions, no `any`, no `as`
except `as const` or a narrowing carrying a `// narrow:` comment);
NODEPS-1 (`node:` built-ins are fine).

Citations (TRACE-1): every requirement ID starts at least one test name;
EVERY test name starts with a literal requirement ID, several as
`'X-A-1, X-B-2: …'`. Scaling tests are named `NQ-1: …` and follow the
recipe of `non-quadratic` (n versus 8n, a ratio below 24), where that
constraint covers the unit; report `NQ-1` in your coverage.

Errors: assert the error's class, `code` or kind as the node states it.

Comparison: write `gen/<unit>/check/compare.ts`. Its cases run in a process
per generation and their outcomes are compared after a canonical
serialisation: values, bytes of typed arrays, sorted keys of plain objects,
and for a throw the error's constructor name and `code`. Its interface:

```ts
import type * as Unit from '../index.ts';
export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown; }
export function cases(seed: number, count: number): Iterable<CompareCase>;
export function bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }>; // optional
```

- `cases(seed, count)` is the case generator: no clock, no `Math.random`.
- `run(unit)` runs a case; it returns the outcome as plain data or lets the
  unit's error propagate.
- `bench()` is the optional benchmark: a `run(unit, n)` per operation with a
  resource requirement, with increasing `sizes`.
- Check it: run `cases(1, 2000)` twice and compare the names, and run every
  case against the unit once `index.ts` exists (outside the project, in
  `<scratch-dir>`).

Timing: measure CPU time with `process.cpuUsage`.

Running: poll for `gen/<unit>/index.ts` before running your tests. For fault
injection, wrap the real `index.ts`.

Verification: `npx tsc --noEmit -p <project-root>` (only errors in your
`check/` files are yours), then the tool's `check` as the general brief
says.
