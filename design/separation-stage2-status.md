# Separation, stage 2: status

Stage 2 (design/separation-design.md section 6, steps 7–10 and the code side of 12) on the
worktree branch `worktree-agent-a99eb27054408c0f8`, started from `claude/tender-noether-okosm9`
at a709a2c. This file is written as the work goes; the last step commits its final form.

## Baseline (from a709a2c)

- `status --json` (ocapn/): exit 0. crypto, locators, messages, syrup `fresh` (syrup: 1
  selective patch); ordering `stale-body` (18 changed, 20 added requirements; sections
  contract, vectors, other; 1 selective patch; note "target tla").
- `check <unit>` (text and `--json`): crypto 275/275, locators 977/977, messages 462/462, syrup
  568/568 passed, exit 0. ordering: exit 1, FAILED on TLA-7 only: 6 "no \* req: … in the model"
  rows (ORD-REF-6, ORD-FL-1..5) and 14 "checked-only, and no check cites it" rows (ORD-FLG-1..3,
  ORD-HIST-2, ORD-SCN-22..31); `tlc 196/196 checks passed, 0 failed; TLC 2.19`.
- Lock files (sha256): crypto 4c84f77a…, locators f9a6a6c1…, messages 23065463…, ordering
  2912a523…, syrup 9a48431f….
- Suite (`workflow/`, each file run on its own): 336 tests, all pass. Per file: agnostic 2,
  authored 36, changed 12, check 26, compare 11, depnode 10, errored 6, gates 8, holes 15, lock 4,
  mutate 25, processes 4, protocol-neutral 19, recheck 13, redfirst 13, requirements 17,
  selective 18, site 13, sources 15, status 13, targets-config 5, tla-check 6, tla-diagram 12,
  tla-graph 17, tla-lifecycle 2, tla-values 11, trace 3.

"ocapn identical" below means: `--json status`, text `status`, and `--json` plus text `check
<unit>` of all five units equal the baseline with only timings normalised (TAP `duration_ms`,
TLC "N s", `"ms"`), the same exit codes, and the same lock file hashes. The `output` field of a
ts unit's `check --json` (the raw TAP of node --test, whose files run in parallel) is compared as
a sorted list of lines: two runs of the same code already differ in its line order.

## Steps

