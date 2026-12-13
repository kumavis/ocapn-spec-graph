# Upgrading from the 2026-12-01 version

*About this document: it is written for the agents, and the people directing them, who use the spec-graph method. Its instructions are the method's own, addressed to a reader who has chosen to follow it; it is published with the method, not inserted into other content.*

For the maintainer (person or agent) of a project that adopted the version published on 2026-12-01 (commit `3dc9ed2`) and now moves to `{{VERSION}}`. Raw text: `{{SITE_URL}}workflow/UPGRADING.md`. The upgrade changes no node, no generated file and no lock: every unit keeps its status, and every check passes as before.

## 1. What changed

- **The protocol and its targets are separate.** `workflow/` holds the protocol and the tool's core, and names no target. The two reference targets, `ts` and `tla`, live in `targets/ts/` and `targets/tla/`, each with its own code, documents, brief additions and constraint library, and are published as their own bundles (`specgraph-target-<name>.tgz`). Nothing is built into the tool: a project names its targets in `spec/config.json` (`"targets"`, `"defaultTarget"`), and without that file every node is a graph error. The commands are the same, with the new flags below; target commands (`fetch-tools`, `diagram`) exist only while their target is configured.
- **New refusals and states** (the gates the previous version's adopting guide listed as gaps, "`fresh` is not proof", are closed):

| Before | Now | What you run now |
|---|---|---|
| Files changed under an unchanged node: `status` said `fresh`, with a note | new status `drift` (`files differ from lock: <file> (modified)`); `check` fails with `HAND-EDIT` | restore the locked files |
| A full `lock` accepted hand-changed files | refused: `the node is unchanged since the lock and files differ from it` | if the files were regenerated (a code fault, tests added by a review round): `lock --regenerated "<reason>" <id>`; the reason is recorded in `lock.json` |
| `redfirst` evidence was not tied to the checks that produced it; `captured` when only some changed IDs were | the record lists the check files it ran; `lock --selective` refuses if they changed since; new verdict `partly captured` (exit 1) | a failing check for each missing ID, or `redfirst <id> --uncaptured <ID>="<reason>"` |
| `lock --selective` with no implementation file changed was accepted | refused: `no implementation file differs from lock.json` | an edit whose checks capture nothing is a clarification |
| `lock --clarification` needed no evidence | needs a current red-first run with verdict `not captured` | `redfirst <id>`, then `lock --clarification <id>` |
| A selective lock of a unit in `recheck` (node unchanged) needed no evidence | needs a failing recheck, recorded in `gen/<id>/recheck.json`, with the checks unchanged since | `recheck <id>` first |
| A symlink under `gen/<id>/` was neither hashed nor checked | `check` fails with `SYMLINK`, so the unit cannot be locked | remove it |
| The blind implementer ran the full check, tests included | `check <id> --no-tests` runs the constraint checks only | the implementer (and model author) briefs say so |
| After a lock, units depending on it stayed `fresh` unchecked | every lock runs the checks of each locked dependant; a failure exits 1 (`lock written, but the checks of 1 dependant of <id> fail against it`) | `check <dependant>`, then regenerate what fails |
| A check file that ended before its checks ran counted as passing | the run fails: `declared test never reported a result (the run ended before it ran)` | regenerate that check file |

  Also: `mutate --changed` refuses when every mutant on the changed lines is invalid, and a full lock warns when `compare.json` does not end `clean`.
- **Documents moved.** The five constraints of the `ts` target (its typing rules, `boundaries`, `no-deps`, `deterministic`, `non-quadratic`) are in `targets/ts/constraints/`; `tla` is in `targets/tla/constraints/`; only `traceability` stays in `workflow/constraints/`. The briefs `model-author.md`, `property-writer.md` and `adversary-model.md` are in `targets/tla/briefs/`. What a target adds to a general brief is in `targets/<name>/briefs/<role>.md`, and each target's reference, setup and limits are in `targets/<name>/README.md` and `ADOPTING.md`. New: `WRITING-TARGETS.md` (what a target is and provides) and `examples/text-target/` (a small target, worked). The adopting guide has a new section, "Choose a target", and its later sections moved down one.
- **The writing guide**, for new and revised text (existing nodes need no rewrite):
  - A contract holds the declarations callers use *in the form the unit's target defines*, and prose only for what they cannot say.
  - Errors are identified by what the target lets a caller tell apart: requirements, vectors and decisions say "fails with error `SLUG_EMPTY`", and the contract's prose says once how a caller of that target sees an error code.
  - Invisible or ambiguous characters are written by code point (U+00A0), or as escapes in one notation the node names.
  - Citations, and the advice to model a node that lists every state transition, are stated per target ("a unit of a model-checking target, if the project has one").

## 2. What you must do

Run from the repository root. `ROOT` is your spec root (`.` or a subdirectory such as `specgraph`). Where you extracted the old bundle under `third_party/`, extract the new ones there too and adjust the paths.

1. **Finish work in progress and record the baseline.** Lock or abandon any unit you are changing (see step 7 for why), commit, then:
   ```sh
   B=$(mktemp -d)
   npm run --silent spec -- status > $B/status.txt 2>&1; npm run --silent spec -- check > $B/check.txt 2>&1
   ```
   Done when `git status --short` prints nothing and both files are written.
2. **Replace `workflow/`.**
   ```sh
   rm -rf workflow
   curl -fsSLO {{SITE_URL}}specgraph-workflow.tgz && curl -fsSLO {{SITE_URL}}specgraph-workflow.tgz.sha256
   test "$(cut -d' ' -f1 specgraph-workflow.tgz.sha256)" = "$(sha256sum specgraph-workflow.tgz | cut -d' ' -f1)" && echo verified
   tar -xzf specgraph-workflow.tgz && rm specgraph-workflow.tgz specgraph-workflow.tgz.sha256
   cat workflow/VERSION
   ```
   Done when it prints `verified` and `{{VERSION}}`.
3. **Get each target you use into `targets/<name>/`**: `ts` for every project of the previous version, and `tla` too if you have model units.
   ```sh
   for T in ts; do   # with model units: for T in ts tla; do
     curl -fsSLO {{SITE_URL}}specgraph-target-$T.tgz && curl -fsSLO {{SITE_URL}}specgraph-target-$T.tgz.sha256
     test "$(cut -d' ' -f1 specgraph-target-$T.tgz.sha256)" = "$(sha256sum specgraph-target-$T.tgz | cut -d' ' -f1)" && echo verified
     tar -xzf specgraph-target-$T.tgz && rm specgraph-target-$T.tgz specgraph-target-$T.tgz.sha256
   done
   ```
   Done when it prints `verified` once per target and `targets/<name>/target.ts` exists. The packages the previous setup installed at the root stay as they are: the `ts` target loads them, nothing else does.
4. **Write `$ROOT/spec/config.json`.** Module paths are relative to the spec root. With `ROOT=.`, units of `ts` only:
   ```json
   { "targets": { "ts": "targets/ts/target.ts" }, "defaultTarget": "ts" }
   ```
   With model units too, and with the spec root in a subdirectory (`ROOT=specgraph`):
   ```json
   { "targets": { "ts": "../targets/ts/target.ts", "tla": "../targets/tla/target.ts" }, "defaultTarget": "ts" }
   ```
   If the file exists, add these two keys and keep the others (`selective`, and `tla`'s settings, which are valid only while `tla` is configured). `"defaultTarget": "ts"` keeps the old meaning of a node without `target:`. With model units, also run `npm run spec -- fetch-tools`. Done when `npm run spec -- status` prints no `error:` line other than the one step 5 removes, and (models) `fetch-tools` prints `fetched …` or `… already present`.
5. **Constraints: keep your copies.** The library was compared file by file with the previous one: the five of `ts` gain one frontmatter line, `targets: [ts]`, and are otherwise byte-identical (your copies without it apply to your default target, which step 4 makes `ts`); `traceability` and `tla` keep every requirement ID and rule, and only their wording changed (`traceability` no longer spells out the citation forms but says they are the unit's target's; `tla` changes one phrase that named the other target). Each lock records the hash of every constraint that applies to its unit, so copying the new text marks those units `recheck` (`npm run spec -- recheck` then rewrites only those hashes): optional, and best done after step 8. One file must go in a project with no model units: the previous setup copied `tla.md` into every project, and its `targets: [tla]` is now an error when `tla` is not configured. Remove it with `git rm -q $ROOT/spec/constraints/tla.md`; no lock of a `ts` unit records it, so no status changes. A project with model units keeps it. Done when `status` prints no `error:` line.
6. **Package scripts:** none change. The `spec` script (`node workflow/tools/specgraph.ts --root $ROOT`) is the same; a per-command script for `fetch-tools` or `diagram` works while its target is configured. Done when `npm run spec -- -h` lists the commands.
7. **Records in `gen/<id>/`.** Locks are read unchanged (a lock without the new `regenerated` field reads as none): do not re-lock anything. A `redfirst.json` written by the previous version does not list the check files it ran, so `lock --selective` and `lock --clarification` refuse it; that is why step 1 finishes changes first. If one was in progress, run `npm run spec -- redfirst <id>` again while the implementation files still match the lock (put them back from the commit that holds it first, then re-apply the patch). Done when `status` shows no unit whose change is half done.
8. **Confirm nothing changed.**
   ```sh
   npm run --silent spec -- status > $B/status2.txt 2>&1; diff $B/status.txt $B/status2.txt
   npm run --silent spec -- check > $B/check2.txt 2>&1; diff $B/check.txt $B/check2.txt
   git status --short $ROOT/gen   # nothing: no lock was rewritten
   ```
   Done when every unit has the same status as before; the only differences allowed are `0 drift` in the summary line, `tla` gone from the `constraints:` line (step 5), and the `reviews:` line and `size:` warnings of section 5, and the check output is the same with the same test counts (a model check's run times aside). Then commit `workflow/`, `targets/` and `$ROOT/spec/`, naming `{{VERSION}}` in the message.
9. **Brief agents from two files**: the general brief (`workflow/briefs/<role>.md`) and, where the unit's target has one, `targets/<name>/briefs/<role>.md`; for model units the `tla` briefs replace the implementer's, the check writer's and both adversaries' (its `ADOPTING.md`, "Generating and changing a unit").

## 3. What you can ignore

- `workflow/tools/target-api.ts`, `WRITING-TARGETS.md` and `examples/text-target/`, unless you write a target of your own; the tool's own tests, which now run on that example target.
- The rewording of the README and the general briefs that moved target detail out; the method and its commands are the same.
- The writing guide's revisions, for existing nodes: they change no rule a lock depends on. Do not edit a node only to restyle it: any edit of `## Contract` closes the selective path and marks every dependant `stale-dep`.
- The manual covers the previous adopting guide asked for in "`fresh` is not proof": running `check` on every unit after each lock, comparing test counts for early exits, never full-locking over `HAND-EDIT`, keeping `check/` still between `redfirst` and the lock, and forbidding symlinks. The tool enforces each now. Still manual: a check name that is not literal text is matched only by its text before the first substitution (`targets/ts/ADOPTING.md`, "Limits"), and `compare` and `mutate` trust a run's exit status.
- `spec:graph` now counts every file of a unit, not one kind; its numbers may change, nothing else does.

## 4. If something breaks

- Run `npm run spec -- doctor` first: it checks an upgraded project's setup (each target module loads, a default target, no constraint naming a target that is not configured, as in step 5, each target's packages or runtime) one line each; its notes that your constraint copies differ from the libraries are expected after step 5.
- `error: spec/nodes/<id>.md:1: no target is configured (spec/config.json "targets")`, and every command but `status`, `holes`, `upstream-hash` and `fetch-upstream` refuses with `no target is configured`: step 4 was skipped or the file is not valid JSON (`spec/config.json: not valid JSON` is printed too).
- `error: spec/config.json: target 'ts': targets/ts/target.ts does not exist`, with `no target named 'ts' is configured`: the module path is not relative to the spec root; with a spec root in a subdirectory it starts `../`.
- `error: spec/constraints/tla.md:1: 'targets' names unknown target 'tla' (expected ts)`: step 5 (remove `tla.md`, or configure `tla` if you have model units).
- `refusing to lock <id> --clarification: gen/<id>/redfirst.json does not record the check files it ran; run redfirst <id> again` (or `--selective`): step 7.
- A unit `drift` after the upgrade, or `refusing to lock <id>: the node is unchanged since the lock and files differ from it`: its files were changed after its lock under the previous version, which showed it `fresh`. Restore them from the commit that holds the lock; if they were regenerated deliberately, `lock --regenerated "<reason>" <id>`.
- A target fails to load because a package is missing (the `ts` target, for example, below): reinstall the packages of `targets/ts/ADOPTING.md`, "Packages", at the repository root.

Illustration (target `ts`):

```
error: spec/config.json: target 'ts': targets/ts/target.ts failed to load: Cannot find package 'typescript' imported from …/targets/ts/analyze.ts
```

## 5. Added after the 2026-12-02 release

Three features, one change of behaviour and rules for running a project landed after the release this note was first written for (commit `d7a1a78`). None changes a node, a generated file, a lock or a unit's status; each feature adds output that needs no action, and something you may do.

| Feature | What an upgraded project sees | What it may do |
|---|---|---|
| `init` and `doctor` (README, "Commands"; `ADOPTING.md`, section 4) | nothing until run | `npm run spec -- doctor`: checks the setup one line each (Node, git, `spec/config.json`, each target module and its packages or runtime, constraints naming a target not configured; differing constraint copies are notes), exit 1 if one fails. `init` sets up a new spec root; an upgraded project does not need it |
| `workspace` and `collect` (README, "Roles") | every lock prints warnings such as `blind split not recorded: no provenance for <files> (made outside workspace and collect)`, and `status --json` gains a `blindSplit` field per unit: units made before these commands have no `gen/<id>/provenance.json`. A warning, never a refusal | give each blind role a view made by `workspace <role> <unit> --out <dir>` outside the repository, and take its work back with `collect <role> <unit> --from <dir>`: the lock then prints `blind split: recorded` (coordinator brief, "Workspaces for the blind roles") |
| Review stamps, records that no longer stand, size limits (README, "Authored nodes"; `WRITING-SPECS.md`, section 7) | `status` prints `reviews: N links, 0 suspect, N never reviewed` after the `holes:` line; `warning: … size: …` lines for a node of more than 1400 lines or a requirement of more than 2000 characters; `status --json` gains `limits`, `reviews`, `supersededBy` on each decision and `withdrawn` on each upstream record. Two new commands, `suspect` and `review`; two new decision statuses, `superseded` (with `superseded-by`) and `withdrawn`, and `status: withdrawn` for an upstream record | adopt the stamps once, then review the records each node edit leaves behind (below); mark a void or replaced record with its status instead of text such as "VOID"; set other limits under `"limits"` in `spec/config.json` (`nodeLines`, `requirementChars`) |

Adopting the review stamps, from the repository root:

1. `npm run spec -- suspect`. Done when it prints `reviews: N links, 0 suspect, N never reviewed` and exits 0 (nothing has been stamped, so nothing can be suspect).
2. Read the records you know to be behind their nodes first (a title left behind by a reversal, a limit quoted differently in the node and in the record, text marked "VOID"): a baseline stamps records as they stand, and one already wrong stays unflagged until its targets change again. Rewrite them, or mark them `superseded` or `withdrawn` (`WRITING-SPECS.md`, section 7); `status` then reports any `sources` or `## Decisions` line that still names one.
3. `npm run spec -- review --baseline --by coordinator --reason "adopting review stamps"`. Done when it prints `stamped N links never reviewed` and `suspect` prints `0 suspect, 0 never reviewed`. Commit `spec/reviews.json`.
4. From then on, after each node edit and before the lock: `suspect`, read and rewrite each record listed, `review <record-id> --by <role> --reason "<what was checked>"` (coordinator brief, "Records behind the node"). Done when `suspect` exits 0.

The size warnings are prompts to split a node or a requirement (`WRITING-SPECS.md`, section 8), not gates; if a project's nodes are long by design, raise the limits in `spec/config.json` rather than ignore the lines.

Rules for running a project were added later still (README, "Running a project"; coordinator brief, "Sessions, the owner and the method"): a gap in the method is written down and fixed at once only when it stops a lock or makes a gate or report false; a thin slice of the riskiest behaviour comes before deeper evidence for locked units, the full adversarial round is run once per generation of a unit's code, and after gap-closing checks only the round's survivors are mutated again; a decision that blocks a unit goes to the owner at once, on its own; a project names an outside measure of progress; each session ends with a report whose first line is the product behaviour added, and with every unit `fresh`. They change no file format and no command. An upgraded project adds its outside measure as the package script `progress` (`npm pkg set scripts.progress="<command>"`, or `"echo no outside measure yet"` until it has one; `ADOPTING.md`, section 5), and from its next session ends each session with that report, its first line first, committed as the message of the session's last commit.

One change of behaviour, also after that release: a full lock of a unit whose node is unchanged since its lock, and in which no implementation file differs from that lock, now keeps the lock's count of selective patches and its set of changed requirements. Before, such a lock reset both, so re-locking after adding checks from an adversarial round, or re-locking an unchanged unit, erased the record that the thresholds on selective patches read. A full lock that follows a change of the node or of an implementation file resets them as before. Nothing to do; a unit whose count was reset this way keeps the reset count until its next full generation.
