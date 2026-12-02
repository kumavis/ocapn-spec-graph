# Paused work, saved here so it survives the container

Written by the coordinator on 2026-12-02 when the owner paused the
implementation work for 4.5 hours. Delete this directory once the work it
holds has been merged or abandoned.

## `separation-stage1.bundle`

The code-separation agent's branch: five commits on top of `27ade4b` (the
commit "Design: separating the general protocol from the TypeScript and TLA+
targets").

| Commit | Step of `design/separation-design.md` section 6 | State |
|---|---|---|
| `0876da9` | 1: `target-api.ts`; target names become strings | verified by the agent, not by the coordinator |
| `8a6fd73` | 2: the core assembles constraint results | same |
| `e1ba180` | 3: node keys, contract and dependency rule move to the targets | same |
| `2fffa96` | 4: check runs return one result per check | same |
| `be97232` | 5: TypeScript and TLA+ halves moved to `tools/ts/`, `tools/tla/` | WIP, unverified: the full suite was stopped at 169 passed, 0 failed; the project checks were not run |

The same commit holds a draft of step 6 (the config loader) under
`design/stage1-step6-draft/`; it typechecked but was never run.

To restore the branch in a fresh clone:

```sh
git fetch design/wip/separation-stage1.bundle worktree-agent-a7a06d565f1874257:separation-stage1
git log --oneline 27ade4b..separation-stage1
```

`design/separation-stage1-status.md` (copied from the branch) has the baseline
numbers, the verification the agent ran per step, the deviations from the
design, the tests it edited, and what remains for steps 5 and 6.

Before merging: the coordinator must re-run the verification itself (full tool
suite; project `status` and `check` output against the recorded baseline; the
four TypeScript units at 568, 275, 977 and 462 tests; the `ordering` unit's 196
TLC checks). The branch predates the document split: constraint files have
since moved to `targets/<name>/constraints/`, so the two `constraintLibrary`
paths in `workflow/tools/ts/target.ts` and `workflow/tools/tla/target.ts` need
repointing, and `workflow/tools/check/fixture.ts`, `tla-fixture.ts`, `site.ts`
and the documents will conflict or need a merge.
