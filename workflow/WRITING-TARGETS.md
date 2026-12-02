# Writing a target

The protocol (`README.md`) names no implementation language. A **target**
says how units of one language or formalism are built and checked; a node
names it with `target:`. This is for whoever writes a target: what it must
provide and why, what is optional, and how a project declares it. The
reference targets, `targets/ts/README.md` and `targets/tla/README.md`, are
worked examples of every point below.

**Reference tool status.** The reference tool in `tools/` implements this
protocol. In this version the two reference targets, `ts` and `tla`, are
still built into the tool; their documents, briefs and constraint libraries
are already separate, under `targets/`. Moving their code out behind the
interface in `WRITING-TARGETS.md` is in progress, and until it lands a
project cannot yet add a target of its own without changing the tool.

The interface below, and what the core does with it, are the designed ones:
the tool does not load external targets yet, nor read `targets` or
`defaultTarget` from `spec/config.json`. Where today's tool behaves
differently, this document says so.

## What stays in the core

The core owns the unit directory `gen/<id>/`; the rule that the
**implementation is every file outside `check/`** and the **checks are
`check/`**; the records `lock.json`, `redfirst.json`, `recheck.json`,
`mutation.json` and `compare.json`; every hash ("the contract changed" is
the hash of the `## Contract` section, never a parse of it); staleness,
`plan`, the red-first verdicts, the lock forms and their gates, `recheck`,
hand-edit detection, holes, `trace` and `impact`; and traceability
(`TRACE-1` to `TRACE-3`), computed from the citations the target reports. A
target reports facts; the core decides whether a unit may be locked.

## What a target must provide

**Files.** Which files of `gen/<id>/` it analyses as implementation and as
checks (the split by `check/` stands), and its **evidence directories**,
unit-relative and written only by the tool (the `tla` target's `traces/`):
the core excludes them from every hash and from hand-edit detection. Two
targets may not claim the same directory.

**Citations, in both directions.** For each file, the requirement IDs it
cites and where: an implementation citation on the code that exists because
of a requirement; a none-citation for a requirement that needs no code of its
own, with its reason, and the place it must stand; a check citation for each
declared check, naming the IDs it checks; skipped checks, shown but not
counted. Give the core the three forms as text, which it quotes in its
messages, and report placement errors (a none-citation in the wrong file) as
findings under `TRACE-2`. Without citations `plan` cannot name the checks and
code a change touches, and the selective path is closed.

**Running checks, one outcome per declared check.** Run the unit's checks
under the host's supervisor (a process group of its own, killed whole on exit
or timeout) and return a result for every check the files declare:

| Outcome | Meaning | Why the gates need it |
|---|---|---|
| `pass` | the check reached its verdict and it was true | — |
| `assertion` | the check reached its verdict and it was false | the only red-first evidence that old code gave a wrong answer; a mutant kill |
| `errored` | anything else: a helper failed, a file did not load, a timeout, a cancellation | may be a broken check; red-first stops on it (`errored checks`) |
| `not-run` | declared, but no result came back | a run that ended early must not pass; `check` fails the unit |
| `skipped` | declared as skipped | shown by `trace`, counted nowhere |

Tell assertion from errored as the language does (`ts`: code
`ERR_ASSERTION`; `tla`: a counterexample is an assertion failure, a parse or
evaluation error is errored).

**Constraints.** A library of constraint files with `targets: [<name>]`,
each saying what it costs, and the IDs the target checks mechanically, with
one line each on how; an in-scope ID nothing mechanises is reported as
manual. A target may mechanise the protocol's traceability rule under IDs of
its own (the `tla` target's `TLA-7`).

**An implementer-only run.** The constraint checks that need no check files
(type checks, import rules, scans), for a blind implementer's `check <unit>
--no-tests`.

## Hooks a target may provide

- **Node keys**: frontmatter keys only its nodes take, each with a kind and a
  help line, and semantic validation of them (the `tla` target's `models`
  must name units). A key of another target is a graph error.
- **Contract**: read the `## Contract` section for its own checks (the `ts`
  target holds the unit's exported names to the declared ones); absent, the
  contract is prose.
- **Dependencies between targets**: which targets its units may depend on;
  absent, only its own. The reference targets keep code and models apart.
- **Status notes** ("modelled by <unit>"); **settings** from its key in
  `spec/config.json`; a **file outside any unit** for `trace <path>`.

## Optional capabilities

| Capability | Provides | Without it, the core |
|---|---|---|
| tree | prepares a copy of the project to run a unit's checks in (the `ts` target copies its project files and links its packages) | refuses `mutate` and `compare` (exit 2) |
| mutation | operator names; mechanical mutants of implementation files, never on citations, with stable positions; whether a mutated file is well formed and whether the unit loads | refuses `mutate`; prints no mutation warnings at lock; `lock --selective` rests on red-first and the full check, and says so |
| comparison | the name of its cases file in `check/`; a job that runs the cases and writes `[{ name, ids, outcome }]` with canonical outcomes; optionally a bench job | runs cross-checks B and C when it has a tree, and skips A and the bench with a note (designed; in this version `compare` refuses a unit of a target without comparison, exit 2) |
| commands | commands of its own (`fetch-tools`, `diagram`) | — |

Their evidence uses the protocol's records (`mutation.json`,
`compare.json`), so the gates stay in the core.

## Declaring targets in a project

A project names the targets it uses in `spec/config.json`:

```json
{
  "targets": { "ts": "../targets/ts/target.ts", "tla": "../targets/tla/target.ts" },
  "defaultTarget": "ts",
  "tla": { "workers": 1 }
}
```

