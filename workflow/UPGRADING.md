# Upgrading from the 2026-12-11 version

*About this document: it is written for the agents, and the people directing them, who use the spec-graph method. Its instructions are the method's own, addressed to a reader who has chosen to follow it; it is published with the method, not inserted into other content.*

For the maintainer (person or agent) of a project that adopted the version published on 2026-12-11 (commit `dd014ba`) and now moves to `{{VERSION}}`. Raw text: `{{SITE_URL}}workflow/UPGRADING.md`. The upgrade changes no node, no generated file and no lock: every unit keeps its status, `status` prints the same text, and every check passes as before.

## 1. What changed

- **In-place units.** A node may name existing code where it is, with `code:` (files or directories, by paths relative to the spec root) and optionally `checks:`. Such a unit is not generated: its code cites requirements like generated code, its lock is `spec/locks/<id>.json`, a node edit flags it `stale-body` ("needs review or regeneration"), an edit of its code flags it `changed`, and a review followed by `lock` clears either (README, "Behaviour node format", "Review and regeneration"). The `ts` target supports it; `tla` does not. In a project that has no in-place unit, nothing changes in its units, and `status --json` gains one field on each node, `placement` (`"generated"`).
- **`status --strict`.** Exits 5 while any unit is not `fresh` and names each with its status, for a CI that should not let code flagged for review or regeneration through. Without the flag, `status` behaves as before.
- **More file kinds in place.** The `ts` target reads more kinds of source file in an in-place unit, and runs more kinds of test file; its README, "In-place units", lists them.
- **`lock` warns about records behind the unit.** Every lock form prints a warning for each decision, upstream record or open hole linked to the unit whose target changed since the record was last reviewed (`warning: suspect: decision <id>: affects <REQ-ID> changed since the record was reviewed; ...`), and locks all the same.
- **The documents are restructured around the method's core loop**: spec items people edit; code that cites the requirements it exists for; a spec change that flags that code; a review or a regeneration that clears the flag (README, "The core loop"). Blind generation, adversarial review, mutation testing, comparison of generations, red-first evidence and the tiers of change are now an optional **evidence layer**, which the owner chooses per unit by what a fault in it would cost (README, "The evidence layer"; "Running a project", "Evidence in proportion to risk, behaviour first"): the full adversarial round is run at most once per generation of a unit's code, for a unit that takes it. "Code is never fixed by hand" holds for generated units; an in-place unit's code is edited, then reviewed and locked. The README's section names are unchanged; three are new ("The core loop", "Review and regeneration", "The evidence layer"), and "Adopting the workflow" is gone (its content is `ADOPTING.md`'s). `ADOPTING.md` is renumbered:

| Before | Now |
|---|---|
| 1. What it is, and what it costs | 1. What it is |
| 5. The first unit, from scratch | 5. The first unit (both paths); its generation table is in 9. Adding evidence to a unit |
| 6. Changing the spec | 6. Changing the spec; the tiers' steps are in 9 |
| 7. An existing project | 5 (the node, in place), 7. An existing project, unit by unit, and 8. Regenerating existing code; pinning the old code as an upstream source is no longer needed |
| 8, 9, 10, 11 | 10, 11, 12, 13 |

- **Proofs.** A `tla` node may list, under `proved:`, guarantees that must be proved for every value of the model's constants, and under `restrictions:` the requirements that narrow where those proofs hold. The target then checks proof modules in `gen/<id>/proofs/` with a proof system that `fetch-tools` installs (its download address is a rolling pre-release, so a project that wants its checks reproducible later names its own copy and hash: the target's README, "The prover"); a proved statement must be exactly what a configuration of the unit checks, with the bound removed. Each restriction needs a decision record, and `check`, `lock` and `status` say so while the owner has not signed it or no failure without it is recorded (`targets/tla/README.md`, "Proofs", "Restrictions and sign-off"). A unit with no `proved:` is checked as before and needs nothing new. The target's constraint library gains `TLA-8` to `TLA-10`; your project's copy in `spec/constraints/` is yours and is not replaced by the upgrade (section 2, step 5).
- **A third reference target, `lean`**: units are formal models with statements proved for every size (`targets/lean/README.md`; setting it up: `targets/lean/ADOPTING.md`). Nothing changes in a project that does not name it.
- **For a target's author:** the target interface has one more optional member, `lockWarnings`, lines that `lock` prints as warnings and never refuses on (`WRITING-TARGETS.md`). A target without it behaves as before.
- **Smaller changes.** Every agent-directed document begins with a one-line note saying what it is. The `ts` target's README calls its scaling test a backstop. The tool's own tests pass on a published copy, and the `ts` target's tests run without the `tla` target beside it.

## 2. What you must do

Run from the repository root. `ROOT` is your spec root (`.` or a subdirectory such as `specgraph`).

1. **Record the baseline.** Commit any work in progress, then:
   ```sh
   B=$(mktemp -d)
   npm run --silent spec -- status > $B/status.txt 2>&1
   ```
2. **Replace `workflow/` and each target you use**, as `ADOPTING.md`, sections 2 and 3, say (delete the directory, download, verify, extract). Done when `cat workflow/VERSION` prints `{{VERSION}}`.
3. **Confirm nothing changed.**
   ```sh
   npm run --silent spec -- status > $B/status2.txt 2>&1; diff $B/status.txt $B/status2.txt
   npm run spec -- check
   ```
   Done when `diff` prints nothing and `check` fails no unit. Commit `workflow/` and `targets/`, naming `{{VERSION}}` in the message.
4. **Give agents the new briefs.** The coordinator brief has a section "In-place units", and its "Full generation of a unit" says which steps are the evidence layer; the spec author's brief covers a node for existing code.
5. **Only if you want proofs in a `tla` unit.** Copy the target's constraint file over your project's copy (`targets/tla/constraints/tla.md` to `spec/constraints/tla.md`), keeping any change of your own. Every locked `tla` unit then reads `recheck` ("constraint tla changed since lock"): run `npm run spec -- recheck`, which passes for a unit that was fresh, and commit. Then follow `targets/tla/ADOPTING.md`. Without this step a unit with proofs fails its check with a finding that names the missing constraint IDs.

## 3. What to reread

- README, "The core loop", "Review and regeneration", "The evidence layer", and "Running a project" (its paragraph on evidence and its cost table).
- To bring existing code in: `ADOPTING.md`, sections 5, 7 and 8; `WRITING-SPECS.md`, section 5, "Existing code"; for `ts`, `targets/ts/ADOPTING.md`, section 4.
- The coordinator brief, "In-place units".

Nothing else needs rereading: the commands, the formats of nodes, records and locks, and the gates are as they were.

## 4. If something breaks

- Run `npm run spec -- doctor` first.
- `'code' makes <id> an in-place unit, which target <name> does not support (it has no in-place capability)`: the node's target lacks the capability, as `tla` does; remove `code:` and generate the unit, or give it a target that reads in-place units.
- `status` differs after step 2 in anything but `placement` under `--json`: a target or the tool was not replaced as a whole; repeat step 2.