| Step | Commit | Verification |
|---|---|---|
| 7 text target, guard tests | 074f237 | suite 353 (352 pass, 1 todo); typecheck clean; ocapn identical |
| 8 targets moved out, fallback removed | 08650b9 | workflow 213 + targets/ts 92 + targets/tla 48 = 353, all pass; typecheck clean (root `npm run typecheck`: workflow, ocapn, targets/ts, targets/tla); ocapn identical; real checks: crypto 275, locators 977, messages 462, syrup 568 passing; ordering 196/196 TLC, the same 20 TLA-7 rows failing |
| 9 core tests on the text target | fcbdc32 | workflow 226 + targets/ts 95 + targets/tla 48 = 369, all pass; `workflow/` alone (a copy with no `targets/` beside it) 226 tests, 225 pass, 1 skipped (agnostic's sibling-project scan, which needs `ocapn/` beside it, as before); typecheck clean; ocapn identical |
| 10 constraint libraries, site (code side of 12) | (this commit) | workflow 226 + targets/ts 95 + targets/tla 48 = 369, all pass, also through root `npm test` (which runs ocapn's 2282 generated checks too); typecheck clean; ocapn identical; real checks as in step 8; site built: target tarballs carry the target code, the workflow tarball none |

## Step 8: what moved and what changed

- `git mv workflow/tools/ts/* targets/ts/`, `git mv workflow/tools/tla/* targets/tla/`; the target
  tests too: check, errored, mutate, changed, compare, gates, processes → `targets/ts/check/`;
  tla-check, tla-diagram, tla-graph, tla-lifecycle, tla-values and tla-fixture.ts →
  `targets/tla/check/`.
- Each target has `host.ts`: the host its factory receives (`setHost`; the tla one also keeps the
  name the config gives it), the host's services as functions (runSupervised*, unitFiles,
  parseIdList), and small copies of pure helpers (cmp, relTo, isInside, splitLines, listFiles,
  firstLine, plural, sha256, unitDirOf, isImplFile, isPlainObject, TEST_TIMEOUT_MS,
  parseFlowMapping). Target modules import the core only with `import type` from
  `../../workflow/tools/target-api.ts` (which now re-exports the core types they need), and
  write `api: 1` instead of importing TARGET_API.
- Each target has `package.json` (`test`, `typecheck`; ts: `typescript` as a dependency) and
  `tsconfig.json`; ts has `tsconfig.template.json` (the project tsconfig its fixtures copy). The
  root workspaces add `targets/ts` and `targets/tla`, so root `npm test` / `npm run typecheck`
  cover them.
- `constraintLibrary` is `constraints` in both targets (their own `constraints/`); the fixture
  copies the protocol's library and each target's.
- Core: `builtinTargets()`, `DEFAULT_TARGET` and the static imports of the targets are gone.
  `evidenceDirsOf(root)` (cached by root and config text) replaces `evidenceDirs()`;
  `isUnitRecord(root, rel)` takes the root. Usage and `--help` list the commands of the loaded
  targets (of the project at `--root`); the compare line names the loaded targets' cases files.
  The compat node fields (randomness, models, checkedOnly, diagram), `Spec.tla`, `modelledBy`,
  `parseFlowMapping` and `compatKeys` are gone from the core; the tla target reads `node.keys`
  and `spec.targetConfig.get(<its name>)`.
- New target hooks (target-api.ts): `statusFields` (status --json fields after `target`; tla adds
  models, modelledBy, checkedOnly, as before, so the JSON is byte-identical), `traceNotes` (the
  tla "checked-only: …" line of trace), `addedChecks` (ts: `adv-*.test.ts` files may be added
  after a red-first run; the messages keep their wording), `MutationCapability.sourceFile`
  (ts: 'an implementation .ts file', in resolveExtra's refusal).
- A project whose config has no `targets`: every node is a graph error `no target named '<x>' is
  configured (spec/config.json "targets")` (x = its `target:` or the defaultTarget) or `no target
  is configured (spec/config.json "targets")`; check, lock, plan, redfirst, recheck, trace,
  impact, mutate and compare refuse (exit 1) with the graph errors and `<cmd>: no target is
  configured: spec/config.json names none in "targets" (each a name and the path of its module,
  relative to the spec root)`; status, holes, upstream-hash, fetch-upstream still run.
- specgraph-svg.ts counts the lines of every unit file (records and evidence excluded) inside or
  outside check/, not of `*.ts` files only.

## Step 9: the core's tests on the text target

- `workflow/tools/check/fixture.ts` keeps what every target's tests share (process and git
  helpers, records, the nodes ALPHA_MD, BETA_MD, ALPHA5_MD, `emptyProject`, `handle`); the TS
  units, `makeFixture`, `projectConfig` and the constraint-library list moved to
  `targets/ts/check/fixture.ts` (which re-exports the core helpers; the tla tests import it).
- `text-fixture.ts`: `makeTextFixture`, `textConfig`, and the same graph's units as text
  (TEXT_GOOD_FILES, TEXT_ALPHA5_FILES: same node files, same requirement IDs, the same number of
  files and checks per unit), plus the end-to-end test's prose graph (TEXT_E2E_FILES).
- The text target gained what the ported tests need: its checks read the unit's implementation
  and that of the units it depends on (transitively; in a tree, the other units copied), and two
  verbs, `has <text>` (a line equal to it) and `agrees <text>` (at least two lines start with it,
  all the same: a unit restating what it uses of a dependency agrees with it), so a dependency's
  change behind its contract can fail a dependant's check, as code calling code does.
- Ported to the text target (same test names, same count; TS file names, citations and checks
  replaced by their text forms; constraint `typescript`/`no-deps` → `text`, NQ-1 → TXT-1, TS-3 →
  TXT-1): authored 36, holes 15, sources 15, requirements 17, lock 4, status 13, depnode 10,
  recheck 13 (with a manual constraint `notes` to remove), redfirst 13 (the subtest case without
  subtests; the evidence-bound case shows the text target's "no check file may be added"),
  selective 18, trace 3, targets-config 5 (+1 new: a project with no targets).
- New core twins of tests that stay in the ts target: gates.test.ts 6 (drift ×2, symlinks,
  --no-tests, dependants ×2), processes.test.ts 1 (the supervised batch), mutate.test.ts 5
  (extras, sampling, diffs and changed lines, a run with its record and classification and the
  lock warnings, errored checks in red-first and --accept-errored).
- Kept as the ts target's (they assert ts behaviour), copies of the core-behaviour parts
  included: targets/ts/check: check 26, errored 6, mutate 25, changed 12, compare 11, gates 8,
  processes 4, and redfirst 3 (new file: the three red-first cases that rest on node --test
  subtests, `adv-*.test.ts` killing tests, and the number mutants of an unused file, copied from
  the core file before it was ported).
- Core tests that still need a reference target: none. Core behaviour exercised only through the
  ts target's tests: mutate's confirmation pass, timeouts, --jobs refusal, --materialize, extras
  in a run and the copies' contents (mutate.test.ts); the selective gate's refusals for a missing,
  stale or wrong-ref changed set and its invalid-mutant refusal (changed.test.ts; the text target
  covers its success path in redfirst/depnode/selective and text-target); compare's explained and
  unexplained differences, bench notes, timeouts and the full-lock compare warning
  (compare.test.ts; the text target covers B and C without A).

## Step 10 and the code side of step 12

- Each reference target's `constraintLibrary` is `constraints` (its own directory); the text
  target's too. The fixtures copy the protocol's library and each target's, found through the
  target's own `constraintLibrary` (`constraintLibraryOf` in workflow/tools/check/fixture.ts,
  which makes the target under the name the project gives it). The core names none of the six
  target constraints (typescript, boundaries, no-deps, deterministic, non-quadratic, tla) nor
  their requirement IDs; the MECHANISED rows live in targets/ts/target.ts and targets/tla/tla.ts.
  `workflow/constraints/traceability.md` stays the core's. Not done: adding `targets: [ts]` to
  the ts library's five files (the design's step 10 says so; they are library documents, left
  for the documents stage; with `defaultTarget: ts` nothing changes).
