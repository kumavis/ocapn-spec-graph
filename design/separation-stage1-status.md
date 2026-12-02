# Separation, stage 1: status at the pause

Branch `worktree-agent-a7a06d565f1874257`, started from `claude/tender-noether-okosm9` at 27ade4b.
The design is `design/separation-design.md` (section 6, steps 0–6).

## Steps

| Step | State | Commit | Verification run |
|---|---|---|---|
| 0 baseline | done | (none: scratch only, numbers below) | saved status/check output, lock and file hashes, per-file test counts |
| 1 target-api.ts, names as strings | done | 0876da9 | tsc clean; suite 306/306; ocapn status --json and check --json of all 5 units identical to baseline; real checks run (568/275/977/462 pass, ordering 196 TLC pass, same TLA-7 rows) |
| 2 core assembles results | done | 8a6fd73 | same as step 1, all identical, real checks run |
| 3 node hooks | done | e1ba180 | same as step 1, all identical, real checks run |
| 4 CheckResult[] runs | done | 2fffa96 | same as step 1, all identical, real checks run |
| 5 split + move to tools/ts, tools/tla | in progress, committed WIP (unverified) | the WIP commit after 2fffa96 | tsc clean (with --noUnusedLocals too, bar one pre-existing unused `root` in tla.ts); tla-graph + trace tests pass (20/20); full suite stopped by the pause after 169 passes, 0 failures; ocapn status text looked unchanged; ocapn check/compare NOT run |
| 6 config loader | not started in the worktree; a draft exists | design/stage1-step6-draft/ | the draft typechecked against the step-5 tree; never run |

The check comparison normalises only timings (TAP `duration_ms`, TLC "N s" and `ms`).

## Baseline (step 0, from 27ade4b)

- `status --json`: exit 0. crypto, locators, messages, syrup `fresh` (syrup: 1 selective patch);
  ordering `stale-body` (18 changed, 20 added requirements; sections contract, vectors, other;
  1 selective patch; note "target tla"). 98 decisions, 110 upstream records (0 changed), 9 open
  holes, 0 blocking. Build order ordering -> syrup -> crypto -> locators -> messages.
- `check <unit>` (no flags): crypto 275/275, locators 977/977, messages 462/462, syrup 568/568
  `node --test` passed, all OK, exit 0 (syrup warns: vectors.test.ts:261 test name does not
  start with a requirement ID). ordering: exit 1, FAILED on TLA-7 only (6 "no \* req: ... in the
  model" rows: ORD-REF-6, ORD-FL-1..5; 14 "checked-only, and no check cites it" rows: ORD-FLG-1..3,
  ORD-HIST-2, ORD-SCN-22..31); tests `tlc 196/196 checks passed, 0 failed; TLC 2.19`.
- Lock files (sha256): crypto 4c84f77a…9efa, locators f9a6a6c1…3845, messages 23065463…a174,
  ordering 2912a523…8e8a, syrup 9a48431f…4d4c.
- filesHash impl/check: crypto 7e687345…bd8c / ece24b18…522d; locators 26508b78…4db7 /
  9b63d511…19de5; messages 35142cac…8170 / 522d72a8…101ec; syrup 9103786a…ee7a / 9cb251a4…d116;
  ordering de009ea9…f879 / da1330b4…63a8.
- Suite: 306 tests, 306 pass, 166 s. Per file: agnostic 2, authored 36, changed 12, check 26,
  compare 11, depnode 10, errored 6, gates 8, holes 15, lock 4, mutate 25, processes 4,
  recheck 13, redfirst 13, requirements 17, selective 18, site 7, sources 15, status 13,
  tla-check 6, tla-diagram 12, tla-graph 17, tla-lifecycle 2, tla-values 11, trace 3.

## Deviations from the design so far