`targets` maps a name, the one nodes and constraints use, to a module path
resolved against the spec root. `defaultTarget` is the target of a node
without `target:` and of a constraint without `targets:`; it is required when
any omits them. A top-level key equal to a target's name is that target's
settings. Errors name the cause: an unknown target in a node, a module that
fails to load, two targets claiming one command or evidence directory. A
target is copied into the repository like the tool, never installed as a
package under `node_modules` (the runtime refuses to strip types there); it
imports nothing of the core at run time, only types, and receives what it
needs from the host.

## Briefs

The general briefs (`briefs/`) state each role's inputs, blindness, outputs
and report. A target supplies, per role, an **addendum** (its file layout,
citation forms, how to run and type-check, its check-library conventions) or
a **replacement** brief where the role is shaped differently, which must
restate the same blindness (the `tla` target's model author, property
writer and model adversary). Its README lists, per role, which it supplies.

## The interface

The type is the tool's API, and the tool is written in the language of the
`ts` target, so it is shown in that language; a target need not be.

Illustration (target `ts`):

```ts
// workflow/tools/target-api.ts — imported by targets with `import type` only.
export const TARGET_API = 1;
export type TargetFactory = (host: Host, name: string, config: unknown) => Target | { errors: string[] };
export interface Target {
  readonly api: typeof TARGET_API;           // refused at load when it differs
  readonly description: string;              // one line, for status and --help
  readonly runner: string;                   // how checks run, for the report
  readonly evidenceDirs: readonly string[];  // unit-relative dirs the target writes, never hashed
  readonly constraintLibrary: string;        // dir (relative to the module) of its constraint files
  readonly mechanised: Readonly<Record<string, string>>; // requirement ID → how this target checks it
  readonly nodeKeys?: Readonly<Record<string, NodeKey>>;
  validateNode?(node: NodeView, graph: GraphView): Issue[];
  contract?(section: { text: string; line: number }): { names: string[]; errors: string[] };
  mayDepend?(dependencyTarget: string): boolean;          // absent: same target only
  statusNotes?(node: NodeView, graph: GraphView): string[];
  analyze(unit: UnitView, opts: { scan: boolean }): FileAnalysis[];         // citations + findings per file
  readonly citationForms: { impl: string; none: string; check: string };  // for core messages
  traceFile?(abs: string, rel: string): FileAnalysis | null;             // a path outside any unit
  findings(units: UnitView[], opts: { implOnly: boolean }): Map<string, TargetFindings>;
  runChecks(unit: UnitView, opts: { treeRoot?: string; timeoutMs?: number }): ChecksRun;
  loadConfig?(raw: unknown, root: string): { config: unknown; errors: string[] };
  tree?: TreeCapability;
  mutation?: MutationCapability;
  comparison?: ComparisonCapability;
  commands?: Readonly<Record<string, TargetCommand>>;
}
export interface NodeKey { kind: 'bool' | 'list' | 'nodes' | 'requirements' | 'mapping'; help: string }
export interface TargetFindings { byRequirement: Map<string, Finding[]>; warnings: Finding[] }
export interface FileAnalysis { rel: string; abs: string; inCheck: boolean; citations: Citation[];
  findings: { req: string; line: number; message: string }[]; warnings: { line: number; message: string }[] }
export interface Citation {
  role: 'impl' | 'none' | 'check' | 'check-skipped' | 'group'; ids: string[]; line: number; name: string; note: string;
  counts: boolean }               // false: shown by trace, not counted
export type Outcome = 'pass' | 'assertion' | 'errored' | 'not-run' | 'skipped';
export interface CheckResult { name: string; file: string; ids: string[]; outcome: Outcome; error: string }
export interface ChecksRun {      // results: one per declared top-level check; ok: the runner exited normally
  results: CheckResult[]; ok: boolean; message: string; report?: string[]; details?: Record<string, unknown>[] }
export interface TreeCapability { prepare(projectRoot: string, dest: string): void }
export interface MutationCapability {
  readonly operators: readonly string[];               // keys of mutation.json `operators`
  mutants(impl: Map<string, string>): Mutant[];        // mechanical mutants, stable ids, never on citations
  problem(file: string, text: string): string;         // '' when a mutated file is well formed, else why
  loads?(treeRoot: string, unit: string): Promise<string>; // '' when the mutated unit loads
}
export interface ComparisonCapability {
  readonly casesFile: string;
  cases(treeRoot: string, unit: string, seed: number, count: number): Job; // writes [{ name, ids, outcome }]
  bench?(treeRoot: string, unit: string): Job;                            // writes [{ name, sizes, cpuUs[] }]
}
export interface Job { command: string; args: string[]; cwd: string; out: string } // run under the supervisor
export type TargetCommand = { usage: string; run(ctx: CommandContext, host: Host): Promise<RunResult> | RunResult };
export interface Host {  // what the core lends a target
  runSupervised: typeof runSupervised; runSupervisedAsync: typeof runSupervisedAsync;
  runSupervisedBatch: typeof runSupervisedBatch; unitFiles(root: string, id: string): Map<string, string>;
  parseIdList(s: string): { ids: string[]; rest: string }; ID_SOURCE: string; sha256(d: string | Buffer): string;
  listFiles(dir: string): string[]; relTo(root: string, abs: string): string; cmp(a: string, b: string): number;
}
// UnitView: { id, root, dir, files, node: NodeView | null, graph: GraphView }
// NodeView: { id, file, requirements, depends, contractText, contractLine, keys: Map<string, unknown>, world }
// GraphView: { node(id), hasRequirement(id), targetOf(id), constraintsInScope(id) }
```