- Site: `node workflow/tools/site.ts --out <dir> --base-url <url/>` publishes
  specgraph-workflow.tgz (workflow/: the core, examples/text-target/, the core tests; no target
  code) and specgraph-target-ts.tgz / specgraph-target-tla.tgz (each target's code, tests,
  package.json, tsconfig.json, documents). site.test.ts needed no change.

## Final layout

```
workflow/tools/        specgraph.ts compare.ts mutate.ts site.ts specgraph-explorer.ts
                       specgraph-svg.ts target-api.ts targets.ts
workflow/tools/check/  agnostic authored depnode gates holes lock mutate processes
                       protocol-neutral recheck redfirst requirements selective separation site
                       sources status targets-config text-target trace (.test.ts);
                       fixture.ts text-fixture.ts
workflow/examples/text-target/   README.md target.ts run.ts constraints/text.md
targets/ts/            README.md ADOPTING.md briefs/ constraints/ target.ts host.ts analyze.ts
                       typecheck.ts tap.ts mutants.ts compare-runner.ts package.json
                       tsconfig.json tsconfig.template.json
targets/ts/check/      changed check compare errored gates mutate processes redfirst
                       (.test.ts); fixture.ts host.ts
targets/tla/           README.md ADOPTING.md briefs/ constraints/tla.md target.ts host.ts tla.ts
                       spacetime.ts package.json tsconfig.json
targets/tla/check/     tla-check tla-diagram tla-graph tla-lifecycle tla-values (.test.ts);
                       tla-fixture.ts host.ts
```

