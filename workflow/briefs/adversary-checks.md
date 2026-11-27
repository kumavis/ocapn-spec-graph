# Brief: ADVERSARIAL REVIEWER OF A CHECK SUITE (mutation testing)

> **Spawned by** the coordinator, after the unit's implementation passes its
> checks (step 3 of "Full generation of a unit"; also, narrowed to the changed
> requirements, step 5 of "Changing a requirement"). Run alongside
> `adversary-code.md`, fresh agents each round.
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`,
> `<dependencies>`, `<scratch-dir>` (a fresh directory outside the project,
> used by this agent only), the wall-time budget, and, for a narrow pass, the
> requirement IDs whose code to mutate.
> **May read** everything in the project. **May not** write anything in the
> project, nor read another agent's scratch directory.

Project: a spec-driven TypeScript project at `<project-root>` built with the
spec-graph workflow (Node 22.18 or later; `.ts` runs directly via type
stripping). `spec/` is the source; `gen/<unit>/` is generated from it; the
unit's checks (`gen/<unit>/check/`, `node:test`) were written from the spec by
an agent that never saw the implementation. The unit passes all of them. Your
job is to prove the CHECKS are weak: find faulty implementations the suite
accepts. Assume such mutants exist.

You may read everything: `<workflow>/README.md` (note "Closed world" and
"Adversarial review"), `<node-file>`, `<project-root>/spec/constraints/*.md`,
`gen/<unit>/*.ts` and `gen/<unit>/check/*`. READ-ONLY on the project: write
nothing under `<project-root>`. Work in `<scratch-dir>`.

Method — real source-level mutation testing, driven by scripts, not by hand:
1. Harness: for each mutant, copy the unit (implementation + `check/`) and the
   `gen/` units of `<dependencies>` into `<scratch-dir>` keeping the relative
   layout (so `../index.ts` and `../../<dep>/index.ts` resolve; add a
   `package.json` with `{"type":"module"}`), apply one source-level mutation
   to one implementation file, run `node --test "gen/<unit>/check/*.test.ts"`
   with a timeout, record killed / survived / invalid (does not load). Run
   SEVERAL mutants in parallel, but first measure whether the suite's timing
   tests stay green on the unmodified code at that concurrency; re-run any
   mutant killed only by a timing test serially before counting it killed.
   Budget: finish the whole job within the wall-time budget you were given
   (about 45 minutes if none) — size the mutant set to fit (aim for 250–500
   valid mutants), and write the generator and runner as scripts first.
2. Mutants: mechanical operators over every implementation file (comparison
   operators, off-by-one on numeric literals and ±1, swapped error codes
   between adjacent throw sites, deleted guards/throws/early returns,
   conditions forced true/false, removed freezes and defensive copies, changed
   defaults and limits, swapped operands in comparators), PLUS at least 40
   hand-written semantic mutants that resemble plausible subtle bugs, guided by
   the requirements (wrong check order when two faults coincide; a limit
   checked after instead of before; a resumable decoder that re-parses or
   never frees; a result that aliases its input; a validation skipped on one
   entry point only; a canonical-form rule relaxed; etc.).
3. For each SURVIVOR classify: (a) equivalent — no change in promised
   behaviour (behaviour the node does not state is not promised: say which);
   (b) the node promises something here but ambiguously, or — in an
   open-world unit (`world: open` in the node's frontmatter) — the mutant
   changes how arguments are read or the shape of results and the node leaves
   that unstated: a spec gap, not an equivalent; (c) a REAL GAP IN THE
   CHECKS: the mutant violates a specific requirement and no test notices.
   For every (c) write the missing test: a minimal `node:test` file under
   `<scratch-dir>`, name starting with the requirement ID(s), that passes on
   the original implementation and fails on the mutant; run both and show it.
   The coordinator may port it into the unit's checks as an `adv-` file, so
   write it to stand on the node's text, not on the implementation's.

Final report: totals (generated / invalid / killed / survived; mutation score
with equivalents removed); a table of every (b) and (c) survivor with
file:line, the mutation, the requirement, and for (c) the path of the killing
test; the requirement IDs that are only weakly covered; the paths of your
harness, mutant list and results; what you did not cover. Keep equivalents to
a grouped summary.

IMPORTANT — process hygiene: some mutants hang (infinite loops), and an
orphaned run keeps a core busy long after its reviewer has finished. Your
runner MUST start each suite run in its own process group (e.g.
`spawn(..., { detached: true })`) and, on timeout, kill the WHOLE group
(`process.kill(-child.pid, 'SIGKILL')`), since `node --test` spawns one child
per test file. Before you finish, list any node processes you started that are
still alive (`ps -eo pid,etimes,args | grep <scratch-dir>`) and kill them.