- Interface (target-api.ts): factory is `(host, name)`, settings through `loadConfig`;
  `readNodeKeys` added (parses a target's keys); `dependencyError` returns the message instead
  of `mayDependOn` (keeps the tla wording); `statusNotes` returns `{ target?, notes }`;
  `traceFile` takes `inCheck`; `UnitView` carries the `Spec` (not a narrowed GraphView: target-
  internal functions that tests call take a Spec); `UnitView.analyses` lent by the core;
  `runnerInRecords` keeps check --json byte-identical (ts records have no `runner`); ChecksRun
  adds `stopped`, `files`, `counts`, `output`, `failed`; TreeCapability adds `checks`, `run`,
  `runHint`; TreeRun has `suspect`; Job is node arguments only (no `command`); comparison
  `bench` takes seed/count; MutationCapability adds `sources`.
- Citation kinds keep today's names (req, req-none, test, skipped-test, suite); `counts:false`
  marks a ts req-none outside index.ts.
- TRACE-1..3 are computed by the core only for a target whose `mechanised` lists them (tla
  keeps them `manual`, as before); the "how" text is the target's.
- Counts (tests/pass/fail) are the runner's own, not derived from results: node counts subtests.
- `--no-tests` keeps today's meaning (all constraint checks, no runs); `implOnly` is never true.
- Step 3: an invalid `randomness:` is reported after the node's world/target errors (before,
  it came first); `randomness` is in no nodeKeys table so a tla node carrying it is still not
  refused; validateNode is asked for every node (as models was validated on every node).
- Step 5: the mutant id function moved with the operators into tools/ts/mutants.ts (unchanged
  code, so ids are unchanged); refusals for a missing capability keep the old text
  "<cmd> is not yet supported for target <name>".
- Core still names targets (stage 2): BehaviourNode compat fields randomness/models/checkedOnly/
  diagram; `Spec.tla` (type-imported from tools/tla/tla.ts); status --json `models`,
  `modelledBy`, `checkedOnly` and core `modelledBy`; trace's "checked-only" line; resolveExtra's
  "not an implementation .ts file"; USAGE for --help lists the built-in targets' commands.
  Targets import core helpers at run time (specgraph.ts exports ID_SRC, splitLines,
  parseIdList, etc.); tools/ts/analyze.ts holds its own copy of ID_SRC (evaluation order).
- `constraintLibrary`: `'../../constraints'` in tools/ts/target.ts and tools/tla/target.ts
  (workflow/constraints/ today); repoint at merge.

## Tests edited (import paths only, step 5)

changed, compare, errored, gates, mutate, processes (moved ts symbols: implSources, unitMutants,
OPERATORS, generateMutants → ts/mutants.ts; canonical, caseOutcome, thrownOutcome →
ts/compare-runner.ts; classifiedFailures, failingTests, unreportedTests, runTests → ts/tap.ts);
tla-check, tla-graph, tla-values, tla-fixture (`../tla.ts` → `../tla/tla.ts`); tla-diagram
(`../spacetime.ts` → `../tla/spacetime.ts`). No assertion changed.

## Gate fixes (212779c) carried

unreportedTests → `not-run` results (structured `unreportedTestList`; string form kept);
`check --no-tests`; drift status untouched; recheck.json failing tests derived from results;
red-first check-file binding untouched; SYMLINK row kept in core checkUnits; dependant checks
after lock go through checkUnits.

## What the next session must do

Step 5: run, from workflow/, `npx tsc --noEmit -p .` and the full suite (expect 306); from
ocapn/, `--json status` and `--json check <unit>` for the five units and compare with the
baseline above (normalising timings); the four ts units must pass 568/275/977/462 and ordering
196 TLC with the same TLA-7 rows; no lock or file hash may change. Fix anything that differs,
then amend the WIP commit into a proper "Separation step 5" commit.

Step 6: start from design/stage1-step6-draft/: `targets.ts.draft` replaces tools/targets.ts
(loader: spec/config.json `targets` and `defaultTarget`, createRequire loading, node_modules
refusal, duplicate command/evidence-dir errors, built-in fallback when no `targets` key);
`apply-to-specgraph.py.draft` is the scripted edit of tools/specgraph.ts (Spec gains
targetList/defaultTarget; every targets()/targetNamed()/DEFAULT_TARGET use goes through the
spec or the loaded project; loadSelective accepts targets/defaultTarget). Adjust its paths
(it edited a scratch copy), apply, typecheck, then add ocapn/spec/config.json:
`{ "targets": { "ts": "../workflow/tools/ts/target.ts", "tla": "../workflow/tools/tla/target.ts" }, "defaultTarget": "ts" }`
and run the full verification. Check that require(esm) of the target modules works under
`node --test` and that the "(expected selective, tla)" message is unchanged for projects
without `targets`. Remove design/stage1-step6-draft/ when done.