## How each suite runs

- Core: `cd workflow && npm test` (`node --test "tools/check/**/*.test.ts"`); needs no
  `targets/` (a copy of workflow/ alone passes; separation.test.ts uses the `typescript`
  package, a devDependency, to parse the core).
- ts target: `cd targets/ts && npm test` (`node --test "check/**/*.test.ts"`); needs
  `../../workflow/` beside it.
- tla target: `cd targets/tla && npm test`; needs `../../workflow/` and `../ts/` (its fixtures are
  mixed graphs), Java for the TLC tests (they skip with a message without it).
- All: root `npm test` (workspaces workflow, ocapn, targets/ts, targets/tla) and
  `npm run typecheck` (each workspace's `tsc -p tsconfig.json`).

## The separation guard (workflow/tools/check/separation.test.ts)

1. Every import of a core module (`workflow/tools/*.ts`) is `node:*` or another core module; no
   `typescript`, nothing under tools/ subdirectories, no dynamic import of anything else.
2. No identifier of the core contains the word ts, tla, tlc, sany, tsc, tsconfig, java or
   typescript (camel/snake case split), and no string, template or regular-expression literal
   is 'ts' or 'tla' or contains tla, TLC, SANY, tsc, tsconfig, `.test.ts`, `index.ts`, `--test`,
   AssertionError, ERR_ASSERTION, java, " .ts" or `check/<name>.ts`; `node_modules` appears only
   in targets.ts (the loader's refusal) and site.ts (its walk); a bare '.ts' only in site.ts.
   Comments are not scanned.
3. `specgraph.ts status` and `check` on a text-target project with a loader hook that throws on
   `typescript` exit 0.
4. Every `.ts` file of workflow/examples/ and targets/ (check/ excluded) imports core modules
   only with `import type`, and only target-api.ts.
Result: 4/4 pass (step 7 it passed with a TEMPORARY list of the names the move removed, and 3 as
todo).

## Changed message strings

- Config keys: `unknown key '<k>' (expected selective, targets, defaultTarget[, <target with
  settings>...])` is now the list in every project; before, a project without `targets` got
  `(expected selective, tla)`.
- No targets (new): a node `no target named '<x>' is configured (spec/config.json "targets")` or
  `no target is configured (spec/config.json "targets")`; the refusal of check, lock, plan,
  redfirst, recheck, trace, impact, mutate, compare: `<cmd>: no target is configured:
  spec/config.json names none in "targets" (each a name and the path of its module, relative to
  the spec root)` after the graph errors (exit 1). `'defaultTarget' names '<x>', which is not a
  configured target (none)` replaces `… which is not a target (expected ts, tla)` there; the
  constraint errors `no 'targets', and …` and `'targets' names unknown target …` are not given
  when no target is configured.
- Usage / --help: lists the commands of the project's configured targets (none outside a project
  or without targets); the compare line reads `behaviour (<the loaded targets' cases files>)`, or
  `behaviour (the target's comparison cases)` when none has comparison (ocapn: unchanged,
  `check/compare.ts`). `--help` is answered after the arguments are read, so `--root` given
  after it counts.
- For a target without `addedChecks` (not ts): `after it no check file may be added` instead of
  `after it only adv-*.test.ts files may be added`, and `check files added` instead of `adv- files
  added`. ts: unchanged.
- resolveExtra: `'<file>' is not <sourceFile> of gen/<unit>/`; ts: unchanged (`an implementation
  .ts file`), text: `an implementation .txt file`, default `an implementation file`.
- compare: `<casesFile> produced different cases …` (ts: unchanged, `check/compare.ts`).
- No other printed string changed; ocapn's outputs are byte-identical (timings aside).

## Behaviour outside status/check that changed

- `specgraph-svg.ts` (spec:graph) counts every unit file, not `*.ts` only. For ocapn the four
  ts units' numbers are unchanged; ordering's box would read `529 code lines · 852 check lines`
  instead of `0 code lines · 0 check lines`. ocapn/spec/graph.svg is not regenerated.

## Deviations from the design

- Target API additions: `statusFields`, `traceNotes`, `addedChecks`,
  `MutationCapability.sourceFile` (to keep ocapn's outputs byte-identical without the core
  naming a target). target-api.ts re-exports the core types targets use.
- A target's `host.ts` keeps the host the factory receives (module state); target tests that
  call target functions directly import `check/host.ts`, which sets it from the core.
- The text target reads the implementation of the units a unit depends on, and has the verbs
  `has` and `agrees` besides `contains`/`lacks` (the ported tests need a dependency change
  behind a contract to fail a dependant's check).
- compare on a target with a tree and no comparison runs B and C (stage 1 already did); the
  end-to-end test asserts that, not the design's "refused".
- `separation.test.ts` scans literals and identifiers with the TypeScript parser (a test-time
  devDependency), and does not scan comments.
- `targets: [ts]` was not added to the ts constraint library (see step 10).
- Commits carry the session's model attribution (Opus 5.5) as the session's system reminder
  directs.

## Document statements now false or out of date

For a later stage; nothing below was edited. "True now" gives what replaces it.

workflow/README.md
- 34–39 ("Reference tool status": targets still built into the tool; a project cannot add a
  target without changing the tool). True now: the tool loads the targets a project names in
  spec/config.json; the reference targets' code is in `targets/ts/` and `targets/tla/`; a
  project adds its own by writing a module (`workflow/examples/text-target/` is a worked one).
- 75 (`spec/config.json  optional: …`). True now: required for any unit: it names the targets
  (`"targets": { "<name>": "<module path, relative to the spec root>" }`, `"defaultTarget"`).
- 171–172 ("default target (in this version of the tool, `ts`)"). True now: the project's
  `defaultTarget` in spec/config.json; the tool has none of its own.
- 531–533 and 1133 (compare "refuses (exit 2)" for a target without comparison; the split
  "designed, not built yet"). True now: with a tree and no comparison, compare runs B and C and
  skips A and the bench (`target <name> has no comparison cases: cross-check A and the bench
  were skipped`); only a target without a tree is refused (exit 2).
- 1143–1145 ("in this version the tool's own, smaller interface is `tools/targets.ts`"). True
  now: the interface is `tools/target-api.ts`; `tools/targets.ts` is the loader.

workflow/ADOPTING.md
- 16–21 (Reference tool status; same as README 34–39).
- 117–123 ("the tool also loads … the compiler package of the `ts` target, even in a project
  with no `ts` unit … install that target's packages"). True now: the core loads no package;
  only a project using `ts` installs `typescript` and `@types/node` (targets/ts/ADOPTING.md,
  section 2). The core's own tests (`cd workflow && npm test`) need `typescript` (its
  devDependency: `npm install` in workflow/ first, or at the repository root).
- 205–208 ("the tool does not read `targets/` … the bundle brings the target's documents …").
  True now: the bundle brings the target's code too, and the tool loads `targets/<name>/target.ts`
  when spec/config.json names it.
- 211–215 ("writing a target … also means changing the tool"). True now: a target is a module
  implementing `workflow/tools/target-api.ts`, named in spec/config.json; no change to the tool.
- 240–246 ("This version does not accept that key yet: with it, status fails with `unknown key
  'targets' (expected selective, tla)`. Write no `targets` key. The tool knows `ts` and `tla`
  built in; a node without `target:` is a `ts` unit"). True now: write
  `$ROOT/spec/config.json` = `{ "targets": { "ts": "<path>/targets/ts/target.ts", "tla":
  "<path>/targets/tla/target.ts" }, "defaultTarget": "ts" }` with only the targets chosen, paths
  relative to `$ROOT` (`targets/ts/target.ts` when ROOT=., `../targets/ts/target.ts` when
  ROOT=specgraph). Without it every node is an error `no target named '<x>' is configured
  (spec/config.json "targets")` / `no target is configured (spec/config.json "targets")`, and
  check, lock, plan, redfirst, recheck, trace, impact, mutate and compare refuse.
- 356–359 (compare refuses a target without comparison; see README 531).
- 553–554 ("The targets are the two built into the tool"). True now: the reference targets ship
  as bundles beside the tool; a project may write others.

workflow/WRITING-TARGETS.md
- 10–15 (Reference tool status; as above) and 17–20 ("the tool does not load external targets
  yet, nor read `targets` or `defaultTarget` from spec/config.json"). True now: it does.
- 97 (comparison row: "designed; in this version `compare` refuses … exit 2"). True now: built.
- 130–200 (the interface listing). Out of date against `workflow/tools/target-api.ts`: the
  factory is `(host, name)` (settings through `loadConfig`); `readNodeKeys`; `dependencyError`
  (returns the message) instead of `mayDepend`; `statusNotes` returns `{ target?, notes }`;
  `statusFields`, `traceNotes`, `addedChecks`; `traceFile(abs, rel, inCheck)`; `citationForms`
  is `{ cites, missingCheck, missingImpl }`; `runChecks(unit, { timeoutMs })`; `ChecksRun` has
  `stopped`, `files`, `counts`, `output`, `failed`; `TreeCapability` has `checks`, `run`,
  `runHint`; `MutationCapability` has `sources` and `sourceFile`; `Job` is `{ args, out }`;
  `TargetCommand` is `{ usage, async, flags?, run(ctx, extra, spec, options) }`; `name` and
  `runnerInRecords` on Target; UnitView is `{ id, root, dir, node, spec, analyses? }`.
- Missing (not false): the text target walk-through the design gives this document
  (`workflow/examples/text-target/`, its README).

targets/ts/README.md
- 15–20 (Reference tool status; as above).
- 22–23 ("In this version `ts` is the tool's default target"). True now: a project makes it the
  default with `"defaultTarget": "ts"`.

targets/ts/ADOPTING.md
- 6–7 ("section 2 sends every project to section 2 below (the tool needs these packages in this
  version)"). True now: only projects using `ts`.
- 28 ("In this version a node without `target:` is a `ts` unit"). True now: only with
  `"defaultTarget": "ts"`.
- 34–37 ("the tool itself loads `typescript` as it starts, so every project installs them,
  whatever its targets"). True now: the ts target loads it; projects without `ts` do not need it.
- Missing (not false): the setup does not write the spec/config.json entry
  (`"ts": "<path>/targets/ts/target.ts"`), now required.

targets/tla/README.md
- 16–21 (Reference tool status; as above).

targets/tla/ADOPTING.md
- 27–30 ("the tool itself also needs the `ts` target's packages, even in a project with no `ts`
  unit"). True now: a tla-only project needs no npm package at run time.
- Missing (not false): the setup does not write the spec/config.json entry
  (`"tla": "<path>/targets/tla/target.ts"`, and `"defaultTarget"` if tla nodes omit `target:`);
  without the tla target configured, `fetch-tools` is an unknown command.

Briefs (workflow/briefs, targets/*/briefs): no statement made false found.

## What an adopter installs or copies now

- With no reference target (own target, or the text example): Node 22.18+, git; copy
  `workflow/`; write spec/config.json naming the target's module. No npm package at run time.
- `ts`: also copy `targets/ts/` (the bundle) beside `workflow/`; `npm install --save-dev
  typescript@~6.0.3 @types/node@~22.20.5` at the repository root (the target imports
  `typescript` at run time, its tests' fixtures link the root node_modules); the tsconfig of
  targets/ts/ADOPTING.md (now also `targets/ts/tsconfig.template.json`); spec/config.json entry.
- `tla`: also copy `targets/tla/`; Java 11+; spec/config.json entry; `fetch-tools`. No npm
  package at run time (its typecheck and tests need typescript and `targets/ts/`).
