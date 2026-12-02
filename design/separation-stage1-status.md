# Separation, stage 1: final status

Stage 1 (design/separation-design.md section 6, steps 0–6) is complete on branch
`worktree-agent-a7a06d565f1874257`. It started from `claude/tender-noether-okosm9` at 27ade4b and
merged that branch again at 16e1544 (the document split) in 38cec99.

## Steps

| Step | Commit | Verification run |
|---|---|---|
| 0 baseline | (scratch; numbers below) | status/check output, lock and file hashes, per-file test counts |
| 1 target-api.ts; names as strings | 0876da9 | suite 306/306; ocapn identical; real checks |
| 2 core assembles results | 8a6fd73 | suite 306/306; ocapn identical; real checks |
| 3 node hooks | e1ba180 | suite 306/306; ocapn identical; real checks |
| 4 CheckResult[] runs | 2fffa96 | suite 306/306; ocapn identical; real checks |
| 5 split and move to tools/ts, tools/tla | be97232 (WIP), 83db89c (verified, after the merge) | suite 331/331; ocapn identical; real checks |
| 6 config loader | b5b1a3b | suite 336/336 (5 new); ocapn identical; real checks |

Every row: `npx tsc --noEmit -p .` clean. "ocapn identical" means `--json status` and `--json`
plus text `check <unit>` of all five units matched the step-0 baseline, with only timings
normalised (TAP `duration_ms`, TLC "N s" and `ms`). "Real checks" means crypto 275, locators
977, messages 462, syrup 568 tests passing, and ordering 196/196 TLC with the same TLA-7 rows
failing. In every row, no lock file and no recorded file hash changed.

## Baseline (step 0, from 27ade4b)

- `status --json`: exit 0. crypto, locators, messages, syrup `fresh` (syrup: 1 selective
  patch); ordering `stale-body` (18 changed, 20 added requirements; sections contract,
  vectors, other; 1 selective patch; note "target tla").
- `check <unit>`: crypto 275/275, locators 977/977, messages 462/462, syrup 568/568 passed, exit
  0. ordering: exit 1, FAILED on TLA-7 only (6 "no \* req: … in the model" rows: ORD-REF-6,
  ORD-FL-1..5; 14 "checked-only, and no check cites it" rows: ORD-FLG-1..3, ORD-HIST-2,
  ORD-SCN-22..31); `tlc 196/196 checks passed, 0 failed; TLC 2.19`.
- Lock files (sha256 prefixes): crypto 4c84f77a, locators f9a6a6c1, messages 23065463,
  ordering 2912a523, syrup 9a48431f. filesHash impl/check: crypto 7e687345/ece24b18, locators
  26508b78/9b63d511, messages 35142cac/522d72a8, syrup 9103786a/9cb251a4, ordering
  de009ea9/da1330b4.
- Suite before the document split: 306 tests, all pass. After the split it was 331; it is 336
  with step 6's targets-config.test.ts.

## Layout after stage 1

- Core: `workflow/tools/specgraph.ts`, `mutate.ts` and `compare.ts` (the protocol halves),
  `targets.ts` (the loader, plus the built-in fallback), and `target-api.ts` (types only, apart
  from `TARGET_API`).
- ts target, `workflow/tools/ts/`:
  - `target.ts`: the factory, with the tree, mutation and comparison capabilities and
    `constraintLibrary` `../../../targets/ts/constraints`.
  - `analyze.ts`: contract, citations, per-file scans.
  - `typecheck.ts`: the typecheck and the findings.
  - `tap.ts`: node --test runs and the TAP parsing.
  - `mutants.ts`: the operators.
  - `compare-runner.ts`: canonical serialisation, run as `--runner`.
- tla target, `workflow/tools/tla/`:
  - `target.ts`: the factory, with commands fetch-tools and diagram, `loadConfig`, and
    `constraintLibrary` `../../../targets/tla/constraints`.
  - `tla.ts` and `spacetime.ts`: moved with history.
- `ocapn/spec/config.json`: `{ "targets": { "ts": "../workflow/tools/ts/target.ts", "tla":
  "../workflow/tools/tla/target.ts" }, "defaultTarget": "ts" }`.

## spec/config.json after step 6

- Accepted keys:
  - With `targets` present: `selective`, `targets`, `defaultTarget`, and the name of each
    configured target that has `loadConfig` (today `tla`).
  - Without `targets`: `selective`, `defaultTarget`, `tla`.
  - Any other key: `unknown key '<k>' (expected <list>)`. Without `targets` the list is still
    "selective, tla".
- `targets` is an object mapping a name to a module path.
  - Names are `^[a-z][a-z0-9-]*$`.
  - Paths are resolved against the spec root (the `--root` directory, the one holding `spec/`).
  - Loading is synchronous (`createRequire`). The module's default export is a
    `TargetFactory` (host, name).
  - Errors are graph errors of `spec/config.json`, each `target '<name>': …`:
    - the name is not well-formed;
    - the path is not a non-empty string;
    - `<path> does not exist`;
    - `<path> is under node_modules, where Node does not run TypeScript: copy the target
      directory into the repository, as for workflow/`;
    - `<path> uses top-level await, so it cannot be loaded synchronously`;
    - `<path> failed to load: <first line>`;
    - `<path> has no default export that makes the target (a TargetFactory of
      tools/target-api.ts)`;
    - `implements target API <n>, not 1`;
    - `calls itself '<x>', not the name the config gives it`;
    - errors the factory returns.
  - Across targets: `targets 'a' and 'b' both claim the command|evidence directory '<x>'`.
  - A non-object `targets` gives `'targets' must be an object: …`.
