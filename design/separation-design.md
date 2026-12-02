# Separating the spec-graph protocol from its targets

Design, read-only study of branch `claude/tender-noether-okosm9` at 2ff1075. Names
functions and sections, not lines; assumes the gate fixes in progress (red-first, lock,
recheck, check) land first.

## 0. Recommendation

The protocol (`workflow/`) names no implementation language or formalism. A **target**
is a directory with a module that implements one TypeScript interface
(`workflow/tools/target-api.ts`), plus its documents, brief addenda and constraint
library. A project declares the targets it uses in `spec/config.json`; the tool loads
them from there. Nodes keep naming their target with `target:`; a project-level
`defaultTarget` keeps every existing `ocapn/` node, constraint and lock valid without
touching a hashed byte.

**Location: top-level `targets/ts/` and `targets/tla/`, beside `workflow/` and `ocapn/`,
not under `ocapn/targets/`.** Reasons, in order of weight:

1. Nothing in either target is OCapN content; the OCapN-specific part is the *choice*,
   which lives in `ocapn/spec/config.json` as it would in an adopter's repository. Under
   `ocapn/`, adopters would fetch reference targets from inside another project.
2. `pages.yml` checks out `workflow/` only "so nothing else in the repository can reach the
   site"; `sparse-checkout: workflow targets` keeps that rule, `ocapn/targets/` breaks it.
3. Target tests run the tool on toy fixtures; under `ocapn/` they would join a workspace
   whose `npm test` is the generated checks `gen/*/check`.
4. The vocabulary guard (`agnostic.test.ts`) extends to `targets/` unchanged; under
   `ocapn/` it would have to exempt a subtree of the project it guards against.

The owner's sentence is still met literally: `workflow/` mentions neither TS nor TLA+,
and only `ocapn/` selects them. (Owner question 1.)

```
workflow/                       the protocol: method, tool core, worked example target
  ADOPTING.md  README.md  WRITING-SPECS.md  WRITING-TARGETS.md (new)
  briefs/        general role briefs (11), README.md (roles, blindness, addenda)
  constraints/   traceability.md (neutral wording)
  examples/text-target/         toy target: target.ts, run.ts, constraints/text.md, README.md
  tools/         specgraph.ts (core), target-api.ts (new, types), targets.ts (loader),
                 mutate.ts, compare.ts (core orchestration), specgraph-svg.ts,
                 specgraph-explorer.ts, site.ts
  tools/check/   core tests (text target), guard tests, site tests
targets/ts/                     reference target "ts"
  README.md  ADOPTING.md  target.ts  analyze.ts  typecheck.ts  tap.ts  mutants.ts
  compare-runner.ts  tsconfig.template.json  briefs/*.md (addenda)
  constraints/{typescript,boundaries,no-deps,deterministic,non-quadratic}.md  check/*.test.ts
targets/tla/                    reference target "tla"
  README.md  ADOPTING.md  target.ts  tla.ts  spacetime.ts  briefs/{model-author,
  property-writer,adversary-model}.md  constraints/tla.md  check/*.test.ts
ocapn/spec/config.json (new)    { "targets": {...}, "defaultTarget": "ts" }
```

## 1. Inventory

Classes: **P** general protocol, **TS** TypeScript target, **TLA** TLA+ target, **RT** tool
runtime (TypeScript because the tool is). "Mixed" means the section's idea is P and its
wording or examples are TS/TLA.

### 1.1 Documents

| Document, section | Class | What is specific |
|---|---|---|
| README, intro | mixed | "A unit is TypeScript by default… TLA+ model" paragraph → TS/TLA; rest P |
| README, Project layout | mixed | `package.json`/`tsconfig.json` lines, `index.ts`, `*.test.ts`, `compare.ts`, `*.tla`, `*.cfg`, `traces/`, `.tools/` → TS/TLA; `spec/*`, records, `.upstream/` P |
| README, Adopting the workflow | mixed | script list P (minus `fetch-tools`, `diagram`); `typescript` package, Java, `fetch-tools` → TS/TLA |
| README, Roles | mixed | implementer "`gen/<id>/*.ts`" → neutral; property-writer row → TLA |
| README, Graph / Authored nodes / Holes / Closed world | P | hole example evidence `tax-3.test.ts` is illustrative TS |
| README, Changing a requirement | mixed | assertion failure defined as node `AssertionError`/`ERR_ASSERTION` → TS; `// req:` → "implementation citations"; tiers, gates P |
| README, Comparing generations | mixed | A/B/C, verdict, whole-unit rule P; `check/compare.ts` contract (ts block), canonical serialisation, `process.cpuUsage` bench → TS |
| README, Behaviour node format | mixed | `target: ts (default) or tla`, `randomness` (DET-2) → TS; `models`/`checked-only`/`diagram` paragraph → TLA; "```ts block" in Contract → TS |
| README, Generated unit layout | mixed | ts table, tla sentence → TS/TLA; lock/redfirst/mutation/compare record schemas P (`operators` names in mutation.json are target data) |
| README, Full generation step by step | mixed | steps P; "For a tla unit, step 2…" → TLA; lessons (`process.cpuUsage`, escapes) TS/P |
| README, Adversarial review | P | |
| README, Mutation testing | mixed | selection, running, classification, record, report P; operator list (`cmp`…`swap`, `Object.freeze`, `Uint8Array`), `adv-*.test.ts` → TS |
| README, Targets + TLA+ models (incl. Diagrams) | TS/TLA | ~185 lines → `targets/tla/README.md`; target table → WRITING-TARGETS + target READMEs |
| README, Traceability | mixed | "both directions" P; `test('PRICE-TAX-1: ...')`, `// req:`, `index.ts`, `\* req:` → TS/TLA |
| README, Commands | mixed | `fetch-tools`, `diagram`, tla clause of `check`, "(ts units…)" of `compare`, `package.json, tsconfig.json` in `--materialize` → TS/TLA |
| README, Status | mixed | enforced list: typecheck/casts/clocks/NQ-1 → TS; TLA-1..7, SANY/TLC, fetch-tools, "Planned: mutation of models" → TLA |
| ADOPTING 1 | mixed | "exported TypeScript declarations", `// req:`, "languages other than TypeScript and TLA+", "a core of TypeScript functions" |
| ADOPTING 2 | mixed | Node/curl/sha256 P (tool runtime); Java → TLA; `npm install typescript @types/node` → TS (core will not need it) |
| ADOPTING 3 | mixed | spec root P; strict `tsconfig.json`, `type=module`, constraint list → TS; "constraints: 7" changes |
| ADOPTING 4 | mixed | step table P; "For a TLA+ unit… fetch-tools… model-author.md" → TLA |
| ADOPTING 5 | P | ("Do not commit before mutate --changed" applies when the target has mutation) |
| ADOPTING 6 | mixed | 6.1 imports of `index.ts`, `allowImportingTsExtensions`, BOUND-1/NODEPS-1; 6.6 `legacy.js`, `index.ts`, `node --test`, Jest/Mocha → TS; 6.2–6.5, 6.7–6.9 P with TS examples |
| ADOPTING 7 | mixed | "leftover `node --test` (and `java`) processes" → "the target's processes" |
| ADOPTING 9 | mixed | "Targets are ts and tla only", "What a unit can be" (ES modules, node:assert, npm), mutation-operator limits → TS/TLA; shape, thresholds, gate gaps P |
| ADOPTING 10 | mixed | "model behaviour in TLA+" row → TLA |
| WRITING-SPECS 2 | mixed | "Links to code" bullet: `// req:`, `index.ts`, `test('SLUG-LEN-1')`, `\* req:` |
| WRITING-SPECS 3 | mixed | example node: ```ts contract `toSlug(title: string, maxLength?: number)`, `RangeError` with `code`; vectors "throws" |
| WRITING-SPECS 4, 10 | mixed | decision example "throws a `RangeError`"; before/after "`parseConfig` throws a `SyntaxError`" |
| WRITING-SPECS 1, 5–9, 11 | P | |

### 1.2 Briefs

| Brief | Class | Specific content |
|---|---|---|
| README | mixed | tla roles table rows, blindness of model author/property writer → TLA |
| coordinator | mixed | tla step-2/3 paragraph → TLA; "errored checks… throw" wording; `check/compare.ts` → TS |
| spec-author | mixed | "spec-driven TypeScript project"; Contract first = `index.ts` + `ts` block + "errors thrown (class and code)" → TS addendum; tla node section → TLA addendum |
| spec-reviser | mixed | project line; "declared TypeScript types" |
| implementer | mixed | project line, `index.ts`, TS-3, `// req:`, `tsconfig.json`, `npx tsc --noEmit` → TS addendum |
| check-writer | mixed | `node:test`/`node:assert`, `*.test.ts`, `.ts` data module, `check/compare.ts` format, NQ-1 timing recipe, `npx tsc` → TS addendum (~60% of the brief) |
| adversary-code | mixed | project line, `.ts`, `node:test` minimal test, `process.cpuUsage` |
| adversary-checks | mixed | project line, `node:test`, mutate (needs mutation capability) |
| port-tests | mixed | `../index.ts`, `adv-<topic>.test.ts`, TS-3, `node --test`, `npx tsc` |
| selective-checks | mixed | `node:assert`, `check/compare.ts`, `npx tsc` |
| selective-code | mixed | `// req:`, `npx tsc` |
| adjudication-review | mixed | project line only |
| model-author, property-writer, adversary-model | TLA | whole briefs |

