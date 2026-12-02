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
| 7 text target, guard tests | (this commit) | suite 353 (352 pass, 1 todo); typecheck clean; ocapn identical |