- `defaultTarget` is a string: the target of a node without `target:` and of a constraint
  without `targets:`.
  - Not a string: `'defaultTarget' must be a target name (got …)`.
  - Not configured: `'defaultTarget' names '<x>', which is not a configured target (<names>)`.
    Without `targets` it is checked against the built-ins.
  - With `targets` and no `defaultTarget`, each node and constraint lacking one gets `no
    'target', and spec/config.json names no "defaultTarget"` (or `no 'targets', …`).
- Node `target:` and constraint `targets:` are checked against the configured names, with the
  same messages as before.
- A target's settings sit under its own name (`"tla": { … }`), validated by its `loadConfig`
  as before.
- Without `targets`: the built-in ts and tla targets, with default ts. TEMPORARY: this is
  `builtinTargets()` in `workflow/tools/targets.ts`, which statically imports the two
  factories.

## Deviations from the design

- Interface (target-api.ts):
  - The factory is `(host, name)`; settings come through `loadConfig`.
  - Added `readNodeKeys`.
  - `dependencyError` returns the message instead of a `mayDepend…` boolean, to keep the tla
    wording. No identifier with that guarded name exists.
  - `statusNotes` returns `{ target?, notes }`; `traceFile` takes `inCheck`.
  - `UnitView` carries the `Spec` (target-internal functions that tests call take a Spec), plus
    `analyses` lent by the core.
  - `runnerInRecords` keeps check --json byte-identical.
  - `ChecksRun` adds `stopped`, `files`, `counts`, `output` and `failed`.
  - `TreeCapability` adds `checks`, `run` and `runHint`; `TreeRun.suspect` replaces the core's
    "a .ts file failed as a whole" test.
  - `Job` is node arguments only; `bench` takes seed and count; `MutationCapability.sources`.
- Citation kinds keep their names (req, req-none, test, skipped-test, suite). `counts: false`
  marks a ts req-none outside index.ts.
- TRACE-1..3 are computed by the core only for targets that list them in `mechanised`; tla
  keeps them `manual`, as before.
- Counts (tests, pass, fail) are the runner's own: node counts subtests.
- `--no-tests` keeps its meaning (all constraint checks, nothing run); `implOnly` is never true.
- Step 3: an invalid `randomness:` is now reported after the node's world/target errors.
  `randomness` is refused on no node; `validateNode` is asked for every node.
- Step 5: the mutant id function moved, unchanged, with the operators. Refusals for a missing
  capability keep "<cmd> is not yet supported for target <name>".
- Step 6: the CLI starts via `setImmediate`, so a required target can import specgraph.ts.
  `evidenceDirs()` (records never hashed) is the union of the built-in targets' directories,
  not of the configured ones, because `unitFiles` has no spec.

## Tests edited

All edits are import paths only, made in step 5:
- changed, compare, errored, gates, mutate, processes: ts symbols moved to `../ts/mutants.ts`,
  `../ts/compare-runner.ts` and `../ts/tap.ts`.
- tla-check, tla-graph, tla-values, tla-fixture: `../tla.ts` → `../tla/tla.ts`.
- tla-diagram: `../spacetime.ts` → `../tla/spacetime.ts`.

New in step 6: `targets-config.test.ts`.

## Gate fixes (212779c) carried

- unreportedTests results become `not-run` results; the string form is kept.
- `check --no-tests` is kept.
- recheck.json failing tests come from the results.
- The SYMLINK row is in core `checkUnits`.
- Dependant checks still go through `checkUnits`.

## For stage 2

- **Fallback:** `builtinTargets()` and `DEFAULT_TARGET` in `workflow/tools/targets.ts`, with
  static imports of `./ts/target.ts` and `./tla/target.ts`. To remove them:
  - make `makeFixture` write `spec/config.json`;
  - repoint `ocapn/spec/config.json` to `../targets/...`;
  - delete the static imports;
  - make `evidenceDirs()`, `usage()` and the `--help` command list come from the loaded
    targets.
- **Runtime imports across the line (to become `host` or type-only):**
  - Everything in `tools/ts/*` and `tools/tla/tla.ts` imports helpers from `../specgraph.ts`:
    unitFiles, relTo, cmp, isInside, firstLine, plural, listFiles, unitDirOf, splitLines,
    parseIdList, runSupervised, runSupervisedAsync, runSupervisedBatch, sha256, isImplFile,
    TEST_TIMEOUT_MS, isPlainObject, parseFlowMapping.
  - `tools/ts/analyze.ts` keeps its own copy of ID_SRC because of evaluation order.
  - `compare-runner.ts` imports `cmp`.
- **Core code that still names a target:**
  - `BehaviourNode` compat fields randomness, models, checkedOnly and diagram, filled by
    `compatKeys`.
  - `Spec.tla`, with `import type { TlaConfig } from './tla/tla.ts'`.
  - Status --json `models`, `modelledBy` and `checkedOnly`, and core `modelledBy()`.
  - trace's "checked-only: …" line.
  - `checkFilesSince`'s `adv-*.test.ts` rule and its refusal text.
  - `resolveExtra`'s "not an implementation .ts file".
  - `DEFAULT_TARGET = 'ts'`.
  - Comments in USAGE, the `TestRun.runner` doc and `target-api.ts` examples.
  - `specgraph-svg.ts` counts `*.ts` lines.
- **Tests:** the tla tests still read node.models, node.diagram and spec.tla. Port them to
  `keys` and `targetConfig` when they move, then drop the compat fields.
- **separation.test.ts:** the guard should exclude `tools/ts` and `tools/tla` until the move
  (step 8).