### 1.3 Constraints (`workflow/constraints/`)

| File | Class | Note |
|---|---|---|
| traceability (TRACE-1..3) | P | wording is TS (`gen/<id>/check/` test names, `// req:`, `index.ts`): rewrite neutrally |
| typescript (TS-1..3) | TS | |
| boundaries (BOUND-1..3) | TS | principle (only dependencies' contracts) is P and stays in the README; IDs/mechanism TS |
| no-deps (NODEPS-1) | TS | npm, `node:` |
| deterministic (DET-1..2) | TS | AST scan, `node:crypto` |
| non-quadratic (NQ-1..2) | TS | mechanism "a check citing NQ-1 exists" is neutral; the check recipe (`process.cpuUsage`) is TS. Stays with TS; another target may ship its own copy |
| tla (TLA-1..7) | TLA | TLA-7 is TLA's traceability |

`ocapn/spec/constraints/*` are the project's copies and are **not touched** (their bytes are
hashed into every lock).

### 1.4 Tool sources

`specgraph.ts` (by function/region):

| Function / region | Class |
|---|---|
| header usage comment, `USAGE` | P, except `fetch-tools`, `diagram` lines and "ts (the default) or tla" → generated from loaded targets |
| `ID_SRC`, `ID_RE`, `ID_LIST_RE`, `REQUIRED_SECTIONS`, statuses, hole classes, `WORLDS`, selective thresholds | P |
| `TEST_NAME_IDS_RE` (test-name citations, also read by `classifiedFailures`), `RANDOM_RE`, `GLOBAL_OBJECTS`, `NARROW_RE`, `TS_DIRECTIVE_RE` | TS |
| `MECHANISED` | split: TRACE-1..3 → P (core); BOUND, NODEPS, TS, DET, NQ → TS |
| types `Issue`…`Lock`, `LockDep`, `NodeChanges`, `UnitStatus`, `Finding`, `ReqResult`, `UnitCheck` | P |
| `BehaviourNode.randomness` | TS key; `models`, `checkedOnly`, `diagram` → TLA keys; `target: TargetName` → `string` |
| `ConstraintNode.targets` (`string[]`); `Spec.tla: TlaConfig` → `Spec.targetConfig: Map<string, unknown>` | P |
| `TestRun.runner` default `'node --test'` | TS (target's `runner`) |
| `Citation`, `FileAnalysis` | P shape; `imports` leaves the shared shape (TS-private) |
| helpers (`sha256`…`pad`, `parseIdList`, `parseFrontmatter`, `parseSections`, `extractRequirements`, `normaliseText`, `nodePartHashes`) | P |
| `tsBlocks`, `collectBindingNames`, `contractNamesOf` | TS (contract hook) |
| `inScope`, `unitTarget` | P (target as string) |
| `parseFlowMapping` | P utility (frontmatter mappings for target keys); `regexGroups` → TLA |
| `loadSpec` | P, except: target enum check, `models`/`checked-only`/`diagram`/`randomness` parsing, "applies to a node with target: tla only", ts contract parse, the ts↔tla dependency rule, `models` validation → target hooks |
| `loadSources`, `cloneHead`, `upstreamHash`, `blockingHoles`; `loadSelective` (its "unknown key (expected selective, tla)" becomes "selective, targets, defaultTarget, or a target name") | P |
| `unitDirOf`, `UNIT_RECORDS`, `EVIDENCE_FILES`, `isUnitRecord`, `unitFiles`, `isImplFile`, `filesHash`, `readUnitRecord`, `committedGenerationDiffers` | P; `EVIDENCE_DIRS = ['traces']` → union of loaded targets' `evidenceDirs` |
| `evidenceWarnings`, `changedMutationGate` | P (mutation/compare record schemas are protocol) |
| `unitClosure`; `copyUnitTree` except copying `package.json`/`tsconfig.json` and linking `node_modules` (→ TS `tree.prepare`) | P |
| `findNodeModules`, `testFilesOf` | TS |
| `readLock`, `nodeChanges`, `describeChanges`, `constraintChanges`, `currentConstraintHashes`, `lockDeps`, `lockDrift`, `unitStatus` | P |
| `dottedName`, `leftmostIdentifier`, `isNamePosition`, `isTypeOnly`, `testCallKind`, `hasSkipOption`, `analyzeFile`, `analyzeTsUnit` | TS |
| `typecheck` | TS |
| `TEST_TIMEOUT_MS`, `SUPERVISOR`, `runSupervised`, `runSupervisedAsync`, `BatchJob`, `runSupervisedBatch` | RT (host services; the supervisor spawns `process.execPath`, the batch any command) |
| `runTests`, `unescapeTap`, `tapDiagnostics`, `classifiedFailures`, `failingTests` | TS (node `--test` TAP) |
| `analyzeUnit`, `checkUnits` (dispatch; gains result assembly, HAND-EDIT, LAYOUT, TRACE), `handEditResult` | P |
| `checkTsUnits` | split: TS-1/2 (typecheck, non-.ts files, extensions), TS-3, BOUND-1..3, NODEPS-1, DET-1/2, NQ-1 → TS; TRACE-1..3 → P; HAND-EDIT, LAYOUT, per-constraint assembly loop → P |
| `allCitations`, `traceId`, `tracePath` | P, except `tracePath`'s "`.ts` file outside a unit" fallback and `unitTarget(...) !== 'ts'` → target `traceFile` |
| `impact`, `expandRef`, `dependantsOf`, `dependantsToRecheck`, `planUnit`, `changedFraction`, red-first types and `redFirstVerdict`, `readRedFirst`, `implDrift`, git helpers, `fetchSource` | P |
| `modelledBy`, the "modelled by … (target tla)" note in `targetNotes` | TLA (`statusNotes` hook); "target X" note P |
| `failureLines` (`not ok` TAP lines), `fmtUnitCheck` | P, but printing failing checks from `CheckResult[]`, not TAP |
| `runAsync`: `fetch-tools` import of `tla.ts`, `unsupported` gate, mutate/compare dispatch | P dispatch; `fetch-tools` → target command |
| `run`: `diagram` branch | TLA command |

Other files:

| File | Region | Class |
|---|---|---|
| `targets.ts` | `TARGET_NAMES`, `DEFAULT_TARGET`, `TS`, `TLA` objects, `targetNamed` | replaced by loader (P) and `target-api.ts` (P) |
| `mutate.ts` | `OPERATORS`, `REQ_COMMENT_RE`, `CODE_RE`, `NUMERIC_NAME_RE`, `COMPARATOR_NAME_RE`, `CMP_SWAPS`, `NUMERIC_BINARY`, `isOffLimits`, `numericLooking`, `throwingFunctions`, `editsOf`, `quoteLike`, `integerText`, `toMutant`, `parse`, `generateMutants`, `implSources` (`.ts` filter), `unitMutants`, `syntaxProblem`, `loadProblem`, `testArgs` | TS |
| `mutate.ts` | `CLASSES`, `Mutant`/`MutantRecord`/`MutationRecord`/`ChangedRecord`, extras (`parseExtras`, `resolveExtra`), `rng`, `shuffle`, `sampleMutants`, `readMutation`, `writeMutation`, `parseDiffLines`, `changedLines`, `mutantSpan`, `changedMutants`, `summarize`, report formatting, `unifiedDiff`, `runOne` (minus its args), `pool`, `parseArgs`, `mutateCommand` | P |
| `compare.ts` | `get`, `iterate`, `ctorName`, `canonical`, `thrownOutcome`, `caseOutcome`, `runner`, the `--runner` self-invocation, bench measurement | TS |
| `compare.ts` | `oldGeneration`, `CompareRecord`, `parseArgs`, `compareCommand` (B, C, explained/unexplained, verdict, record) | P |
| `tla.ts` | everything (tools pin, config, fetch-tools, SANY/TLC, parsing, TLA-1..7, diagrams) | TLA; drops its copies of `ID_SRC`, the assembly loop and `handEditResult` use |
| `spacetime.ts` | everything | TLA |
| `specgraph-svg.ts` | `countLines` counts `*.ts` in/out of `check/` | P with a TS assumption → count all unit files by `isImplFile` |
| `specgraph-explorer.ts` | | P |
| `site.ts` | `describe` handles `.md`, `.ts` | RT; publishes `workflow/` only → gains target bundles |
| `package.json`, `tsconfig.json` (workflow) | `typescript` devDependency, strict flags | RT for the tool's own typecheck; their use as the project's `tsconfig.json` (ADOPTING 3, `makeFixture`) → TS `tsconfig.template.json`; the core no longer needs `typescript` at run time |

### 1.5 Tests, fixtures, site

Fixtures: `fixture.ts` is mixed: process helpers (`runIn`, `workDir`, `processesIn`, `settled`,
`gitIn`, `gitCommitAll`, `Fixture`, `decisionMd`, `upstreamMd`, `holeMd`) are P; `makeFixture`
copies `tsconfig.json`, writes `type: module`, links `node_modules` with `typescript`, and copies
`workflow/constraints/` (TS); `ALPHA_MD`, `BETA_MD`, `GOOD_FILES`, `ALPHA5_*` are TS units.
`tla-fixture.ts` is TLA (and builds on the TS fixture: mixed graphs).

Test files (counts measured by running each file; 293 in all, §6.2):

| File | Tests | Asserts | Home after |
|---|---|---|---|
| agnostic | 2 | vocabulary guard | core (extended, §5) |
| authored | 36 | decisions/upstream/hole records | core (vehicle: TS units only for graph presence) |
| holes | 15 | blocking, applied | core |
| sources | 15 | sources.json, fetch-upstream | core |
| requirements | 17 | per-requirement/section hashes | core |
| lock | 4 | lock format | core |
| status | 13 | status output | core |
| depnode | 10 | dependency node hashes, recheck state | core |
| recheck | 12 | recheck | core |
| redfirst | 11 | red-first gate, verdicts | core (classification by target results) |
| selective | 18 | thresholds, `lock --selective` | core |
| trace | 3 | trace | core |
| processes | 4 | supervisor, batch | core (RT) |
| site | 7 | site build | core (RT) |
| check | 26 | TS-n, BOUND-n, NODEPS, DET, TRACE, HAND-EDIT | TS, except HAND-EDIT/TRACE cases → core |
| errored | 6 | TAP classification | TS |
| mutate | 25 | operators, runs, classification | TS (operators) + core (record, sampling, extras, classify) |
| changed | 10 | `mutate --changed`, selective mutation gate | core gate on text target + TS for TS mutants |
| compare | 11 | A/B/C, canonical | TS (A, canonical) + core (B/C, verdict) |
| tla-check, tla-diagram, tla-graph, tla-lifecycle, tla-values | 6+12+17+2+11 | TLA | TLA (tla-graph's cross-target dependency cases → core with two text-target instances) |

The site generator publishes `workflow/` (ENTRY `ADOPTING.md`, `llms.txt`, `llms-full.txt`,
`specgraph-workflow.tgz`); `pages.yml` sparse-checks out `workflow` only.

## 2. The target interface

### 2.1 What stays in the core, by protocol rule (not by target)

- Unit directory `gen/<id>/`; **implementation = every file outside `check/`; checks = `check/`**;
  records `lock.json`, `redfirst.json`, `mutation.json`, `compare.json` (the last two are the
  evidence formats of the mutation and comparison capabilities and their gates; protocol-level
  so the gates stay in the core); evidence directories = union of loaded targets' `evidenceDirs`
  (today `traces/`), so `unitFiles`/`filesHash` and every lock hash are unchanged.
- **"The contract changed"** = `sha256` of the `## Contract` section text, as today
  (`contractHash`, `lockDeps`, `unitStatus`, `planUnit`). The core never parses a contract;
  a target may read it for its own checks (TS BOUND-2) via the `contract` hook.
- **Traceability** TRACE-1..3, computed by the core from the target's citations (§2.3).
- HAND-EDIT, LAYOUT (evidence directory of another target), the per-constraint result
  assembly (`manual` for an in-scope requirement no one mechanises), lock refusal, staleness,
  plan, red-first verdicts, recheck, trace, impact, holes.

### 2.2 The type

```ts
// workflow/tools/target-api.ts — imported by targets with `import type` only.
export const TARGET_API = 1;
/** A target module's default export. `name` is the key the project's config gives it. */
export type TargetFactory = (host: Host, name: string, config: unknown) => Target | { errors: string[] };

export interface Target {
  readonly api: typeof TARGET_API;           // refused at load when it differs
  readonly description: string;              // one line, for status and --help
  readonly runner: string;                   // how checks run, for the report ('node --test', 'tlc')
  readonly evidenceDirs: readonly string[];  // unit-relative dirs the target writes, never hashed ('traces')
  readonly constraintLibrary: string;        // dir (relative to the module) of constraint files it brings
  readonly mechanised: Readonly<Record<string, string>>; // requirement ID → how this target checks it

  // Nodes
  readonly nodeKeys?: Readonly<Record<string, NodeKey>>; // frontmatter keys only this target's nodes take
  validateNode?(node: NodeView, graph: GraphView): Issue[]; // semantic checks of those keys (models → a code unit)
  contract?(section: { text: string; line: number }): { names: string[]; errors: string[] }; // absent: prose contract
  mayDependOn?(dependencyTarget: string): boolean;        // absent: same target only (today's rule)
  statusNotes?(node: NodeView, graph: GraphView): string[]; // e.g. "modelled by ordering"

  // Traceability (both directions)
  analyze(unit: UnitView, opts: { scan: boolean }): FileAnalysis[]; // citations + target findings per file
  readonly citationForms: { impl: string; none: string; check: string }; // for core messages: '// req: <ID>'
  traceFile?(abs: string, rel: string): FileAnalysis | null; // a path outside any unit (ts: any .ts file)

  // Constraint checks and runs
  findings(units: UnitView[], opts: { implOnly: boolean }): Map<string, TargetFindings>; // batched (one tsc program)
  runChecks(unit: UnitView, opts: { treeRoot?: string; timeoutMs?: number }): ChecksRun; // sync, supervised

  // Optional capabilities
  loadConfig?(raw: unknown, root: string): { config: unknown; errors: string[] }; // config.json "<name>": {...}
  tree?: TreeCapability;            // run the unit's checks in a copy (needed by mutation and comparison)
  mutation?: MutationCapability;    // `mutate`; selective-lock mutation gate
  comparison?: ComparisonCapability; // cross-check A and bench of `compare`
  commands?: Readonly<Record<string, TargetCommand>>; // e.g. fetch-tools, diagram
}

export interface NodeKey { kind: 'bool' | 'list' | 'nodes' | 'requirements' | 'mapping'; help: string }
export interface TargetFindings { byRequirement: Map<string, Finding[]>; warnings: Finding[] }

export interface FileAnalysis { rel: string; abs: string; inCheck: boolean; citations: Citation[];
  findings: { req: string; line: number; message: string }[]; warnings: { line: number; message: string }[] }
export interface Citation {      // role: req / req-none / test / skipped test / suite, as today's `kind`
  role: 'impl' | 'none' | 'check' | 'check-skipped' | 'group'; ids: string[]; line: number; name: string; note: string;
  counts: boolean }               // false: shown by trace, not counted (ts: req-none outside index.ts)

export type Outcome = 'pass' | 'assertion' | 'errored' | 'not-run' | 'skipped';
export interface CheckResult { name: string; file: string; ids: string[]; outcome: Outcome; error: string }
export interface ChecksRun {      // results: one per declared top-level check; ok: the runner exited normally
  results: CheckResult[]; ok: boolean; message: string; report?: string[]; details?: Record<string, unknown>[] }
export interface TreeCapability { prepare(projectRoot: string, dest: string): void } // ts: package.json, tsconfig, node_modules link
export interface MutationCapability {
  readonly operators: readonly string[];               // keys of mutation.json `operators`
  mutants(impl: Map<string, string>): Mutant[];        // mechanical mutants, stable ids, never on citations
  problem(file: string, text: string): string;         // '' when a mutated file is well-formed, else why (invalid)
  loads?(treeRoot: string, unit: string): Promise<string>; // '' when the mutated unit loads (ts: dynamic import)
}
export interface ComparisonCapability {
  readonly casesFile: string;                          // 'check/compare.ts'
  cases(treeRoot: string, unit: string, seed: number, count: number): Job; // writes [{ name, ids, outcome }] JSON
  bench?(treeRoot: string, unit: string): Job;         // writes [{ name, sizes, cpuUs[] }]
}
export interface Job { command: string; args: string[]; cwd: string; out: string } // run under the supervisor
export type TargetCommand = { usage: string; run(ctx: CommandContext, host: Host): Promise<RunResult> | RunResult };

export interface Host {  // what the core lends a target; no runtime import of the core is needed
  runSupervised: typeof runSupervised; runSupervisedAsync: typeof runSupervisedAsync;
  runSupervisedBatch: typeof runSupervisedBatch; unitFiles(root: string, id: string): Map<string, string>;
  parseIdList(s: string): { ids: string[]; rest: string }; ID_SOURCE: string; sha256(d: string | Buffer): string;
  listFiles(dir: string): string[]; relTo(root: string, abs: string): string; cmp(a: string, b: string): number;
}
// UnitView: { id, root, dir, files, node: NodeView | null, graph: GraphView }
// NodeView: { id, file, requirements, depends, contractText, contractLine, keys: Map<string, unknown>, world }
// GraphView: { node(id), hasRequirement(id), targetOf(id), constraintsInScope(id) }
```

**Implementer-only check.** `findings(units, { implOnly: true })` runs only what needs no
check files (ts: typecheck of the implementation, TS-3, BOUND-1/2, NODEPS-1, DET-n; tla: SANY
on the model, TLA-1/5/6 model rows). The core exposes it as `check <id> --impl-only` (no runs,
TRACE-2/3 only), so the implementer, model-author and selective-code briefs say "run
`check <unit> --impl-only`" instead of `npx tsc --noEmit`.

**Results.** `CheckResult.outcome` carries the four classes the task names: `pass`,
`assertion` (the check reached its verdict and it was false), `errored` (anything else:
helper threw, file did not load, timeout, cancelled), `not-run` (declared — cited in
`analyze` as `check` — but no result came back; the red-first/"test file exits early" fix
lands here: the core compares declared checks with results), plus `skipped`. The core
derives `TestRun` counts, `ok`, red-first's `failing`/`errored`, mutation kills, and
compare B/C findings from these records; no core code reads TAP or TLC output.

### 2.3 Core behaviour per capability

| Capability absent | Core behaviour |
|---|---|
| `contract` | Contract is prose; no names; BOUND-2-like checks are the target's anyway |
| `nodeKeys` | any target-specific key on the node is a graph error ("'diagram' is not a key of target ts") |
| `mayDependOn` | dependency allowed only within the same target (exactly today's ts/tla rule) |
| `tree` | `mutate`, `compare` refuse (exit 2) |
| `mutation` | `mutate` refuses with "`mutate` is not supported by target <name>"; lock forms print no mutation warnings; `lock --selective` prints "this selective lock rests on the red-first evidence and the full check" (today's tla text) |
| `comparison` | `compare` runs B and C if `tree` exists, A and bench "skipped: target <name> has no comparison cases"; without `tree`, refuses. (Today tla refuses all of compare; with no `tree` on tla this stays identical.) |
| `commands` | name not found → "unknown command"; `fetch-tools` with no target offering it → "nothing to fetch" exit 0 |
| `traceFile` | `trace <path>` of a file outside every unit lists nothing |
| `statusNotes`, `loadConfig` | nothing |

Traceability in the core (`checkUnits`): for every in-scope requirement of the
`traceability` constraint's IDs TRACE-1..3 (when that constraint is in scope for the unit):
TRACE-1 every node requirement has a counting `check` citation; TRACE-2 every node
requirement has a counting `impl` or `none` citation; TRACE-3 every cited ID exists.
Messages use `citationForms` so the ts wording stays byte-identical ("no // req: X in
gen/<id>/ (outside check/) and no // req-none: in index.ts"). Placement rules (req-none only
in `index.ts`) are target findings filed under TRACE-2. NQ-1's "a check cites NQ-1" stays in
the TS target to avoid changing which constraint owns it.

### 2.4 Where each existing function lands

Row by row in §1.4. Moved to `targets/ts/`: ~720 lines of `specgraph.ts` (contract parse,
AST analysis, `typecheck`, `runTests`, TAP parsing, `testFilesOf`, `findNodeModules`, the TS
half of `checkTsUnits` and `MECHANISED`), ~340 of `mutate.ts` (operators, `syntaxProblem`,
`loadProblem`), ~190 of `compare.ts` (canonical serialisation, `--runner`). To
`targets/tla/`: `tla.ts` and `spacetime.ts` whole (1,964 lines) minus the assembly loop now
in the core, plus `modelledBy`, `regexGroups`, the `diagram` branch and `fetch-tools`.

## 3. Declaring and loading targets

`spec/config.json` (today: `selective`, `tla`):

```json
{
  "targets": { "ts": "../targets/ts/target.ts", "tla": "../targets/tla/target.ts" },
  "defaultTarget": "ts",
  "tla": { "workers": 1 }
}
```

- **`targets`**: name → module path, resolved against the spec root (`--root`), like
  `tla.jar` today. The key is the name nodes and constraints use. A key that is also a top-level
  config key (`"tla"`) passes that object to the target's `loadConfig` (so today's `tla`
  settings keep working).
- **`defaultTarget`**: the target of a node without `target:` and the `targets:` of a
  constraint without one. Required when any node or constraint omits them. This is what keeps
  `ocapn/` byte-identical: its four TS nodes and six constraint files have no `target(s):`.
- **Loading is synchronous**: `createRequire(import.meta.url)(abs)` (Node's `require` of an
  ES module with type stripping; tried in the scratch directory on Node 22.23.5: loads, no
  warning), so `loadSpec` and `run` stay synchronous and the tests' 412 `run(` and 28
  `loadSpec(` calls are unchanged. Top-level `await` in a target fails
  (`ERR_REQUIRE_ASYNC_MODULE`); the loader says so.
- **`node_modules` refusal**: Node refuses to strip types under `node_modules` (reproduced:
  `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`), so a target is never an npm package. The
  loader rejects a path with a `node_modules` segment before requiring it ("copy the target
  directory into the repository, as for workflow/"); targets ship like the tool, as a
  tarball extracted and committed.
- **Runtime imports**: a target imports nothing of the core at run time; it receives `host`.
  Its type imports (`import type … from '<workflow>/tools/target-api.ts'`) are erased under
  `verbatimModuleSyntax`; the path matters for its typecheck only, and the reference targets
  use `../../workflow/tools/target-api.ts` (the layout this repository and `ADOPTING.md` set
  up). Runtime npm dependencies of a target (ts: `typescript`) resolve from the target's own
  directory upward, so the adopter installs them at the repository root.
- **Errors**: unknown target in a node or constraint → graph error listing the loaded names
  (same message shape as today); a configured module that fails to load → one error naming the
  path and the cause; two targets claiming the same command or evidence directory → error.
- **No config**: when `spec/config.json` has no `targets`, there are no targets; any node is
  then an error "no target named 'ts' is configured (spec/config.json "targets")". (During
  migration a temporary built-in fallback covers this, §6.)

**`ocapn/` migration**: add `ocapn/spec/config.json` with the block above, nothing else.
`spec/config.json` is hashed into no lock; nodes, constraints and `gen/` are untouched, so no
node, contract, constraint or file hash changes; the lock format records no target and is
unchanged. Scripts keep `node ../workflow/tools/specgraph.ts`.

## 4. Document split

### 4.1 Rule for examples

Protocol prose names no language. Examples that need a concrete form (a contract, a citation,
a check name) are written for the **toy text target** where it suffices (citations
`req: ID`, check lines `ID: contains …`) and otherwise as a labelled illustration: a fenced
block whose info string names the target (` ```ts `) preceded by "Illustration (target
`ts`):". The guard test (§5.3) allows target vocabulary only inside such blocks. Behaviour in
examples is stated neutrally: "fails with error `SLUG_LIMIT`", not "throws a `RangeError`".
(Owner question 2.)

### 4.2 Per document

| Document | Stays (P) | Moves to |
|---|---|---|
| README | method, graph, roles (abstract), tiers and gates, A/B/C comparison, mutation evidence/selection/classification, record schemas, closed world, authored nodes, holes, node format (with `target:` and "keys a target defines"), generic layout, traceability principle, core commands, enforced/convention lists | ts: layout rows, `tsconfig`, operators, `compare.ts` contract, canonical serialisation, `AssertionError` definition, NQ/timing lessons, enforced TS checks → `targets/ts/README.md`; tla: "TLA+ models" incl. Diagrams, roles/steps for tla, `fetch-tools`/`diagram` commands, planned model mutation → `targets/tla/README.md`; "Targets" → `WRITING-TARGETS.md` |
| ADOPTING | 1 (neutral), 2 (tool only: Node, git, curl), **new 3 "Choose a target"**, spec setup, first unit, changing, existing project (generic steps), coordinator rules, without subagents, limits (generic), read more | each target's `ADOPTING.md`: its setup (ts: `npm install typescript @types/node`, strict `tsconfig.json`, `type: module`, constraints to copy; tla: Java, `fetch-tools`), its step-2/3 briefs, its existing-project specifics (ts 6.1, 6.6), its limits |
| WRITING-SPECS | all sections | nothing; examples re-labelled/neutralised (§4.1); "Links to code" says "the citation forms of the unit's target" |
| WRITING-TARGETS (new) | the interface (§2), capability table (§2.3), the text target walk-through, how to write brief addenda and a constraint library | — |
| briefs | 11 general briefs, each with a `<target-addendum>` placeholder the coordinator fills | `targets/ts/briefs/<role>.md` addenda; `targets/tla/briefs/` holds three **replacing** briefs |

**Briefs: general brief + target addendum, with replacement allowed.** The general brief
states the role's inputs, blindness, outputs and report; the addendum states file layout,
citation syntax, how to run and typecheck, check-library conventions. `briefs/README.md`
defines the abstract roles (implementer, check writer, code adversary, check adversary) and
their blindness; a target may replace a role brief when the role is shaped differently (tla:
model author for implementer, property writer for check writer, model adversary for both
adversaries) and must then restate the same blindness. Each target's README lists, per
abstract role, "addendum" or "replaced by". Example: `implementer.md` keeps "write only the
implementation files, never read `check/`, cite each requirement in the target's
implementation citation form, run `check <unit> --impl-only` then `check <unit>
--allow-unlocked-changes`"; `targets/ts/briefs/implementer.md` keeps `index.ts` exports
exactly the contract names, `// req:`/`// req-none:`, TS-3 casts, `tsconfig.json`.

**Constraints.** Protocol: `traceability` only, reworded ("every requirement is cited by at
least one check, and by the implementation or a none-citation, in the forms the unit's target
defines; no citation names an ID that does not exist"), `targets:` omitted (applies to the
default target, or listed by the project). TS library: `typescript`, `boundaries`, `no-deps`,
`deterministic`, `non-quadratic`, each gaining `targets: [ts]`. TLA library: `tla`. The
*principle* of boundaries (a unit uses only its dependencies' contracts; checks use the unit
only through its contract) is stated in README "Generated unit layout" as protocol.

### 4.3 ADOPTING routing (one document still suffices)

The agent reads `ADOPTING.md` top to bottom. New section 3, "Choose a target": "Every unit
is built for a target: the form its implementation takes and how its checks run. The
reference targets published with this version: {{TARGETS}}. **Ask the owner** which. For
anything else, write a target (`{{SITE_URL}}workflow/WRITING-TARGETS.md`, starting from
`workflow/examples/text-target/`)." `{{TARGETS}}` is a new site placeholder that `site.ts`
fills from each published target's README title and ADOPTING URL, so the protocol source
names no target and the guard holds. The section gives the verify-and-extract commands for a
target bundle (as for the tool), the `spec/config.json` block, and "do the target's
ADOPTING.md, then return here at section 4"; each target ADOPTING ends with that return and
a "Done when `status` lists the target" line.

### 4.4 Published site

Unchanged URLs: `/ADOPTING.md`, `/index.html`, `/llms.txt`, `/llms-full.txt`,
`/workflow/<path>`, `/specgraph-workflow.tgz` (+ `.sha256`). New: `/targets/<name>/<path>`,
`/specgraph-target-<name>.tgz` (+ `.sha256`, top-level dir `targets/<name>/`, with VERSION),
`/targets/<name>/llms-full.txt`. `llms.txt`: Start here; Method; Briefs; Constraints
(traceability); Tool; **Reference targets** (per target: README, ADOPTING, tarball, its
llms-full); Optional. `llms-full.txt` holds the protocol only plus the list of target
bundles. `site.ts` gains `--targets <dir>` (default `../targets`), publishing each
subdirectory with a `target.ts`, with the same `git ls-files` rule and placeholder check.
`pages.yml`: `sparse-checkout: workflow targets`, path filter adds `targets/**`. Moved URLs
(`workflow/briefs/model-author.md`, `property-writer.md`, `adversary-model.md`,
`workflow/constraints/{typescript,boundaries,no-deps,deterministic,non-quadratic,tla}.md`)
would 404; each target carries `moved.json` (old path → new path) and `site.ts` writes a
one-line markdown stub at each old path ("Moved to …") so the core names no target.

## 5. Guard tests

1. **Core names and imports no target** (`tools/check/separation.test.ts`): parse every
   `workflow/tools/*.ts` (not `check/`, not `examples/`) with a regex import scan: every
   import is `node:*` or `./*.ts` inside `workflow/tools`; no `typescript` import (the core
   then runs without the package); no string literal or identifier from a list
   (`'ts'`, `'tla'`, `tla`, `TLC`, `SANY`, `tsc`, `tsconfig`, `.test.ts`, `index.ts`,
   `--test`, `AssertionError`, `ERR_ASSERTION`, `java`; `node_modules` only where the core
   refuses or skips it: loader, site walk). Plus: each `targets/*/**.ts` imports the core only as `import type`
   (so the run-time dependency points one way).
2. **Core runs without the TypeScript package**: spawn `specgraph.ts status` on a text-target
   fixture with `--import` of a tiny resolve hook that throws on `typescript`; expect exit 0.
3. **Protocol documents name no target** (extends `agnostic.test.ts`): in `workflow/*.md`,
   `briefs/`, `constraints/`, outside fenced blocks labelled with a target and outside
   "Illustration (target …)" paragraphs: no `TypeScript`, `TLA+`, `TLC`, `node --test`,
   `tsconfig`, `index.ts`, `.test.ts`, `// req:`, `\* req:`, `npm install`, `Java`.
   `PROJECT_TERMS`/sibling-identifier scans also run over `targets/`.
4. **End to end on a non-TS, non-TLA target** (`tools/check/text-target.test.ts`, the worked
   example of WRITING-TARGETS). Text target: implementation `*.txt` outside `check/`;
   citations `req: ID, ID` and `req-none: ID — why` (only in `main.txt`); checks
   `check/*.checks`, one per line `ID[, ID]: contains <text>` | `lacks <text>`; a malformed line
   or unknown verb is `errored`; a `stop` line makes the rest `not-run`; `skip ID: …` is
   `skipped`. `runChecks` runs `examples/text-target/run.ts` under `host.runSupervised`
   (exercises the supervisor). Constraint library `text.md` with `TXT-1` (lines ≤ 80
   characters), mechanised. Capabilities: `tree` (copy only), `mutation` (operator `drop`:
   delete one implementation line; `problem` always ''), no `comparison`. The test, on a
   two-unit graph (`b` depends on `a`) with `"defaultTarget": "text"`:
   `status` → both `missing`; write units → `check` passes (TRACE-1..3, TXT-1 rows);
   `lock a`, `lock b` → `fresh`; append to `a/main.txt` → `check` fails HAND-EDIT; revert;
   edit an `a` requirement → `stale-body` with the changed ID, `plan a` → "selective path
   available" listing the `.checks` line and the `req:` line; rewrite the check → `redfirst a`
   → `captured`; patch code → `mutate a --changed` → `lock --selective a` → `fresh`, "1
   selective patch"; edit `a`'s `## Contract` prose → `b` `stale-dep`, `plan a` full; lock
   `a` → `recheck b` → `fresh`; `compare a` → refused (no comparison) exit 2; a `stop` line →
   `check` fails with a `not-run` check; `trace REQ` lists both directions; a second instance
   of the same module under the name `text-b` with no `mayDependOn` → dependency across
   targets is a graph error (replaces the ts/tla cases of tla-graph).

## 6. Migration plan

Each step ends with: `npm test` in `workflow/` (and `targets/*` once they exist) green;
`npm run spec:status --json` in `ocapn/` equal to the baseline (crypto, locators, messages,
syrup `fresh`; ordering `stale-body` with the same changed IDs, 1 selective patch); at the
marked steps the full checks (★ below).

| # | Step | Verify | Size |
|---|---|---|---|
| 0 | Baseline: save `status --json`, `check --json` of `ocapn/`, per-file test counts | — | 0 |
| 1 | Add `target-api.ts`; reshape `targets.ts` to the new `Target` (name: string) with the two built-ins still registered in code; `TargetName` → `string`, `inScope`/`unitTarget` take strings | tests | 3 files, ~250 changed |
| 2 | Core result assembly: move the per-constraint loop, HAND-EDIT, LAYOUT and TRACE-1..3 into `checkUnits`; targets return `TargetFindings`; `citationForms` keeps messages byte-identical | tests; ocapn check ★ | 3 files, ~250 moved |
| 3 | Node hooks: `nodeKeys`, `validateNode`, `contract`, `mayDependOn`, `statusNotes`; move `randomness`, `models`, `checked-only`, `diagram`, the ts contract parse, the dependency rule out of `loadSpec` | tests (graph errors same text) | 3 files, ~220 |
| 4 | Results as `CheckResult[]`: TAP parsing becomes TS-internal, TLC results map to records; core derives `TestRun`, red-first lists, `not-run` | tests; ocapn check ★ | 4 files, ~200 |
| 5 | Capabilities and in-tree extraction: split `mutate.ts`, `compare.ts` into core orchestration + `tools/ts/{mutants,compare-runner}.ts`; move the TS half of `specgraph.ts` to `tools/ts/{target,analyze,typecheck,tap}.ts` and `tla.ts`, `spacetime.ts` to `tools/tla/`; the built-ins register from there; `copyUnitTree` calls `tree.prepare`; `fetch-tools`, `diagram` become tla `commands`; `unsupported()` removed | tests (mutate, changed, compare, tla-*); ocapn check ★ | ~10 files, ~1,300 moved |
| 6 | Config loader: `targets`, `defaultTarget`, `createRequire` loading, `node_modules` refusal; keep built-ins as fallback when `targets` is absent; add `ocapn/spec/config.json` pointing at `../workflow/tools/ts/target.ts`, `../workflow/tools/tla/target.ts` | tests; ocapn status + check ★ | 3 files, ~200 new |
| 7 | Text target + `text-target.test.ts` + `separation.test.ts` (with the built-ins' directories `tools/ts`, `tools/tla` temporarily excluded) | new tests | 6 new files, ~600 |
| 8 | Move out of `workflow/`: `git mv` `tools/ts/*`, `tools/tla/*` (with `tla.ts`, `spacetime.ts`) to `targets/ts/`, `targets/tla/`; their tests and `tla-fixture.ts` too (importing `workflow/tools/check/fixture.ts` helpers; tla tests load the ts target as well, for mixed graphs); type-import paths become `../../workflow/tools/target-api.ts`; `makeFixture({ targets })` writes `spec/config.json` and copies the targets' constraint libraries; remove the built-in fallback and the exclusion in `separation.test.ts`; update `ocapn/spec/config.json` to `../targets/...`; root `package.json` workspaces + `targets/*/package.json` (`test`, `typecheck`) | all tests; ocapn status + check ★ | ~45 files, ~4,000 lines moved (pure renames), ~150 changed |
| 9 | Port core-logic tests from TS units to the text target, one file per commit (authored, holes, sources, requirements, lock, status, depnode, recheck, redfirst, selective, trace, the core parts of check/changed/mutate/compare); keep a TS copy only where it asserts TS behaviour | per file: same test names pass | ~15 files, ~1,500 changed |
| 10 | Constraint libraries: neutral `workflow/constraints/traceability.md`; others `git mv` to `targets/*/constraints/` with `targets:`; `ocapn/spec/constraints/` untouched | tests; ocapn status | 7 files |
| 11 | Documents (§4): README, ADOPTING, WRITING-SPECS, briefs, new WRITING-TARGETS, target READMEs/ADOPTINGs/addenda; enable the documents guard | guard tests | ~30 files, ~1,200 lines moved, ~600 written |
| 12 | Site: `--targets`, bundles, `llms.txt` section, moved stubs, `pages.yml`; extend `site.test.ts` | site tests; local build diff of URLs | 3 files, ~200 |

★ full ocapn verification: `npm run check` in `ocapn/` with crypto 568, locators 275,
messages 977, syrup 462 checks passing (counts from the task; to be re-read at step 0) and
the ordering unit's 196 TLC checks passing (`check ordering --allow-unlocked-changes`, since
ordering is `stale-body`). The four TS units' `lock.json` stay byte-identical (no `lock`
is run during the migration).

### 6.1 Order and effect on `ocapn/`

Refactors inside one directory first (1–5), each diffable against an unchanged suite; the
loader (6) so `ocapn/` loads targets from config before anything moves; guard and example (7)
before the move so they check it; the move (8) as one mechanical commit; test porting (9);
documents last (10–12) so they describe what ships. `ocapn/` gains one file
(`spec/config.json`); unit states, locks, check counts, `tsconfig.json`, scripts and `gen/`
are unchanged.

### 6.2 Tool tests: core vs target

The 293 tests (24 files, all passing at 2ff1075; per-file counts in §1.5) split by what they
assert. **Core, 177**: agnostic 2, authored 36, holes 15, sources 15, requirements 17, lock 4,
status 13, depnode 10, recheck 12, redfirst 11, selective 18, trace 3, processes 4, site 7;
they assert core logic through TS fixture units and are ported to the text target in step 9.
**TS target, 78**: check 26, errored 6, mutate 25, changed 10, compare 11; of these about 30
(HAND-EDIT and TRACE rows of check; the record, sampling, extras and classification tests of
mutate; the selective gate of changed; B/C and verdict of compare) assert core behaviour and
gain a text-target twin in the core, the TS copy kept. **TLA target, 48**: tla-check 6,
tla-diagram 12, tla-graph 17, tla-lifecycle 2, tla-values 11; tla-graph's cross-target
dependency cases gain a core twin with two text-target instances. New: separation and
text-target tests in the core.

## 7. Owner questions (recommended answers)

1. Where do the reference targets live: `targets/ts`, `targets/tla` at the repository top
   (recommended, §0), or `ocapn/targets/` as first proposed?
2. May protocol documents show a labelled illustration in one target's notation (recommended:
   yes, only in blocks labelled "Illustration (target ts)", with the toy text target
   wherever it suffices), or must they be entirely notation-free?
3. Are the five library constraints besides traceability target-owned (recommended: yes;
   `non-quadratic` stays with ts because its check recipe is TS), or should `non-quadratic`
   be a protocol constraint that each target mechanises?
4. Should `checked-only` become a protocol node key honoured by core TRACE-2 (recommended:
   not now; keep it a tla key, revisit when a second target needs it)?
5. Should the core keep accepting a project without `targets` by falling back to built-in
   targets (recommended: no; the fallback exists only between steps 6 and 8)?
6. Old published URLs of moved briefs and constraints: stubs for one release (recommended),
   or accept 404s?

## 8. Risks and size

| Risk | Where | Mitigation |
|---|---|---|
| A constraint result silently changes from `pass/fail` to `manual` (or disappears) because a mechanised ID moved tables or `inScope` defaults changed | steps 2, 6 | diff `check --json` of ocapn per unit and per row before/after; `defaultTarget` must equal today's `DEFAULT_TARGET` |
| Lock hashes change: evidence dir set, `isUnitRecord`, `unitFiles` or constraint `targets:` default | steps 1, 6, 10 | `status --json` equality on ocapn; a test that `filesHash` of every ocapn unit equals its lock's |
| Red-first/errored classification differs when TAP parsing becomes `CheckResult[]` (ordering of failures, subtest ID pooling, "file does not load" detection) | step 4 | keep `classifiedFailures` intact inside TS and map its output; errored.test and redfirst.test unchanged |
| Synchronous `require` of ESM targets: breaks on top-level await, or on a Node version without unflagged require(esm) (engines ≥ 22.18 is enough; confirm on 22.18 exactly) | step 6 | loader error naming the cause; CI on 22.18 |
| The gate fixes in flight touch `checkTsUnits`, `runTests`, `classifiedFailures`, `lock`, `recheck` | steps 2, 4 | start only after they merge; their new tests become fixtures for step 4's `not-run` outcome |
| The TLA unit's 196 checks depend on `.tools/` path and `spec/config.json "tla"` semantics | steps 5, 8 | `loadConfig` keeps `jar` resolution against the root; run TLC before/after |
| Mutation behaviour drifts (mutant ids derive from file, position, operator; confirmation pass uses constraint IDs of failing tests) | step 5 | id function stays in core over target-supplied edits; mutate.test unchanged in step 5 |
| Fixture-wide change (`makeFixture` writing config) masks a loader bug in all tests at once | step 8 | land loader tests (step 6) and text-target e2e (step 7) first |
| Documents drift from code during the long step 11 | step 11 | the docs guard test and `site.test.ts` link checks |

Riskiest steps: **2** (result assembly: every check row passes through it), **4** (failure
classification feeds red-first, the selective gate and mutation kills) and **8** (one large
move; mechanical, but it rewires fixtures and the workspace). Size overall: ~4,000 lines of
TypeScript moved, ~1,000 changed or new in the core and example, ~1,800 lines of documents
moved or rewritten; about 12 commits, the largest (step 8) a pure move.
