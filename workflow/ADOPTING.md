# Adopting spec-graph driven development

How to add the method to a repository, empty or with existing code. Written
for an agent with a shell in that repository; a person can follow it too.
Follow the sections in order. Where it says **Ask the owner**, stop and ask
the person who owns the repository instead of guessing.

Version `{{VERSION}}`. Raw text: `{{SITE_URL}}ADOPTING.md`. Everything in one
file (this page, the README, every brief and constraint):
`{{SITE_URL}}llms-full.txt`. The full reference is
`{{SITE_URL}}workflow/README.md` ("the README"), cited below by section name.

## 1. What it is, and what it costs

The **spec** is the source and the only documentation: a graph of markdown
files. A **behaviour node** (`spec/nodes/<id>.md`) states what one **unit**
does: its contract (exported TypeScript declarations), numbered requirements,
and vectors (input/output examples). A **constraint node** states what must
hold of all code. Code and tests in `gen/<id>/` are build output, generated
by agents and regenerated when the node changes; nobody edits them by hand.

- **Roles** (one brief each in `{{SITE_URL}}workflow/briefs/`): the *owner*,
  a human, makes choices; the *coordinator* runs the method; a *spec author*
  writes the node; an *implementer* writes code and a *check writer* tests;
  *adversarial reviewers* attack both; an *adjudication reviewer* rereads
  the coordinator's rulings.
- **Blind split**: implementer and check writer see only the spec, never each
  other's output, so a disagreement exposes an ambiguity in the spec.
- **Adversarial loop**: fresh reviewers attack the unit, one with its own
  tests, one with **mutation testing** (the tool makes small edits to the
  code and reports those no test notices), until a round finds nothing.
- **Holes**: every finding, dismissed ones included, is a record
  (`spec/holes/<id>.md`) whose class decides whether it blocks the lock.
- **Decisions**: every choice between legitimate behaviours is a record with
  a status: `decided` (the owner said so), `convention` (an agent chose
  internal style with no credible alternative) or `needs-owner` (an agent's
  working default, standing until the owner rules).
- **Lock**: `lock` hashes the node and every file into `gen/<id>/lock.json`;
  then `check` fails on any hand edit, and a node edit marks the unit stale.
- **Three change tiers**: a *selective patch* rewrites only the code and
  tests citing the changed requirements; a *blind reimplementation* rewrites
  all the code and keeps the unchanged tests; a *full regeneration* rewrites
  both. A rebuild is run against the previous generation to compare them.

**Cost**: several agent runs per unit (spec, code, checks, at least one
adversarial round, an adjudication review), mutation runs of minutes to an
hour, and long nodes, since they must be precise enough for two blind agents
to agree. Figures in section 9.

**Not suited to** behaviour that cannot be stated as testable requirements
(UI layout, prototypes), code that must import npm packages or other code of
the repository (6.1), languages other than TypeScript and TLA+, or teams
that want to edit generated code by hand.

## 2. Get the tool

Needed: Node 22.18 or later, npm, git, `curl`, `sha256sum` (macOS:
`shasum -a 256`); Java 11 or later only for TLA+ units. The tool is
TypeScript run directly by Node's type stripping, which Node refuses under
`node_modules` (`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`). So it is not
installed as a package: its directory is copied into the repository and
committed. From the repository root (after `git init` if needed):

```sh
curl -fsSLO {{SITE_URL}}specgraph-workflow.tgz
curl -fsSLO {{SITE_URL}}specgraph-workflow.tgz.sha256
test "$(cut -d' ' -f1 specgraph-workflow.tgz.sha256)" = "$(sha256sum specgraph-workflow.tgz | cut -d' ' -f1)" && echo verified
tar -xzf specgraph-workflow.tgz && rm specgraph-workflow.tgz specgraph-workflow.tgz.sha256
cat workflow/VERSION
```

Done when it prints `verified` and the version (`{{VERSION}}` for this page).
If `workflow/` is taken, extract elsewhere
(`mkdir -p third_party && tar -xzf specgraph-workflow.tgz -C third_party`)
and write `third_party/workflow` for `workflow` below. The tool needs the
`typescript` package and the type check needs `@types/node`, installed where
Node finds them from `workflow/tools/`, that is, in the repository root:

```sh
npm init -y   # only if there is no package.json yet
npm install --save-dev typescript@~6.0.3 @types/node@~22.20.5
```

