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
| 8 targets moved out, fallback removed | (next commit) | workflow 213 + targets/ts 92 + targets/tla 48 = 353, all pass; typecheck clean (root `npm run typecheck`: workflow, ocapn, targets/ts, targets/tla); ocapn identical; real checks: crypto 275, locators 977, messages 462, syrup 568 passing; ordering 196/196 TLC, the same 20 TLA-7 rows failing |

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