Optionally run the tool's tests (two minutes; done at `# fail 0`):

```sh
(cd workflow && node --test "tools/check/**/*.test.ts")
```

Commit `workflow/`, naming the version in the message. To upgrade, delete
`workflow/`, repeat this section, and read `git diff --stat workflow`; if
`status` then shows units stale although no node changed, **ask the owner**.

## 3. Set up the spec graph

The **spec root** (`--root`) holds `spec/` and `gen/` (README, "Project
layout"). Use the repository root (`.`) in a new repository, and a
subdirectory such as `specgraph` in an existing one, so that the strict
`tsconfig.json` the tool requires does not cover existing code.

```sh
ROOT=.        # in an existing repository: ROOT=specgraph
npm pkg set scripts.spec="node workflow/tools/specgraph.ts --root $ROOT"
mkdir -p $ROOT/spec/nodes $ROOT/spec/constraints $ROOT/spec/decisions $ROOT/gen
cp workflow/constraints/*.md $ROOT/spec/constraints/
node -e "const fs=require('fs');const c=JSON.parse(fs.readFileSync('workflow/tsconfig.json','utf8'));c.include=['gen'];fs.writeFileSync('$ROOT/tsconfig.json',JSON.stringify(c,null,2)+'\n')"
printf 'node_modules/\n.upstream/\n.tools/\n' >> .gitignore
```

Generated code is ES modules. In a new repository, run
`npm pkg set type=module`. In an existing one, leave the root `package.json`
alone (existing `.js` files keep their meaning) and run
`printf '{ "private": true, "type": "module" }\n' > specgraph/package.json`. Then:

```sh
npm run spec -- status
```

Done when it prints `constraints: 7` and `spec/nodes/ has no nodes`. One
script is enough: every command is `npm run spec -- <command>`
(`npm run spec -- -h` lists them); the README's sixteen scripts are optional.

**Constraints** (read each in `{{SITE_URL}}workflow/constraints/`):
`typescript`, `boundaries`, `no-deps`, `deterministic`, `non-quadratic`,
`traceability`, and `tla` (TLA+ units only). The tool checks a constraint
only while its file is in `spec/constraints/`. Narrowing one (`scope:`) or
deleting it is the owner's call. Keep the requirement IDs: the checks are
keyed to them.

**External documents** (a standard, an RFC, a design note in a git
repository) are pinned in `$ROOT/spec/sources.json` and fetched with
`npm run spec -- fetch-upstream` (README, "Authored nodes"; section 6.3).

## 4. The first unit, from scratch

**Ask the owner** what the first unit is for, and record their words in a
decision record with status `decided` (README, "Authored nodes"). Prefer a
unit with no dependencies and a contract of a few declarations. Then run a
full generation (`briefs/coordinator.md`, "Full generation of a unit"; read
it and the README completely first). Each step spawns a fresh agent from a
brief, with the placeholders filled in (absolute paths) and a scratch
directory of its own outside the repository.

| Step | Who (brief) | Then run | Done when |
|---|---|---|---|
| 1. Spec | `spec-author.md` | `npm run spec -- status` | no errors; the unit is `missing` (`no gen/<id>/`); commit |
| 2. Code and checks, in parallel, blind | `implementer.md`, `check-writer.md` | `npm run spec -- check <id>` | `check: 1 unit(s), 0 failed`; every disagreement ruled from the spec and recorded as a hole; commit |
| 3. Attack | `adversary-code.md`; `adversary-checks.md`, which runs `npm run spec -- mutate <id>` | | each reviewer reports with evidence |
| 4. Findings | you; `port-tests.md` for accepted tests | `npm run spec -- mutate <id>` again | `verdict: no unclassified survivor and no gap`; commit |
| 5. Repeat 3–4 with fresh reviewers | | | a round finds nothing |
| 6. Adjudication | `adjudication-review.md`, given only the hole ids | | each disagreement settled with the owner |
| 7. Lock | you | `npm run spec -- lock <id>` | `locked gen/<id>/ (… full lock)` with no warning; `status` shows `fresh`; commit |

Survivors are classified with
`npm run spec -- mutate <id> --classify <mutant>=equivalent --note "<why>"`
(or `unpromised`, `gap`; README, "Mutation testing"). To see the lock work,
append a line to a file in `gen/<id>/`: `npm run spec -- check` then fails
with `HAND-EDIT`; restore it with `git checkout`. For a TLA+ unit
(`target: tla`), run `npm run spec -- fetch-tools` once and use
`model-author.md`, `property-writer.md`, `adversary-model.md` (README,
"Targets").

## 5. Changing the spec

A change starts as a node edit, after restating the owner's instruction
and getting it confirmed (section 7). Then:

```sh
npm run spec -- status
npm run spec -- plan <id>
```

Done when `status` shows the unit `stale-body` with the changed requirement
IDs and `plan` gives its verdict, `selective path available` or
`full regeneration required` with reasons. Choose the tier by the README,
"Changing a requirement" (including "When this path does not apply"), and
the coordinator brief:

- **Selective patch.** Run `selective-checks.md` for the tests `plan` lists,
  then `npm run spec -- redfirst <id>` (done when `verdict: captured`). Then
  `selective-code.md` for the code `plan` lists, then
  `npm run spec -- check <id> --allow-unlocked-changes`, then
  `npm run spec -- mutate <id> --changed`, a narrow adversarial pass, and
  `npm run spec -- lock --selective <id>`. Done when `status` shows `fresh`
  with `1 selective patch since full lock`. Do not commit anything under
  `gen/<id>/` before `mutate --changed`: it diffs against `HEAD`.
- **Clarification** (wording changed, behaviour not). Use
  `npm run spec -- lock --clarification <id>`. It refuses if any
  implementation file changed.
- **Blind reimplementation or full regeneration.** Remove the files the tier
  regenerates: the implementation files (coordinator brief, "Blind
  reimplementation", step 3), or all of `gen/<id>/` with
  `git rm -rq gen/<id>`. Do not commit yet. Run the step 2 agents, then
  `npm run spec -- compare <id>`, which compares with the generation in
  `HEAD`. Done when it ends `verdict: clean`. Each difference it reports is
  ruled on as a hole. Then run the adversarial review and `lock <id>`.

After every lock, run `npm run spec -- recheck`. Done when the units that
depend on this one are `fresh` again.

Easy to miss: any edit to `## Contract`, prose included, closes the
selective path, so keep limits and numbers in requirements. The thresholds
count requirements changed since the last full lock: in a four-requirement
node one change warns (25%) and two close the selective path (above 40%);
tune them in `spec/config.json`. Past the limit `redfirst` refuses even a
clarification, but `lock --clarification` does not need it.

## 6. An existing project

The tool has no import mode. This is what works today; *workaround* marks
steps that stand in for a missing feature.

**6.1 What the tool allows.**
- The spec root can be a subdirectory, with hand-written code around it.
- Code outside the spec root may import generated units:
  `import { f } from '../specgraph/gen/<id>/index.ts'`. This works from
  JavaScript (ESM and `require`) under Node 22.18 or later. It also works
  from TypeScript with `allowImportingTsExtensions`, or, to emit JavaScript,
  with `rewriteRelativeImportExtensions`.
- Generated code may **not** import anything outside `gen/`: no file of the
  repository, no npm package, not even type-only imports, and in tests
  neither (`BOUND-1`, `NODEPS-1`). So migrate leaves first. Anything a unit
  needs from the rest of the program must come in through its contract, as a
  parameter or callback typed in the contract.

**6.2 Choose the first unit** with the owner: a leaf module that imports
nothing else from the repository, has a narrow exported surface and tests,
and is deterministic (time and randomness can be passed in).

**6.3 Pin the existing code** (*workaround*: there is no way to cite code in
the same repository other than as a pinned upstream source). Commit, then
write `specgraph/spec/sources.json`:

```json
{ "legacy": { "url": "../../..", "commit": "<full sha of that commit>",
              "use": "this repository before the spec graph: code and tests nodes are derived from" } }
```

```sh
npm run spec -- fetch-upstream
```

Done when it prints `legacy: fetched <sha> into .upstream/legacy/`. Git
resolves the URL from the tool's temporary directory
`<spec root>/.upstream/.<name>.fetch-*`: `../../..` for a spec root one level
down, `../..` at the repository root. This relies on a tool detail but works
in any clone; a remote URL works too once the commit is pushed.

**6.4 Upstream records.** For the module and its tests, write
`spec/upstream/<id>.md` records (README, "Authored nodes"). Get each hash with
`npm run spec -- upstream-hash legacy:src/<file> <first>-<last>`.
Done when `status` reports `upstream records: N (0 changed)`.

**6.5 The node.** Run `spec-author.md` with the upstream records as
`<inputs>`. It may read `.upstream/legacy/`. Sort every behaviour the old code
shows into one of three kinds:
- **pinned** by an existing test or document: a requirement, with a vector
  row per test case. The old tests become vectors; they are not copied into
  `gen/<id>/check/`, where the check writer derives tests from the vectors;
- **not pinned, but a caller could depend on it** (accidental behaviour): a
  requirement backed by a `needs-owner` decision, the old behaviour as the
  working default, the alternatives listed. Never `decided` without the
  owner's words;
- **nothing could reasonably depend on it**: left outside the contract
  (README, "Closed world").

Done when `npm run spec -- holes --owner` lists the new decisions. Show that
list to the owner.

**6.6 Generation 0, for comparison** (*workaround*: `compare` reads the old
generation only from `gen/<id>/` at a git ref). Put the old code there on a
side branch, so the main branch never holds code that `check` rejects:

```sh
git switch -c specgraph-gen0-<id>
mkdir -p specgraph/gen/<id>/check
cp specgraph/.upstream/legacy/src/<file>.js specgraph/gen/<id>/legacy.js
printf "export { <names> } from './legacy.js';\n" > specgraph/gen/<id>/index.ts
sed "s#'../src/<file>.js'#'../index.ts'#" specgraph/.upstream/legacy/test/<file>.test.js > specgraph/gen/<id>/check/legacy.test.ts
git add specgraph/gen/<id> && git commit -m "<id>: generation 0 (old code and tests), for compare only"
git switch -
```

Adapt the paths: the old tests must import `../index.ts`; old TypeScript is
copied as `legacy.ts`.

**6.7 Full generation**, as in section 4. Tell the implementer and the check
writer explicitly that the old module, its tests and `.upstream/` are out of
bounds. Their briefs forbid them, but nothing enforces it. Before the lock:

```sh
npm run spec -- compare <id> --ref specgraph-gen0-<id>
```

Generation 0 has no lock, so every requirement counts as changed
(`all N count as possibly changed`): every difference in cross-check A is
"explained" and every failure in C "expected", and the verdict says `clean`
regardless. Read the lists, not the verdict. The screen shows ten names and
`gen/<id>/compare.json` fifty, so rerun with `--cases 50` to see every
differing case (case names should carry their input). Cross-check B, the old
tests on the new code, is informative: old test names cite no IDs, so each
failure is a `FINDING`. Rule on every difference as a hole
(`found-by: differential`). Done when each has a hole, or A reports
`0 explained, 0 unexplained` and B and C list no failure.

**6.8 Switch callers.** Make the old module a re-export of the unit
(`export { <names> } from '../specgraph/gen/<id>/index.ts';`). Done when the
existing test suite passes unchanged.

**6.9 Retire the old module.** Point imports at `gen/<id>/index.ts`; delete
the old module, and its tests once each case is a vector. Upstream records
still cite the pinned commit. Done when the existing tests pass and `status`
shows `(0 changed)` and `fresh`. Then take the next leaf.

A module that depends on code not yet migrated has no workaround: migrate
that code first, or agree a contract that takes it as a parameter.

## 7. Running it as the coordinator

The tool enforces hashes, gates and checks. These rules it cannot enforce:

- **Restate a terse instruction before acting on it**: the requirement IDs,
  old and new behaviour, an input that tells them apart. Wait for
  confirmation; misread short instructions caused most misapplied changes.
- **Only the owner's words are `decided`**; quote and date them.
- **A subagent's report is neither approval nor verification.** Re-run each
  claimed result (`check`, `mutate`, `compare`) yourself before locking.
- **Label unverified commits** `WIP (unverified)` if anything forces one, and
  pass the last verified commit as `--ref` to `mutate --changed`/`compare`.
- **Keep blind agents apart**: a fresh scratch directory each, outside the
  repository; move a finished agent's out of reach before the next blind
  agent starts; hand files over yourself.
- **Clean up processes**: after each agent, look for leftover `node --test`
  (and `java`) processes; the tool cleans up only its own runs.
- **Absolute claims are the commonest spec defect** ("never", "nothing
  else", "does not depend on"): back them with a property check or list the
  cases. Yours too.
- **Record every ruling as a hole**, dismissals included.
- **Do not take `fresh` as verified.** Section 9 lists the gates that can be
  passed without the evidence they stand for; cover each by hand.
- **Stop and ask the owner** for `needs-owner` decisions that block
  progress, holes of class `decision` or `upstream-gap`, rulings the
  adjudication reviewer disputes, constraint changes, and a tool upgrade that
  changes units' status.

## 8. Without subagents

Without separate agents, the mechanical parts still work (traceability,
locks, hand-edit refusal, `plan`, `redfirst`, `mutate`, `compare`). What is
lost is independence: tests written by whoever wrote the code share its
assumptions, so disagreement no longer exposes ambiguity in the spec; you
review your own work; nobody checks your rulings. To recover part of it:

- Write the checks first, from the node only, and commit them; then write
  the code without touching them.
- Run full mutation testing (`mutate <id>`, no sample); classify every
  survivor in writing.
- Have the owner, or a session the owner starts, read the hole records as
  adjudication reviewer.
- Say in each lock's commit message that the unit had no blind split, so a
  blind regeneration can be scheduled.

If the owner can start separate sessions, one per brief, the method works as
designed, with files handed over between them.

## 9. Limits today

- Targets are TypeScript (`ts`) and TLA+ (`tla`) only. `mutate` and `compare`
  refuse TLA+ units.
- The layout is fixed (`spec/`, `gen/<id>/`, one directory per unit), and
  generated code may import only other units and `node:` built-ins.
- There is no `init` or import command. Sections 3 and 6 are manual.
- Blindness, the choice of tier, the adversarial loop, survivor
  classification and decision statuses are convention, not mechanism
  (README, "Status", lists what is enforced and what is not).
- The thresholds (`warnPatches` 3, `maxPatches` 5, `warnChanged` 25%,
  `maxChanged` 40%) are guesses, not measurements.
- **`fresh` is not proof.** Gaps in the tool's gates, each reproduced in a
  fixture project at this version; until they are closed, the coordinator
  covers them by hand:
  - A unit stays `fresh` when the code of a unit it depends on is regenerated
    under an unchanged node, and `recheck` finds nothing to do. After every
    lock, run `npm run spec -- check` with no unit named, so every unit is
    checked.
  - A test file that exits before its tests run counts as passing. Compare
    the test count `check` prints with the count the check writer reported.
  - A full `lock` accepts hand-edited code when the node is unchanged, and
    `status` still shows `fresh`, with only a note that files differ from the
    lock. Never run a full lock to clear a `HAND-EDIT` failure.
  - `redfirst` evidence is not tied to the test files that produced it, and
    its verdict is `captured` when only some of the changed requirements are.
    Do not touch `check/` between `redfirst` and `lock --selective`, and read
    the `not captured by any failing test` line.
  - A symlink under `gen/<id>/` is not hashed or checked. Allow none.
- Cost as reported by one agent harness on one project of five units (not
  billed cost; coordinator excluded): 76 delegated runs, about 17.3 million
  tokens by plain sum (resumed runs count twice). Per run: a node 170–400k
  tokens, an implementation 140–210k, checks 200–390k, an adversarial review
  160–280k; one small selective patch about 370k in all. A full mutation run
  took 30–60 minutes per unit; some check writers ran over two hours.

## 10. Where to read more

| To | Read |
|---|---|
| understand the method; roles and blindness | README, top through "Changing a requirement"; `briefs/README.md` |
| run the method | `briefs/coordinator.md` |
| write or revise a node | README, "Behaviour node format", "Closed world"; `briefs/spec-author.md`, `briefs/spec-reviser.md` |
| record a decision, an upstream document, a finding | README, "Authored nodes", "Holes" |
| generate code and tests | README, "Generated unit layout", "Traceability"; `briefs/implementer.md`, `briefs/check-writer.md` |
| review adversarially | README, "Adversarial review", "Mutation testing"; `briefs/adversary-code.md`, `briefs/adversary-checks.md`, `briefs/port-tests.md`, `briefs/adjudication-review.md` |
| change a requirement | README, "Changing a requirement"; `briefs/selective-checks.md`, `briefs/selective-code.md` |
| compare generations | README, "Comparing generations" |
| model behaviour in TLA+ | README, "Targets"; `briefs/model-author.md`, `briefs/property-writer.md`, `briefs/adversary-model.md` |
| look up a command; know what is enforced | README, "Commands", "Status" |
| choose constraints | `constraints/*.md` |

Every file is served raw under `{{SITE_URL}}workflow/`, for example
`{{SITE_URL}}workflow/briefs/coordinator.md`.
