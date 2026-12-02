# Spec-graph driven development

A workflow for building software in which **the spec is the source and the
only documentation**: a linked graph of spec items (requirements, grouped in
behaviour nodes; constraints; decisions; upstream records; holes), each with
an id, joined by typed links, with links from every requirement to the code
and tests that realise it. The spec is what people edit. Code and its checks
are downstream of it: generated from the spec by agents, checked mechanically,
attacked by other agents, and kept. When the spec changes, the code takes the
smallest change the spec change allows ("Changing a requirement"); it is
thrown away and regenerated only when the spec has diverged from it too far
for that.

It addresses two problems:

- **Documentation drifts from code.** Here there is no separate documentation
  to drift: the spec is what the code is built from, every line of code and
  every test names the requirement it exists for, and a tool refuses to accept
  code that no longer matches the spec it was locked against.
- **Being stuck on an existing implementation.** When code is the source,
  its accidents become its contract and changing direction means editing
  history. Here any unit can be rebuilt from the spec at any time; that the
  rebuild passes the checks is the proof the spec pins the behaviour.

A unit is TypeScript by default. A unit can instead be a TLA+ model of
behaviour, checked with the TLC model checker (its node says `target: tla`;
"Targets", below): one spec graph then drives the code and a model of the
same behaviour, linked only through the spec.

This directory holds the method (this file), the guide to writing spec text
(`WRITING-SPECS.md`: how to word nodes, decisions, upstream records and
holes), a library of constraints (`constraints/`), briefs for the agent roles
(`briefs/`) and the tooling (`tools/`). It refers to no particular project.
Every id, requirement ID and file name in the examples below is
**illustrative**, taken from an invented small project with a `pricing`
unit (computes an order's total from its lines, discounts and tax) and an
`invoice` unit that depends on it.

**Rule: code is never fixed by hand.** If behaviour is wrong, either

- the generated code violates the spec — a check fails — so regenerate it; or
- the code satisfies the spec and is still wrong — so the spec is wrong or
  silent; change the spec, then regenerate.

Regenerating means the cheapest tier of "Changing a requirement" that the
change allows: only the code that cites a changed requirement, as long as the
spec has not diverged too far from the code for that.

## Project layout

A project that uses the workflow has this layout under its root:

```
package.json            "type": "module"; scripts that call the tools (below)
tsconfig.json           strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes,
                        erasableSyntaxOnly; includes gen/
spec/nodes/<id>.md      behaviour nodes, one per unit
spec/constraints/<id>.md
                        constraint nodes (copied from this library, or the project's own)
spec/decisions/<id>.md  decision records
spec/upstream/<id>.md   upstream records: one section of a pinned external document
spec/sources.json       the pinned upstream repositories (url, commit, use)
spec/config.json        optional: overrides of the tool's thresholds
spec/holes/<id>.md      findings; spec/holes/evidence/<unit>/ holds their test files
gen/<id>/index.ts       the generated unit: exactly the node's contract
gen/<id>/*.ts           its internals
gen/<id>/check/*.test.ts
                        its checks; adv-*.test.ts are gap-closing tests from adversaries
gen/<id>/check/compare.ts
                        the cases that compare one generation of the unit with another
gen/<id>/*.tla          a unit with target: tla instead: the model (see "Targets")
gen/<id>/check/*.tla, gen/<id>/check/*.cfg
                        its property modules and TLC configurations
gen/<id>/traces/        written by the tool for a tla unit: counterexample traces and their diagrams
gen/<id>/lock.json      written by the tool
gen/<id>/redfirst.json  written by the tool during a selective change: the red-first evidence
gen/<id>/mutation.json  written by the tool: the outcomes of mutation testing and the survivors' classes
gen/<id>/compare.json   written by the tool: the comparison with the previous generation
.upstream/<name>/       not committed: clones of the pinned sources, written by
                        fetch-upstream, so the tool can verify upstream hashes
.tools/                 not committed: the pinned TLA+ tools, written by fetch-tools
                        (only a project with tla units needs them)
```

## Adopting the workflow

`ADOPTING.md` is the step-by-step procedure, for a new repository or an existing one; what follows is the short form.

1. Create the layout above. Copy the constraints the project wants from
   `workflow/constraints/` into its `spec/constraints/`; adjust a constraint's
   `scope` if it should not apply to every unit. Requirement IDs of the
   library constraints are what the tool mechanises, so keep them. Which
   constraints a project takes is the owner's choice: the library was
   written for a dependency-free library that reads untrusted input
   (`constraints/*.md` say what each costs; `ADOPTING.md`, section 3).
2. Add package scripts that call the tools with `--root` pointing at the
   spec root, for example (run from the repository root, with the tool in
   `workflow/` and the spec root at the repository root; `ADOPTING.md`,
   section 3, sets up one `spec` script that does the same for every
   command):

   ```json
   "spec:status":   "node workflow/tools/specgraph.ts --root . status",
   "spec:lock":     "node workflow/tools/specgraph.ts --root . lock",
   "spec:plan":     "node workflow/tools/specgraph.ts --root . plan",
   "spec:redfirst": "node workflow/tools/specgraph.ts --root . redfirst",
   "spec:recheck":  "node workflow/tools/specgraph.ts --root . recheck",
   "spec:mutate":   "node workflow/tools/specgraph.ts --root . mutate",
   "spec:compare":  "node workflow/tools/specgraph.ts --root . compare",
   "spec:trace":    "node workflow/tools/specgraph.ts --root . trace",
   "spec:impact":   "node workflow/tools/specgraph.ts --root . impact",
   "spec:holes":    "node workflow/tools/specgraph.ts --root . holes",
   "spec:fetch":    "node workflow/tools/specgraph.ts --root . fetch-upstream",
   "spec:fetch-tools": "node workflow/tools/specgraph.ts --root . fetch-tools",
   "spec:diagram":  "node workflow/tools/specgraph.ts --root . diagram",
   "check":         "node workflow/tools/specgraph.ts --root . check",
   "spec:graph":    "node workflow/tools/specgraph-svg.ts --root .",
   "spec:explorer": "node workflow/tools/specgraph-explorer.ts --root ."
   ```

3. If the spec is derived from external documents, list their repositories
   with pinned commits in `spec/sources.json` ("Authored nodes") and run
   `fetch-upstream`.
4. Write the first behaviour node (`briefs/spec-author.md`, worded by
   `WRITING-SPECS.md`) and run a full generation of it (below).

The tools need Node 22.18 or later (they run as TypeScript through type
stripping) and the `typescript` package (compiler API) available to them;
`fetch-upstream` and `compare` also need `git`, and `compare` needs the
project to be inside a git repository, since the previous generation of a
unit is read from its history. A project with tla units also needs a Java
runtime (11 or later) and runs `fetch-tools` once, which downloads the pinned
TLA+ tools into `.tools/` (git-ignored); without them, `check` and `lock` of a
tla unit fail with a message naming `fetch-tools`, and ts units are
unaffected.

## Roles

| Role | Does | Brief |
|---|---|---|
| **Owner** | A human. Makes the decisions between legitimate alternatives; rules on `needs-owner` decisions, on holes of class `decision` and `upstream-gap`, and on rulings the adjudication reviewer disputes. | — |
| **Coordinator** | The session that runs the workflow: spawns the other roles, adjudicates findings from the spec and records every ruling as a hole, runs the tool, locks, commits. | `coordinator.md` |
| **Spec author / reviser** | Writes or revises a behaviour node from the authored inputs. | `spec-author.md`, `spec-reviser.md` |
| **Implementer** | Writes `gen/<id>/*.ts` from the spec alone; never reads the checks. | `implementer.md`, `selective-code.md` |
| **Check writer** | Writes `gen/<id>/check/` from the spec alone; never reads the implementation. | `check-writer.md`, `selective-checks.md`, `port-tests.md` |
| **Model author** | For a tla unit: writes the model `gen/<id>/*.tla` from the spec alone; never reads the properties. | `model-author.md` |
| **Property writer** | For a tla unit: writes the property modules and TLC configurations in `gen/<id>/check/` from the spec alone; reads the model only as far as the node's `## Contract` fixes it. | `property-writer.md` |
| **Adversarial reviewers** | Read everything, write nothing in the project but the evidence the tool writes for them; one attacks the code, one attacks the checks with `mutate`; for a tla unit, one attacks the model and its properties (vacuity, bounds, guards). | `adversary-code.md`, `adversary-checks.md`, `adversary-model.md` |
| **Adjudication reviewer** | A fresh agent that took no part in generating or reviewing the unit; before the lock, reads the coordinator's rulings against the node and reports those it disagrees with. | `adjudication-review.md` |

`briefs/README.md` lists the briefs and when each is used. The blindness rules
are the point of the roles: implementer and check writer each see only the
spec, so a disagreement between them exposes a spec ambiguity instead of a
shared assumption; no agent reads another agent's scratch directory.

The lock is mechanical: the tool decides whether a unit may be locked, so it
does not matter who runs it. Independence is required of **adjudication**
instead. The coordinator decides which findings count, and a coordinator that
is wrong in a consistent direction would otherwise go unnoticed; so every
ruling is written down and read by an agent that did not make it.

## Graph

Two kinds of node.

**Behaviour nodes** (`spec/nodes/<id>.md`) say what a unit does. Each owns
exactly one directory, `gen/<id>/`. A node may use other nodes only through
their *contract*, and only those listed in `depends`. Each has a *target*,
what its unit is written in: `ts` (the default) or `tla` ("Targets"). A tla
unit depends on tla units only, and a ts unit never on a tla unit: code and a
model of it are linked through the spec, never through each other.

**Constraint nodes** (`spec/constraints/<id>.md`) say what must be true of
code. They own no code. Each has a `scope` (`all`, or a list of node ids), the
`targets` whose units it applies to (default `[ts]`; `[tla]`, or `[ts, tla]`)
and a mechanical check.

Invalidation:

| Change | Status | What regenerates |
|---|---|---|
| A node's body (requirements, vectors, decisions, introduction) | `stale-body` | that node's unit, in one of the three tiers of "Changing a requirement" |
| A node's `## Open questions` section | — | nothing (it is not normative) |
| A node's `## Contract` section | `stale-body`, and `stale-dep` for every dependant | that unit, fully; each dependant is rechecked and regenerated only if its check fails |
| A dependency's node, its `## Contract` section unchanged | `recheck` for every dependant | nothing, unless the dependant's check fails: then its node is revised or its code regenerated |
| A constraint added, changed or removed | `recheck` for every in-scope locked unit | only the files that fail the constraint's check or the tests |

A unit in `recheck` is otherwise fresh: `missing`, `stale-body` and
`stale-dep` take precedence, and the status detail names the constraints that
changed and the dependencies that changed without changing their contract
("dependency pricing changed without changing its contract: re-run this
unit's checks"). `recheck [unit...]` runs the unit's constraint checks and
tests. If all pass, it rewrites only the constraint and dependency hashes in
`lock.json`; the node and file hashes are untouched. It refuses, changing
nothing, if the unit is not otherwise fresh, if its files differ from the
lock, or if anything fails; on failure it prints the failing constraint
requirement IDs with file:line and the failing tests, and those files are
what gets regenerated (`briefs/selective-code.md`, then `mutate --changed`
and `lock --selective`, which for a unit whose node is unchanged needs the
failing recheck's record: on failure `recheck` writes `gen/<id>/recheck.json`,
the failing tests and constraint findings with the hashes of the node and the
checks it ran, and that is its red-first evidence; a recheck that passes
leaves nothing to patch). So a
loosened or removed constraint costs one `recheck` and no regeneration; a
tightened one regenerates only what fails. Nobody edits code by hand.

A **contract change** regenerates the changed unit fully (the contract hash
changed, so the selective path is closed to it) and leaves each dependant
`stale-dep`. A dependant's own node has not changed, so it is not regenerated
on principle: once the changed unit is locked, `recheck` runs the dependant's
full check, which type-checks it against the new contract and runs its tests.
If that passes, `recheck` rewrites only the dependency hashes (and
the constraint hashes, if those changed too) in its `lock.json`; if it fails,
it prints what failed, leaves the lock, and the dependant is regenerated.
`recheck` refuses a `stale-dep` unit while any of its dependencies is not
`fresh`: lock the dependency first.

A **behaviour change behind an unchanged contract** — a requirement of
`pricing` rewritten, a selective patch, a clarification — leaves the types
dependants compile against as they were, but not necessarily what their tests
see. So `lock.json` records, for each dependency, its node hash beside its
contract hash: the node hash the dependency's own lock records, the node its
code was built from. A dependant whose recorded contract hashes all match but
a recorded node hash does not is in `recheck`, naming the dependency.
`recheck` runs its full check against the dependency as it now is, and waits,
like a `stale-dep` unit, until that dependency is fresh. If it passes, only
the dependency hashes (and the constraint hashes, if those changed too) are
rewritten. If it fails, it prints the failing tests and leaves the lock, and
one of two things follows: the dependant's node assumed the old behaviour, so
its node is revised (it is then `stale-body` and takes one of the three tiers
of "Changing a requirement"), or the node still holds and the code is wrong
for the dependency's new behaviour, so the files that fail are regenerated
and locked with `lock --selective`, the failing recheck being the red-first
evidence. A unit locked while a dependency's edit is not yet locked records
that dependency at its locked node hash, so it stays in `recheck` until the
dependency is locked and the unit is rechecked against it. A lock written before node hashes were recorded
holds the contract hash alone; it is treated as matching, and the next lock
or `recheck` of the unit writes the node hash. Every lock form of a unit ends
by listing the dependants now in `recheck` (or `stale-dep`) because of it,
with the `recheck` command to run, and then runs the checks of every locked
unit that depends on it, directly or transitively: a unit's code can change
under an unchanged node and contract (regenerated for a code fault), which no
hash a dependant records shows. The lock is written either way; when a
dependant's check fails, the lock exits 1 and names it, and the dependant is
handled like one whose recheck failed.

A unit whose node, dependencies and constraints are all unchanged since its
lock but whose files differ from it (implementation or check files) is
`drift`, not `fresh`: a hand edit, or code regenerated and not yet locked.
`missing`, `stale-body`, `stale-dep` and `recheck` take precedence over it, with
the differing files as a note. A full `lock` of a unit whose node is unchanged
since its lock refuses while files differ from that lock, unless it is told
the files were regenerated: `lock --regenerated "<reason>" <id>` records the
reason in the lock as `regenerated` and resets the generation like any full
lock.

With no arguments `recheck` takes every unit in `recheck` and every
`stale-dep` unit, in build order, passing over (and naming) those whose
recheck a dependency caused while that dependency is not fresh; a dependency
rechecked earlier in the same run counts as fresh for its dependants, so a
chain settles in one run.

## Changing a requirement

The table above is the coarse rule: any edit to a node's normative text marks
the whole unit `stale-body`. The change is then made in one of three tiers,
from the cheapest to the most thorough. Code is kept by default: the cheapest
tier that applies is taken, and the code is replaced whole only when the
change or the drift since the last full lock rules the cheaper tiers out (how
to word an edit so that they stay open: `WRITING-SPECS.md`, section 9).

| Tier | Code | Checks | Evidence | Lock |
|---|---|---|---|---|
| **Selective patch** | only the files citing the changed requirements, rewritten by an implementer who sees them | only the checks citing the changed requirements | red-first: the new checks fail on the old code (`redfirst`); mutation of the changed lines: they reject near-misses of the new code (`mutate --changed`) | `lock --selective` (a patch) |
| **Blind reimplementation** | all of it, from the spec alone, by an implementer who never sees the old code | only the checks for the changed requirements; the rest stand | the comparison with the old generation (`compare`) | `lock`: no old code survives, so the patch counter returns to 0 |
| **Full regeneration** | all of it | all of them | the comparison with the old generation (`compare`) | `lock` |

Which tier:

- **selective patch** when `plan` says "selective path available" and no item
  of "When this path does not apply" (below) holds;
- **blind reimplementation** when the code should not be patched but the
  checks of the unchanged requirements can stand: the patch counter or the
  changed fraction is past its threshold, the change is a property over all
  inputs, a resource bound or a removal of behaviour, or the unit is past a
  warning threshold; and the `## Contract` section is unchanged and the lock has
  per-requirement hashes, so that `plan` can name the checks to regenerate;
- **full regeneration** when the `## Contract` section changed, the lock is
  an old lock, the checks themselves are in question (most requirements
  changed, mutation testing found the suite weak, `adv-` tests wait to be
  promoted into the node), or the unit has never been generated.

The two tiers that regenerate all the code end with a comparison of the new
generation with the old one ("Comparing generations", below); the rest of
this section is the selective patch. It regenerates only the checks and the
code that cite the changed requirements. The tool tells which requirements
changed, gates the path on red-first evidence and on the mutation of the
changed lines, and caps how far a unit may drift from its last full
generation.

**What the lock records.** Beside the node hash, `lock.json` records a hash of
each requirement's text (from its bold ID to the next requirement bullet or
heading) and of three sections: `contract` (the `## Contract` section, the
hash dependants record), `vectors` (the `## Vectors` section) and `other`
(everything else that is normative: frontmatter, title and introduction,
`## Decisions`, text in `## Requirements` outside the bullets). Requirement,
`vectors` and `other` hashes ignore trailing whitespace and runs of blank
lines; `## Open questions` is outside every hash. So `status` can say, for a
`stale-body` unit, which requirement IDs changed, were added or removed, and
which sections changed. A lock without `requirements` and `sections` (an old
lock) reads as `fresh` while its node hash matches; once the node changes,
what changed is unknown and the unit can only be fully regenerated. A full
lock always writes both.

Every edit to a requirement is first declared as one of:

- **clarification**: the text changes, the promised behaviour does not;
- **behaviour change**: some input now has a different promised outcome. The
  edit must come with at least one vector that tells old from new (the same
  rule as for resolving a hole).

Then:

1. **`plan <unit>`.** It prints the changed, added and removed requirement
   IDs; the tests whose names cite them ("checks to regenerate", file:line
   and name); the `// req:` locations citing them ("code to re-check");
   whether vector data must be re-extracted (the `## Vectors` section
   changed); and a verdict. **Selective path available**, or **full
   regeneration required**, with every reason that applies: the `## Contract`
   section changed (and then which dependants to recheck after the lock); the
   lock is an old lock; the patch counter is at `maxPatches`; the cumulative
   changed fraction (below) exceeds `maxChanged`. A change to `other` text
   alone is not a reason: it is a clarification. On a full verdict, run a full
   generation and stop here.
2. **Regenerate the checks** for the changed requirements only: the tests
   `plan` lists, any reference-model rule or generator in the check helpers
   that encodes the old rule, and new tests for added IDs. The check writer
   sees the spec and the existing checks, never the implementation, and stops
   once the checks are written (`briefs/selective-checks.md`).
3. **`redfirst <unit>`** runs the regenerated checks against the existing,
   old code. It refuses unless the unit is `stale-body` with a lock that has
   per-requirement hashes, every implementation file (all of `gen/<unit>/`
   outside `check/`, except the records) is byte-identical to the lock, and
   the `## Contract` section is unchanged. Past `maxPatches` or `maxChanged`
   it still runs, saying that the selective path is closed: its record is then
   evidence for `lock --clarification` only. It records the check files it
   ran, by hash: the lock that follows requires the same ones. Each
   failing test is classified. It is an **assertion failure** when what failed
   is a node `AssertionError` (code `ERR_ASSERTION`): the test itself, or, for
   a test that failed through its subtests, every failing subtest. Anything
   else is **errored**: another thrown error (a helper that throws before the
   unit is reached), a timeout, a cancelled subtest, a failing hook, a check
   file that does not load. Only an assertion failure shows that the old code
   gave the wrong answer; an errored test may show only that the check is
   broken. It writes the evidence to `gen/<unit>/redfirst.json` and prints the
   failing tests, the errored ones under a heading of their own with the first
   line of their error, and a verdict, the first row that applies:

   | Verdict | Meaning | Next |
   |---|---|---|
   | **errored checks** | a test failed without reaching an assertion | the check itself may be broken; fix or explain before proceeding: have the check fixed and rerun `redfirst`, or, where the old code makes a correct test throw, `redfirst <unit> --accept-errored "<reason>"` |
   | **unrelated failures** | an assertion failure cites none of the changed IDs | the regenerated checks broke something, or the old code was already wrong; do not proceed selectively until it is explained |
   | **captured** | every changed ID is cited by an assertion failure, or has a recorded reason (`--uncaptured`) | step 4 |
   | **partly captured** | some changed IDs are captured, others neither captured nor given a reason | get a distinguishing test written for the others and rerun; where one needs none (only reworded), `redfirst <unit> --uncaptured <ID>="<reason>"` |
   | **not captured** | no test fails | a clarification: `lock --clarification <unit>` (step 7); a behaviour change: the checks did not capture it, so get a distinguishing test written, or regenerate the whole unit |

   Errored checks come first: while a check may be broken, neither a capture
   nor an unrelated failure can be read from the run. `--accept-errored
   "<reason>"` runs the checks again and counts the errored tests as failing
   (toward captured and unrelated failures alike), recording the reason in
   `redfirst.json`; `lock --selective` prints it, with the accepted tests,
   before it writes the lock. It is for the legitimate case only: the old
   code returns something the test rejects by throwing before its assertion,
   and the reason says why. A declared clarification that comes out captured
   was a behaviour change after all, or the code was already wrong: treat it
   as a behaviour change. `--uncaptured <ID>="<reason>"` (repeatable)
   records why a changed requirement needs no failing test; the reason is
   recorded in `redfirst.json` and printed by `lock --selective`, like an
   accepted error, and the tool does not judge it.
4. **Regenerate only the code that cites the captured requirements**
   (`// req:` comments; `plan` lists them). The implementer sees the spec,
   the existing implementation files, and the names of the failing tests from
   `redfirst.json`, with their expected-versus-actual output on request, never
   test source; it is responsible for the whole file it rewrites
   (`briefs/selective-code.md`).
5. **Run the whole unit's suite.** All green, including everything unrelated
   to the change.
6. **`mutate <unit> --changed`** runs every mechanical mutant (no sample)
   whose replaced text touches a line of an implementation file that differs
   from the commit holding the previous locked generation (`--ref`, default
   `HEAD`; so the patch is not committed before its lock), plus any
   `--extra` mutants. Red-first showed that the new checks reject the old
   code; this shows that they reject near-misses of the new code, which a
   patch written against a handful of failing test names can pass with room
   to spare. Every survivor on the changed lines is classified, by the
   coordinator or by a fresh check adversary, never by the agent that wrote
   the patch; a `gap` gets a killing test, ported as an `adv-` file, and the
   run is repeated (the check hash changed). An added `adv-*.test.ts` file is
   the one change of the check files the red-first record allows.
7. **A narrow adversarial pass** aimed at the changed requirements (code and
   checks), the adjudication review of its rulings, then the lock:
   `lock --selective <unit>` after a captured change, `lock --clarification
   <unit>` after a clarification (no code changed, so no step 6; the
   not-captured `redfirst.json` of step 3 is its evidence).

The lock forms:

| Form | When | Code changed? | `patches` | `changed` |
|---|---|---|---|---|
| `lock` | after a blind reimplementation or a full regeneration | all of it | reset to 0 | reset to `[]` |
| `lock --regenerated "<reason>"` | the node unchanged, the code regenerated (a code fault) or tests added | all of it, or the files regenerated | reset to 0 | reset to `[]` |
| `lock --selective` | behaviour change captured red-first | only what failed | + 1 | grows |
| `lock --clarification` | text changed, behaviour did not | none | same | same |
| `recheck` | a constraint changed, or a dependency (its contract, or its node behind an unchanged contract) | none | same | same |

`lock --selective` refuses unless there is a `redfirst.json` recorded for the
node as it now stands whose verdict was captured (errored checks, unrelated
failures, partly captured and not captured are refused alike), the check
files are the ones that run recorded (only `adv-*.test.ts` files may have been
added), an implementation file differs from the lock (a patch is a change of
the code), the `## Contract` section is
unchanged since the lock, the cumulative changed fraction does not exceed
`maxChanged`, the patch count would not exceed `maxPatches`, the mutation of
the changed lines is complete, and the full check passes. The mutation is
complete when `mutation.json` is current for the implementation and the
checks as they stand, carries the changed set of a `mutate --changed` run
taken against a commit whose implementation files are the ones `lock.json`
records, gives every mutant of that set an outcome, and none of them is a
survivor left unclassified or classed `gap`, and not every one of its mutants
is invalid (a set whose every mutant fails to load tests nothing); the refusal
says which of these fails and the command to run. When lines changed but no
mutation operator touches them, the set is empty: the lock says so and warns.
Where every other lock form only warns about
mutation evidence, this one refuses: a patch is the cheapest tier, and the
mutation of the lines it touched is what stands in for the full adversarial
review it skips. Before writing the lock it prints the classified survivors
of the changed set (id, file:line, original → replacement, class, note),
or that all of the changed-line mutants were killed, so that the rulings are
in the record of the lock. It warns, without refusing, when an
implementation file changed that cites none of the changed IDs, and lists
those files. It writes the new lock with `generation.patches` one higher and
the changed IDs added to `generation.changed`, and deletes `redfirst.json`
(every lock form deletes it: the evidence belongs to the change the lock
concludes); `mutation.json` stays.
For a unit whose node is unchanged it needs, instead of `redfirst.json`, the
`recheck.json` of a failing recheck (after a constraint change or a
dependency's change), recorded for the node and the check files as they
stand: the failing recheck is the red-first evidence.
`lock --clarification` refuses unless the unit is `stale-body` with a lock
that has per-requirement hashes, the `## Contract` section is unchanged,
every implementation file is byte-identical to the lock (check files may have
changed), a `redfirst.json` recorded for the node and the check files as they
stand has the verdict not captured, and the full check passes; it leaves
`generation` as it was, since a clarification is not a patch.

**Thresholds.** `generation.patches` counts the selective patches since the
last full lock; `status` shows a non-zero count in the unit's detail and warns
at or above `warnPatches` (default 3), and a selective path is closed beyond
`maxPatches` (5). `generation.changed` is the set of requirement IDs the
selective patches since the last full lock changed, added or removed. The
**cumulative changed fraction** is the size of that set united with the IDs
changed now, divided by the number of requirements in the node now: `status`
and `plan` warn at or above `warnChanged` (0.25), where rebuilding the code
(a blind reimplementation) is advised, and above `maxChanged` (0.40) the selective path is closed. A
project overrides any threshold in `spec/config.json`, for example
`{ "selective": { "maxPatches": 4 } }`; an unknown key or an out-of-range
value is a graph error.

**When this path does not apply**, take one of the other two tiers and run
the full adversarial review. The tool closes the path itself for the first
three; the rest are judged by the coordinator before step 2:

- the `## Contract` section changes (dependants are rechecked regardless);
- the unit is at `maxPatches`, or the cumulative changed fraction is above
  `maxChanged`;
- the lock is an old lock, without per-requirement hashes;
- the requirement is a property over all inputs (round trip, split
  independence, "nothing else is thrown"): a finite test can pass on code that
  violates it;
- the requirement is a resource bound (time, memory);
- the change removes behaviour, so that old tests may all still pass;
- the unit is past `warnPatches` or `warnChanged`, with a rebuild of its code
  due anyway. Code that survives many edits accumulates history; a clean rebuild
  from the spec is the remedy, and that it still passes is the proof the spec
  pins the behaviour.

Passing checks only prove what the checks cover (on the project the method
was developed with, mutation testing of fully green suites found real gaps
every time it was run), so steps 6 and 7 are not optional; the tool enforces
step 6.

For a tla unit the tiers are the same, with two differences while `mutate`
and `compare` do not support models: a selective patch skips step 6 (the
lock says so), and its narrow adversarial pass is the model adversary's
(`briefs/adversary-model.md`), aimed at the changed requirements; a blind
reimplementation or a full regeneration has no comparison with the old
generation, so the full adversarial review carries that weight.

An illustrative case: a blind check for `PRICE-TAX-3` disagrees with the
code; the owner rules on the reading; the node's text is clarified with a
vector that tells the readings apart. `plan pricing` lists `PRICE-TAX-3`
as changed, two tests and one code location citing it, and "selective path
available". The `PRICE-TAX-3` tests are regenerated; `redfirst pricing`
reports them failing on the old code: captured. The one file of `pricing`
carrying `// req: PRICE-TAX-3` is regenerated; the whole suite passes;
`mutate pricing --changed` runs the 14 mutants on the lines the patch
changed: 13 are killed, and the coordinator classes the survivor, a `<=`
where `<` cannot differ for the amounts the code reaches, as equivalent; a
narrow adversarial pass on `PRICE-TAX-3` finds nothing, the adjudication
reviewer agrees with the rulings, and `lock --selective pricing` prints
that classification, takes the patch counter from 0 to 1 and
`generation.changed` to `[PRICE-TAX-3]`, and ends by listing `invoice`, now in
`recheck` because `pricing` changed behind its unchanged contract;
`recheck invoice` passes, and only its dependency hashes change. Had
the owner only reworded `PRICE-TAX-3`, `redfirst` would have found nothing
failing and `lock --clarification pricing` would have left both alone
(`invoice` would still be rechecked once: a clarification changes the node).

## Comparing generations

A blind reimplementation or a full regeneration replaces all of a unit's
code. The old generation is still at hand: the unit's files as of the last
commit. `compare <unit>` runs the two generations against each other to show
that the difference in behaviour is exactly the difference in the spec. It
compares the generation committed at a git ref (`--ref`, default `HEAD`)
with the working tree, materialising the old one with git into a temporary
directory; both run against the working tree's versions of the units they
depend on.

**Changed requirements** are the IDs whose text differs between the old
generation's `lock.json` and the node now, added and removed IDs included.
When the old lock is an old lock (no per-requirement hashes), every
requirement counts as possibly changed, and the report says so.

Three cross-checks:

| Cross-check | Runs | A failure |
|---|---|---|
| **A. behaviour** | every case of the new generation's `check/compare.ts` against each generation, each in its own process, comparing canonical outcomes | a case whose outcome differs is **explained** when one of the requirement IDs it names changed, **unexplained** otherwise: the behaviour changed where the spec did not |
| **B. old checks on new code** | the old generation's tests against the new implementation | a failing test whose name cites only unchanged IDs is a **finding**: the new code broke something that was pinned. Failures citing a changed ID are expected and listed apart |
| **C. new checks on old code** | the new tests against the old implementation | a failing test citing only unchanged IDs is a **finding**: the new suite asserts something the spec did not promise, or the old code had a fault nobody caught. Failures citing a changed ID are expected: they are the red-first signal |

The cases come from `gen/<unit>/check/compare.ts`, written by the check
writer from the spec alone:

```ts
import type * as Unit from '../index.ts';
export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown; }
export function cases(seed: number, count: number): Iterable<CompareCase>;
export function bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }>; // optional
```

`ids` are the requirement IDs a case exercises; `cases` must depend on its
arguments only (`--seed`, default 1; `--cases`, default 2000), since the same
cases are run against both generations. An outcome is what `run` returns, or
what it throws, serialised canonically: primitives as themselves, with
`undefined`, `-0`, `NaN`, infinities and `bigint`s tagged; a symbol by its
registry key, or its description; typed arrays and buffers by their bytes;
arrays element by element; plain objects by sorted keys; a thrown value as
its constructor name and its `code`; anything else by a tagged description.
Without a `check/compare.ts`, cross-check A is skipped with a note, and B and
C still run.

**Bench.** When `check/compare.ts` exports `bench`, each item runs at each
size in both generations, alone: CPU time (`process.cpuUsage`), the minimum
of 5 runs after a warm-up. A new generation more than twice as slow as the
old at the largest size gets a slowdown note in the report, never a failure:
resource bounds are the checks' business.

The verdict is **clean** (no unexplained difference, no B or C finding) or
**differences to rule on**, with the counts; only clean exits 0. A first
generation (no implementation at the ref) has nothing to compare. Every
unexplained difference and every B or C finding becomes a hole record
(`found-by: differential`): either the behaviour is pinned, with a new
requirement and a vector that tells the readings apart, or it is declared
outside the contract. A C finding that is an old fault nobody caught is a
resolved `code-fault`: the new generation is the remedy.

**Whole units are selected, never merged.** After the rulings the new
generation is kept as a whole. If the rulings find it wrong, it is
regenerated; it is never repaired by taking files, or behaviour, from the old
one. The old generation stays in git history, and `compare --ref <commit>`
compares against it again at any time. A full `lock` warns when the unit
replaces a committed generation and there is no `compare.json` for the node
and implementation as they stand.

An illustrative case: `pricing` has taken three selective patches and
`PRICE-TAX-3` changes again. `plan` would allow a fourth, but the change is a
property over all inputs, so the coordinator takes a blind reimplementation:
the `PRICE-TAX-3` checks are regenerated, the implementation files are
removed and written afresh by an implementer who sees only the spec, and the
whole suite passes. `compare pricing` reports 2000 cases, 1987 the same, 12
explained (all naming `PRICE-TAX-3`) and one unexplained: an order with no
lines now totals `0` where it threw before, and the
node says nothing about it. B and C each report one expected failure (the
old and the new `PRICE-TAX-3` tests) and no finding. The owner pins the
empty-order case in `PRICE-TOTAL-4` with a vector; once the checks carry it,
`compare` is clean and `lock pricing` takes the patch counter back to 0.

## Closed world

Requirements must be precise enough that two independent implementations agree
on every behaviour the node promises. **Closed world**, the method's default:
what a node's Contract and Requirements do not state is outside the contract;
callers must not depend on it and checks must not assert it. This covers the
incidental shape of what a unit returns (where an error's fields live,
prototypes, key order beyond what a caller needs) and how a unit reads its
arguments (receivers, overridden methods, objects that only imitate a declared
type). Arguments are assumed to be genuine values of their declared types —
every value of those types. A node says "outside the contract" explicitly only
where a reader would otherwise assume a promise.

**Open world.** A unit whose callers are not trusted code — anything
reachable by untrusted code: plugins, scripts loaded at run time, other
tenants' code — says `world: open` in its
frontmatter, backed by a decision record whose `affects` names that node. For
such a unit, how arguments are read (which properties, how often, what an
imitation object or a hostile getter gets) and the shape of what is returned
are in scope: the node states them as requirements, checks assert them, and
adversaries may report them as findings. Everything else about the unit is as
in a closed world. The tool validates the value and reports it; what it means
is carried by the briefs.

## Authored nodes

Behaviour nodes are derived text: an agent wrote them from the inputs below.
The inputs are **authored nodes**. They are the only places a human decision
or an external fact enters the graph, and each carries `affects` edges to what
was derived from it. `impact <id>` follows those edges. Authored nodes are
validated but never hashed into a lock: they are not normative for code.

**Decision** (`spec/decisions/<id>.md`) — one choice between legitimate
alternatives.

```
---
id: tax-rounding
kind: decision
status: decided        # who may change the choice:
                       # decided:     settled by the owner, directly or by a rule the owner
                       #              stated (a decided record of its own); only the owner
                       #              changes it
                       # convention:  chosen by an agent; internal shape or style, no effect on
                       #              compatibility with other programs (clients, other
                       #              implementations) or with stored data, no credible
                       #              alternative; an agent may change it.
                       # needs-owner: chosen by an agent as a working default, but it departs from
                       #              or goes beyond an upstream source, affects compatibility
                       #              with other programs or stored data, is security-relevant,
                       #              or sets a limit reachable by untrusted input. Stands until
                       #              the owner rules.
                       # open:        no working choice yet
affects: [PRICE-TAX-3, INVOICE-LINE-2]   # requirement IDs; a bare node id means the whole node
sources: [upstream:taxguide-rounding]
---
# Title             (the choice, as a sentence about behaviour)
## Decision          (the behaviour chosen, in full, and the reason as consequences)
## Alternatives      (each with what would change)
```

A record is `decided` only once the owner has settled the choice. A rule the
owner states for many choices is a `decided` record of its own, and a choice
that two agents applying that rule would make identically is `decided` too,
naming the rule's record. The status
is the only statement of who may change it: the text states the choice and
its reason, never who chose or that another implementation does the same
(`WRITING-SPECS.md`, section 4). When the owner rules on a `needs-owner`
record, the record is rewritten to state the ruled choice in full, with the
losing choice among the alternatives, and the status changes; who ruled and
when belong in the commit message. A new ruling is applied by rewriting,
never appended; when reading an older record with a `Ruling` line appended
at the end, that line overrides the Decision text above it.

**Upstream** (`spec/upstream/<id>.md`) — one section of a pinned external
document.

```
---
id: taxguide-rounding
kind: upstream
source: taxguide:rounding.md     # <name>:<path>; <name> is a key of spec/sources.json
section: Rounding                # heading text at the pinned commit
lines: 120-188
sha256: <hash of those lines>    # changes when upstream changes; upstream-hash computes it
affects: [PRICE-TAX-1, PRICE-TAX-3]
---
One-line summary.
```

The repositories are pinned in `spec/sources.json`:

```json
{ "taxguide": { "url": "https://example.org/taxguide.git",
                "commit": "<full sha>", "use": "the rounding rules pricing follows" } }
```

Once the file exists, an upstream record whose `source` names a repository
missing from it is a graph error. `fetch-upstream [name...]` clones each
source at its pinned commit into `.upstream/<name>/`, skipping one already at
that commit and re-fetching one at another. `status` then checks every upstream record's hash
against the clone. To move a pin, change `commit`, run `fetch-upstream`, and
read the records whose hash no longer matches.

Once a node exists, the node wins over upstream: upstream changes are adopted
by editing nodes, never by the code following upstream directly.

## Holes

A **hole** (`spec/holes/<id>.md`) is a finding against the spec, the code or
the checks. Holes are not normative and never invalidate a unit.

```
---
id: pricing-0007
kind: hole
about: [PRICE-TAX-3, INVOICE-LINE-2]   # requirement IDs or node ids
found-by: adversary-code       # spec-author | tool-builder | implementer | checker | adversary-code | adversary-checks | differential
class: contradiction           # see table; the class decides whether it blocks
status: open                   # open | resolved
applied: [pricing]             # optional: touched units whose nodes applied the resolution
# blocks: false                # optional: overrides the class default ...
# blocks-reason: <one line>    # ... and then, while open, must say why
evidence: [spec/holes/evidence/pricing/tax-3.test.ts]
---
# Title
What was found: the readings and the input that tells them apart, or the
failing test / surviving mutant.
## Resolution      (proposed while open; what was done once resolved, with the
                    requirement IDs, vectors or decision it produced, or the
                    ruling and the node text it rests on)
```

| Class | Meaning | Resolved by | Blocks by default |
|---|---|---|---|
| `contradiction` | requirements disagree, or one cannot be met | agent, reviewed | yes |
| `clarification` | intent is clear, text is not | agent | no |
| `outside-contract` | nobody may depend on it | agent, by declaring it | no |
| `decision` | two legitimate behaviours a caller could care about | the owner → a decision node | no |
| `upstream-gap` | the upstream documents do not say | the owner → a decision node | no |
| `code-fault` | code violates a clear requirement | regenerate | yes |
| `check-gap` | a faulty implementation passes the checks | a new check | no |

A blocking open hole stops its units from being locked. The class decides
whether a hole blocks; `blocks` is set only to depart from the class default
(a security-relevant `decision`, say), and an open hole that does so must
carry `blocks-reason`, or the graph is invalid.

**Rulings are holes too.** Every finding the coordinator dismisses or rules
on — outside the contract, not promised, an equivalent mutant, a spec defect
rather than a code fault — is a hole record whose `## Resolution` gives the
ruling and the requirement IDs or node text it rests on, and whose evidence
lets a reader judge it; it is resolved once what the ruling calls for is
done. These are what the adjudication review reads.

**Holes that span units.** A hole whose `about` touches more than one unit,
directly or through requirement IDs, is recorded once. As each node applies
its resolution, that unit is added to `applied`; naming a unit the hole does
not touch is a graph error. A blocking open hole blocks only the touched units
not yet in `applied`, and `holes` shows the applied and pending units. The hole
is resolved when `applied` covers every unit it touches (`holes` warns when
that is so and the hole is still open). A hole seen in two nodes is a sign the
rule belongs in a constraint; lift it into one once it is settled.

Rules: a resolved hole adds a vector or check that tells the readings apart,
or records the ruling that it needed none; resolved holes stay, so a
requirement can be traced to why it exists. `holes` lists the open ones;
`--owner` lists only those that need the owner, with the decisions awaiting a
ruling.

## Behaviour node format

Frontmatter is `key: value` lines; a list is either inline (`[a, b]`) or a
block of `  - item` lines; `#` starts a comment. Section headings must be
spelled exactly as below. Subheadings (`###`) are allowed inside any section.

```
---
id: pricing
kind: behaviour
depends: []                 # node ids; only their contracts may be used
upstream: [taxguide:rounding.md]  # name:path, see spec/sources.json
prefix: PRICE               # optional; requirement-ID prefix, default is the id upper-cased
randomness: false           # optional; true lets the unit call node:crypto random functions (DET-2)
world: closed               # optional; closed (default) or open, see "Closed world"
target: ts                  # optional; ts (default) or tla, see "Targets"
---
# Title

One paragraph: what this unit is for.

## Contract
The exact exported surface of gen/<id>/index.ts as a ```ts block of
declarations, plus prose for anything observable that types cannot say
(errors thrown, ordering, mutation, resource use).

## Requirements
- **PRICE-TAX-1** One testable statement per bullet. IDs are
  `<PREFIX>-<TOPIC>-<n>`, never renumbered, never reused.

## Vectors
Concrete examples, each an input and its outcome (a returned value, an error,
or an effect the contract makes observable), in a form a test can consume
directly.

## Decisions
One line per decision the node follows: in one sentence what the node does,
naming the decision record and the requirement IDs. The reason, alternatives
and status are in the record only. A decision is normative; the requirements
must already reflect it.

## Open questions
Things the spec owner (a human) must settle. Each names the requirement IDs
that would change and the `needs-owner` or `open` decision record, or the
hole, that holds it (`holes --owner` lists those; nothing lists this section).
```

The dependant `invoice` (illustrative) would say `depends: [pricing]`,
`prefix: INVOICE`, and use only what `pricing`'s `## Contract` states.

A node with `target: tla` may also say `models: [<unit>...]` (the ts units
whose behaviour the model abstracts; informational, shown by `status` and
`trace`), `checked-only: [<REQ-ID>...]` (the guarantees its checks verify and
the model does not cite) and `diagram: { history: <variable>, processes: [<p>...], flowFromLabel: "<regex>" }`
(the history variable diagrams are drawn from, default `history`; the order
of the lifelines; and a quoted regular expression with exactly one capture
group that takes a history record's flow from its label, checked when the
graph loads; see "Diagrams"); its `## Contract` is prose (with a ```` ```tla ````
block if useful) and needs no ```` ```ts ```` block ("Targets"). These keys
on a ts node are graph errors.

Requirement IDs are never renumbered or reused: a requirement is rewritten in
place, new IDs are added at the end of a topic, and a void requirement becomes
a one-line "Withdrawn: …" bullet. Retired vector IDs are not reused either.

## Generated unit layout

```
gen/<id>/index.ts            exports exactly the contract, nothing else
gen/<id>/*.ts                internals
gen/<id>/check/*.test.ts     checks
gen/<id>/check/adv-*.test.ts gap-closing tests from adversarial review, until promoted
gen/<id>/check/compare.ts    the cases for comparing generations (optional, recommended)
gen/<id>/lock.json           written by the tool: hashes this unit was built from
gen/<id>/redfirst.json       written by redfirst: evidence for the next selective or clarification lock
gen/<id>/recheck.json        written by a failing recheck: evidence for a selective lock with the node unchanged
gen/<id>/mutation.json       written by mutate: mutant outcomes and the survivors' classes
gen/<id>/compare.json        written by compare: the comparison with the previous generation
```

That is a ts unit. A tla unit has its model (`*.tla`), `check/*.tla` and
`check/*.cfg`, the same `lock.json` and `redfirst.json`, and `traces/`
instead of `mutation.json` and `compare.json` ("Targets").

`lock.json` records:

```
id            the node id
nodeHash      the node's normative text (everything but ## Open questions)
requirements  { "<REQ-ID>": hash of that requirement's text }
sections      { contract, vectors, other }: hashes of ## Contract, ## Vectors and
              the rest of the normative text
deps          { "<dependency>": { contract, node } }: the hash of its ## Contract section, and
              the node hash its own lock records (the node its code was built from; its current
              node hash if it has no lock). An old lock has the contract hash alone, as a
              string: its node then counts as matching until the next lock or recheck writes it
constraints   { "<constraint>": hash of each constraint node in scope for the unit and its target }
files         { "<unit-relative path>": hash of each file, the four records and traces/ excepted }
generation    { patches, changed }: the selective patches since the last full lock,
              and the requirement IDs they changed, added or removed (a sorted set)
regenerated   only in a lock written by lock --regenerated: the reason given (absent
              otherwise, and in every lock written before the field existed)
```

`redfirst.json` records the run of the regenerated checks against the old
code:

```
nodeHash           the node hash the run was made for
changed            requirement IDs changed, added or removed since the lock
failing            [ { name, file, ids } ]: the failing tests the verdict counts, each with its file
                   and the IDs it and its failing subtests cite: the assertion failures, and the
                   errored tests too when they were accepted
errored            [ { name, file, ids, error } ]: every failing test that did not reach an
                   assertion; error is the first line of its message, at most 200 characters
acceptedErrored    null, or the reason given with --accept-errored (recorded only when a test errored)
captured           the IDs in changed that at least one test in failing cites
unrelatedFailures  names of the tests in failing that cite none of the changed IDs
uncapturedReasons  { "<REQ-ID>": reason }: changed IDs no failing test captures, each with the
                   reason given with --uncaptured
checkFiles         { "<unit-relative path>": hash }: the check files the run ran
checkHash          the hash over those files (as mutation.json's checkHash)
```

A `redfirst.json` without `errored` (written before errored tests were told
apart) or without `checkFiles` (written before the check files were recorded)
is not evidence: `lock --selective` and `lock --clarification` ask for
`redfirst` to be run again.

`recheck.json` records a failing `recheck`: `nodeHash`, `checkHash` and
`implHash` of what it ran, `failing` (the failing tests, as in
`redfirst.json`), `findings` (the failing constraint checks, one line each),
and the `constraints` and `deps` it was in recheck for.

`mutation.json` records the mutation testing of the unit's checks
("Mutation testing", below):

```
implHash      hash over the implementation files (outside check/)
checkHash     hash over the check files
baselineMs    wall time of the unmodified suite
operators     { cmp, num, arith, cond, guard, str, call, swap }: mechanical mutants generated, per operator
generated     mechanical mutants generated in all
mutants       [ { id, file, line, op, original, replacement, outcome, killedBy, class, note } ]: each mutant
              run; outcome killed | timeout | survived | invalid; killedBy the failing tests (at most
              5; for an invalid mutant, why); class null | equivalent | unpromised | gap
retained      [ { id, class, note } ]: classes of survivors whose outcomes went stale, kept until the
              mutant runs again
changed       null, or { ref, commit, ids, lines }: the changed set of the last `mutate --changed` run;
              ref as given and the commit it named, ids every mechanical mutant on a changed line,
              lines { "<file>": [[first, last], ...] } the added or modified lines of each
              implementation file that differs from the commit (a file the commit lacks: all of it)
```

When `implHash` or `checkHash` no longer matches, the outcomes are stale and
are discarded by the next run, the `changed` record with them; the class and
note of a survivor that survives again are kept. A run without `--changed`
keeps a current `changed` record.

`compare.json` records the comparison with the previous generation
("Comparing generations"):

```
oldRef, oldCommit  the ref compared against and the commit it named
nodeHash, implHash the node and the new implementation the comparison was made for
changed            the requirement IDs changed, added or removed since the old generation's lock
allChanged         true when the old lock had no per-requirement hashes (everything counts as changed)
a                  { skipped, cases, same, explainedTotal, unexplainedTotal, explained: [names, at
                   most 50], unexplained: [ { name, ids, old, new }, at most 50 ] }
b, c               { expected, findings }: failing tests { name, file, ids } of the old checks on the
                   new code (b) and of the new checks on the old code (c)
bench              [ { name, sizes, oldCpuUs, newCpuUs, ratio, slowdown } ]
verdict            clean | differences to rule on
```

These files, and a tla unit's `traces/`, are evidence, not code: like
`lock.json` they are excluded from the lock's file hashes and from hand-edit
detection. The next lock deletes
`redfirst.json` and `recheck.json`; `mutation.json` and `compare.json` stay,
and are judged by their hashes. A locked unit whose files differ from its
lock fails `check` (HAND-EDIT) unless `--allow-unlocked-changes` is given
while it is being regenerated. A symlink anywhere under `gen/<id>/` fails
`check` (SYMLINK): it would be neither hashed nor read by any check. A test
file that ends before its tests run (a `process.exit`, a module that returns
early) exits 0; so `check` also requires every test a check file declares to
report a result, and fails the unit when one never does (a name built from a
template literal is matched by its text before the first substitution; one
with no such text is not matched).

Implementation and checks are written by **different agents, each seeing only
the spec** (the node, the contracts of its `depends`, the constraints). When
they disagree, that is a spec ambiguity: the spec is clarified and both are
regenerated.

### Full generation of a unit, step by step

1. **Spec.** An agent writes or revises the node from the authored inputs
   (decisions with their rulings, upstream sections, open holes, and the
   unit's `adv-` tests, which it promotes), verifies every vector by code it
   ran, and re-reads the node as an implementer and as a test writer.
2. **Implementation and checks, in parallel and blind to each other,** into
   a fresh `gen/<id>/` (the old one goes, `adv-` tests included now that they
   are promoted). The implementer reports every place the node promises
   something unclear; the check writer leaves a disagreeing test failing and
   reports it. A
   disagreement is adjudicated from the spec: regenerate the code, or fix the
   spec and regenerate what it touched. When the unit had a committed
   generation, run `compare <unit>` once the new code passes its checks, and
   rule on every unexplained difference and every B or C finding
   ("Comparing generations").
3. **Adversarial review** (below): one reviewer attacks the code with its own
   reference model, one runs `mutate` and attacks the checks with the
   survivors.
4. **Findings become hole records**, dismissed ones included; gap-closing
   tests join the checks as `adv-` files (`briefs/port-tests.md`); spec
   defects are fixed in the node.
5. **Adjudication review.** A fresh agent that took no part in steps 1–4
   reads the unit's ruled hole records against the node and reports the
   rulings it disagrees with (`briefs/adjudication-review.md`); the
   coordinator settles each disagreement with the owner.
6. **Lock** with a full lock, `lock <unit>`.

For a tla unit, step 2 is the model author (`briefs/model-author.md`) and the
property writer (`briefs/property-writer.md`), in parallel and blind to each
other, the property writer reading the model only as far as the node's
Contract fixes it; a disagreement (a property violated, a witness not found, a
name the property modules use that the model lacks) is adjudicated from the
spec in the same way; there is no `compare`. Step 3 is the model adversary
(`briefs/adversary-model.md`): vacuity, reachability witnesses, bounds, and
guards stronger than the rules. Its findings are holes like any other, with
the cfg that shows them as evidence.

Lessons from the project the method was developed with (one project, a
library; keep what fits yours):

- Timing checks use CPU time (`process.cpuUsage`), not wall-clock time, and
  must pass with several suites running at once.
- Every test run, mutant or comparison starts in its own process group, and
  the whole group is killed on timeout; a hung mutant otherwise keeps a core
  busy after its agent has finished. The tool does this; an agent that runs
  anything by hand does the same.
- An absolute claim in prose ("never", "nothing else is thrown", "does not
  depend on") is the commonest spec defect found. State the cases, or back the
  claim with a property check.
- Write invisible or ambiguous characters in vectors as escapes.

### Adversarial review

After implementation and checks first pass, fresh agents that see everything
(spec, code, checks) attack the unit. The node's `world` decides what counts
as a promised behaviour. A finding counts only with mechanical evidence:

| Target | Evidence | Outcome |
|---|---|---|
| Code violates a requirement | a failing test citing the requirement | test joins the checks as an `adv-` file; affected code regenerates |
| Checks miss a fault | a mutant of the code that the suite passes | a new `adv-` check citing the requirement |
| Spec leaves behaviour unpinned, and a caller could reasonably depend on it | two readings + an input that tells them apart | the owner pins it or leaves it outside the contract |

A test that asserts behaviour no requirement states is not a finding against
the code; it is a spec gap. The loop repeats with fresh reviewers until a
round finds nothing; then the adjudication review, then the lock.

### Mutation testing

The check adversary's instrument is a tool step: `mutate <unit>` generates
mutants of the unit's implementation, runs the unit's tests against each, and
records the outcomes. The mechanical work is the tool's; the judgment stays
with the agents, who classify the survivors and write the tests that kill
the ones that matter.

- **Mutants** are single source-level edits of the implementation files
  (every `.ts` file of `gen/<unit>/` outside `check/`), generated from the
  TypeScript syntax tree by named operators: `cmp` (each of `<` `<=` `>`
  `>=` swapped for its neighbours, `===` for `!==` and back), `num` (an
  integer literal ±1), `arith` (`+ 1` and `- 1` swapped, `+` and `-` between
  numeric-looking operands), `cond` (an `if`, `while` or ternary condition
  replaced by `true` and by `false`), `guard` (a `throw` or `return`
  statement, or an `if` whose only body throws or returns, deleted), `str`
  (an error code swapped for another one of the same file), `call`
  (`Object.freeze(x)` to `x`, `.slice(` and `.subarray(` swapped, a
  `new Uint8Array(x)` copy dropped), `swap` (the arguments of a
  two-argument call inside a comparator or a sort callback exchanged). Type-only syntax,
  import and export declarations and `// req:` comments are never touched.
  Each mutant has a stable id derived from its file, position, operator and
  replacement (`cmp-3f2a9c1b`).
- **Semantic mutants.** Mechanical operators do not write the bugs a careful
  implementer makes; the adversary does, as `--extra <file.json>`: an array
  of `{ "id": "S01", "file": "decode.ts", "find": "<exact text occurring
  once>", "replace": "<text>", "note": "<what bug this resembles>" }`. A
  `find` that does not occur exactly once is reported invalid, not run.
- **Running.** Each mutant runs in a copy of the unit and the units it depends
  on, outside the project (`node_modules` linked, not copied), with only the
  unit's tests, under a timeout of max(4 × the baseline, 30 s). Outcomes:
  `killed` (a test fails), `timeout` (counted as killed, recorded apart),
  `survived`, `invalid` (does not parse or load; not counted). The unmodified
  suite runs first, alone, and must pass; it runs again at the chosen
  `--jobs` concurrency, and if it fails there the command stops and says to
  lower `--jobs`. A mutant killed only by tests citing a constraint
  requirement (timing or memory checks) runs again alone; if it then passes,
  it is a survivor.
- **Selection.** By default every mutant; `--sample <n>` a seeded sample
  stratified over file × operator (`--seed`), extras always; `--only <ids>`
  exactly those; `--changed [--ref <ref>]` every mechanical mutant whose
  replaced text touches a line of an implementation file that differs from
  that file at the ref (default `HEAD`): the lines `git diff -U0` reports
  added or modified, all of a file the ref does not have, none for lines only
  deleted. It never samples (`--sample` with it is a usage error), extras
  still run, and the project must be inside a git repository. The changed
  set is recorded in `mutation.json` as `changed`; when no implementation
  line differs, the report says so and records an empty set, and when lines
  differ but no operator touches them it says so too and warns. Outcomes
  accumulate in `mutation.json` for the implementation and checks they were
  recorded for: a mutant with an outcome is not run again unless `--rerun`.
- **Classifying.** Each survivor is classed with `mutate <unit> --classify
  <id>=<class> [--note "..."]`: **equivalent** (no promised behaviour
  changes: say which behaviour the node does not state), **unpromised** (the
  mutant changes behaviour the node leaves unstated, a caller could depend on
  it, and the node should say: a spec gap, recorded as a hole), or **gap** (a
  requirement is violated and no check notices: it needs a killing test and a
  hole of class `check-gap`). `--list` lists every mutant with its outcome;
  `--show <id>` prints a mutant as a diff;
  `--materialize <id> <dir>` writes the mutated tree, so that the killing
  test can be written and seen to fail on the mutant and pass on the
  original.
- **Report.** Counts generated, run, invalid, killed, timeout and survived;
  the survivors grouped by class, unclassified first; the mutation score,
  killed ÷ (run − invalid − equivalent − unpromised); and how many generated
  mutants were not run. It exits 0 only when no survivor is unclassified and
  none is a gap. A `--changed` run also gives the changed lines and the
  counts of the changed set, lists only the survivors of the changed set and
  the extras, and decides its exit code by them alone. `lock --selective`
  refuses while the changed set is incomplete, or when every mutant of it is
  invalid ("Changing a requirement");
  every lock form warns (without refusing) when `mutation.json` is missing
  or stale, or has unclassified or gap survivors anywhere in the unit.

Gap-closing tests are written by an agent that saw the code, so they are not
blind. They are kept, in files named `adv-*.test.ts`, and each must be
**promoted** at the node's next revision: the spec author or reviser states
what it checks as a vector or a property in the node, so that the next full
generation of the checks derives it from the spec alone. A full generation
may drop a unit's `adv-` tests only once they are promoted.

## Targets

What a unit is written in, and how it is checked, is its node's `target`.
Everything else is the same for every target: the lock and its hashes,
`status` and staleness, `plan`, `redfirst`, the three lock forms, `recheck`,
holes, `trace` and `impact`. Implementation files are, for every target,
everything in `gen/<id>/` outside `check/` and the tool's records and
evidence. What differs is behind one small interface in the tool
(`tools/targets.ts`): which files are read for traceability and how, which
constraint checks run, how the unit's checks run and how a failing check is
classified, and which commands a target does not support yet. A constraint
applies to the targets its `targets:` names; the library's TypeScript
constraints say nothing, so they apply to `ts` units only, and
`constraints/tla.md` says `targets: [tla]`.

| Target | Implementation | Checks | Run by |
|---|---|---|---|
| `ts` (default) | `index.ts` and internals | `check/*.test.ts` | `node --test` |
| `tla` | the model, `*.tla` | `check/*.tla` property modules and `check/*.cfg` TLC configurations | SANY and TLC (`tla2tools.jar`, fetched by `fetch-tools`) |

### TLA+ models

Some behaviour is pinned better by a model than by tests: concurrency,
message ordering, protocols with several parties. A tla unit is a model of
such behaviour, generated from its node like any unit, and checked
exhaustively by TLC — **within the bounds its configurations set, and only
there**. A passing check means that TLC found no counterexample among the
states those bounds allow; it says nothing about larger instances. Every
report states the bounds.

```
gen/<id>/<Module>.tla           the model: constants, variables, Init, Next, the actions
gen/<id>/check/<Props>.tla      property modules: EXTEND or INSTANCE the model, define the properties
gen/<id>/check/<Props>[.<variant>].cfg
                                TLC configurations: constants, SPECIFICATION (or INIT and NEXT),
                                the INVARIANTs and PROPERTYs to check; each runs module <Props>,
                                the cfg's name up to its first dot
gen/<id>/traces/<cfg>.<Property>.json and .svg
                                written by the tool: every counterexample TLC found, and its diagram
```

The **blind split** works as for code. The model author writes the model
from the node; the property writer writes the property modules and the cfgs
from the node alone, without reading the model. That works only if the node's
`## Contract` fixes the model's interface: the module name, the constants
with their types, the variables with their types or shapes, and every
operator and action a property may name (`Spec`, `Init`, `Next`, the actions,
helper predicates). Its requirements are of two kinds. **Rules** say what the
model does (what an action may do, when it is enabled); the model cites them
with `\* req:`. **Guarantees** say what must hold of every behaviour (an
order is kept, a value never exceeds another); the node lists them in
`checked-only`, the model does not cite them (a guarantee built into the
model's guards would be checked against itself), and the checks verify them.
The node also names the scenarios that must be **reachable** (a reordering, a
retry), each witnessed by a cfg that expects a counterexample, and the
**bounds** under which every check and witness is meaningful.
`briefs/spec-author.md` lists what such a node contains.

**Traceability** uses TLA+ comments:

- `\* req: <ID>, <ID>` on a definition of the model (the line above it, or at
  its end); `\* req-none: <ID> — <why>` in the model for a rule that needs no
  definition of its own;
- every property a cfg names is a definition in `check/` whose comment line
  right above it is `\* check: <ID>, <ID>`, the IDs it verifies;
- every requirement of the node is cited by the model or listed in
  `checked-only`; a checked-only requirement is cited by at least one check,
  and never by the model.

**Checks.** Each property a cfg names is one check, named
`<cfg>: <Property>` (in an illustrative model of a channel,
`ChanProps.reorder: InOrder`), citing the IDs of its
`\* check:` line. A cfg's comment lines may say:

```
\* bound: N = 3 messages, 2 processes     required: the bounds, echoed in every report
\* expect: violation <Property>           TLC is expected to find a counterexample to <Property>
\* expect: deadlock                       TLC is expected to reach a deadlock
\* check: <ID>, <ID>                      the IDs the cfg's deadlock check verifies
```

An expected violation is a **reachability witness**: it passes if and only if
TLC finds the counterexample (the state the property denies is reachable),
and fails if TLC finds none. Deadlock is checked only when the cfg asks for
it, with `\* expect: deadlock` (passes if and only if one is reached) or
`CHECK_DEADLOCK TRUE` (fails if one is reached); otherwise the tool runs TLC
with deadlock checking off, unlike TLC's own default, since a bounded model
that stops at its bound deadlocks by design. Either way the cfg has a check
named `<cfg>: deadlock`.

Running a unit's checks: SANY parses every module of the unit first; a
module that does not parse makes the checks that need it errored, as a test
file that does not load would. Then TLC runs each cfg, each run in a process
group of its own, killed whole on exit or timeout, in a temporary directory
outside the project (with the unit's modules and the models of the units it
depends on), with `-workers 1` by default so that the counterexamples found
are the same from run to run. TLC stops at the first violation, so a
violated property is settled and the cfg runs again without it until every
property is settled; when TLC refutes a temporal property without saying
which, those properties run one at a time. Each check comes out as:

| Outcome | When | Counts as |
|---|---|---|
| pass | the property holds within the bound; or an expected violation or deadlock was found | — |
| violated | a counterexample to a property that should hold, an unexpected deadlock, or an expected violation or deadlock that TLC did not find | an assertion failure |
| errored | a module does not parse, TLC reports an error (an undefined name, an evaluation error), TLC timed out, Java could not run | errored |

`check` lists each cfg with its bound and each property with its outcome,
states found, distinct states, depth and wall time, and the trace it saved.

**Evidence.** Every counterexample TLC finds, expected or not, is saved as
`traces/<cfg>.<Property>.json` (`<cfg>.deadlock.json` for a deadlock): an
array of states, each `{ "action": <the action that led to it, or null for
the initial state>, "vars": { <variable>: <value> } }`. Values are TLC's,
as JSON: integers and strings as themselves, `TRUE`/`FALSE` as booleans,
model values as strings, sequences and tuples as arrays, records and
functions as objects (a function's keys: strings and model values as
themselves, integers in decimal, anything else as its JSON), sets as
`{ "$set": [<elements, sorted>] }`. A behaviour that loops (a temporal
counterexample) ends with an element that repeats the state it returns to
and carries `"backTo": <its index>`. Next to each trace whose last state has
the node's history variable, the tool draws `traces/<cfg>.<Property>.svg`, a
space-time diagram. `traces/` is written by every run of the checks (stale
files are removed), is excluded from the lock's hashes and from hand-edit
detection, and is committed: it is the evidence a reviewer and the owner
read.

**Diagrams.** By convention the node's Contract requires the model to keep a
history variable (`history` unless the node's `diagram:` names another): a
sequence of records `[type |-> "send" | "deliver" | "local", proc |-> <process>,
peer |-> <process> (optional), msg |-> <id>, label |-> <string>]`, appended to
by every action that sends, delivers or does something worth showing. A send
and a deliver with the same `msg` are one message. `diagram <id>` renders
traces (all of the unit's, or the ones named) as SVG: a lifeline per process
(in the order `diagram: { processes: [...] }` gives, then in order of
appearance), time running downward with one row per history event and, on
every row, the step and action that produced it in the margin, an arrow per
message from its send to its delivery (crossing arrows are reorderings),
labels near the sending end of each arrow (on a halo, moved up or down a
little where that keeps them off other labels and arrows), local events as
dots, a message still in flight at the end dashed, and a message overtaken by
a later one on the same sender-receiver pair in a colour of its own. The
title names the unit, the cfg and the property (and whether the
counterexample was expected); the bound is under it. The canvas is as wide
as the lifelines need: the title, the bound and the legend wrap to it. The
SVG is self-contained and deterministic, and readable on light and dark
backgrounds.

*Flows.* A reordering that matters end to end can involve messages on
different channels (one through an intermediary, one direct), which the
per-channel colour cannot show. A record may also carry `flow |-> <string>` (the
application-level stream it belongs to, one client's requests say), `seq |-> <integer>`
(its position in the flow) and, on a local event, `final |-> TRUE` (the
flow's delivery to its consumer). When the model does not emit `flow`, the
node's `diagram: { flowFromLabel: "<regex>" }` takes it from the label: the
regex's one capture group is the flow (a record that does not match has
none). The arrows and local events of a flow share a colour from a fixed
colour-blind-safe palette, with a legend entry per flow; messages and local
events outside every flow are drawn in grey, and an arrow of a flow that is
overtaken on its channel says so in its label. A flow's deliveries at a
process are its `deliver` records there, or its final local events there if
it has any. Each event's position in its flow is its `seq`; or, for a
delivery, its message's; or the order in which its label was first sent in
the flow (a relayed message keeps its label). A delivery whose position is
below that of an earlier delivery of the same flow at the same process is
out of order: both are ringed, joined by a bracket, and marked "delivered out
of order". With no flow anywhere the diagram is drawn as above.

**What the target does not do yet.** `mutate` and `compare` refuse a tla unit
(exit 2). So `lock` does not warn about missing mutation or comparison
evidence for it, and `lock --selective` of a tla unit rests on the red-first
evidence, the full check and the narrow adversarial pass, without the
mutation of the changed lines (it says so before writing the lock). Mutation
of models is planned (see "Status").

**Configuration.** `fetch-tools` downloads the pinned `tla2tools.jar`
(release v1.7.4, TLC 2.19, checked by its sha256) into
`.tools/tla2tools-v1.7.4.jar`. A project may override, in `spec/config.json`
under `"tla"`: `jar` (a path, relative to the project root), `java` (the
executable), `javaOptions` (default `["-XX:+UseParallelGC"]`), `workers`
(TLC `-workers`, default 1), `jobs` (how many TLC or SANY processes run at
once) and `timeoutSeconds` (per TLC run, default 600). An unknown key or a
bad value is a graph error.

## Traceability

In both directions:

- every test name starts with the requirement ID(s) it checks:
  `test('PRICE-TAX-1: ...')`, several as `'PRICE-TAX-1, PRICE-TAX-2: ...'`;
- implementation code carries `// req: PRICE-TAX-1` on the code that exists
  because of that requirement; a requirement that needs no code of its own is
  listed in a `// req-none: <ID> — <why>` comment in `index.ts`.

A tla unit does the same in TLA+ comments (`\* req:`, `\* req-none:`,
`\* check:`; "Targets"); a check's name there is `<cfg>: <Property>`.

`trace` follows the links from a requirement to its code and tests, or from a
file and line back to requirements.

## Commands

```
node <workflow>/tools/specgraph.ts --root <project> [--json] <command>
```

| Command | Does |
|---|---|
| `status [--verbose]` | unit staleness (`missing`, `stale-body`, `stale-dep`, `recheck`, `drift`, `fresh`; `drift`: nothing it was locked against changed, but its files differ from the lock); for a `stale-body` unit, the requirement IDs changed, added and removed and the sections changed; for a `recheck` unit, the constraints changed and the dependencies changed without changing their contract; patch counts and changed-fraction warnings, graph validation, build order, authored records and open holes; `--json` also gives each node's `world` and each unit's `changes`, `staleDeps` and `recheckDeps` |
| `check [id...] [--allow-unlocked-changes] [--no-tests]` | constraint checks and unit tests (default: every unit in `gen/`); a locked unit whose files differ from `lock.json` fails (HAND-EDIT), a unit holding a symlink fails (SYMLINK), and so does a test file in which a declared test never reports a result. `--no-tests`: the constraint checks only, nothing in `check/` is run (what a blind implementer or model author runs). For a tla unit: SANY and TLC; each cfg with its bound and each property with its outcome, states, distinct states, depth and wall time; writes `traces/` |
| `plan <id>` | read-only, for a `stale-body` unit: the changed, added and removed requirement IDs, the checks to regenerate, the code to re-check, whether vector data must be re-extracted, and the verdict (selective path available, or full regeneration required, with the reasons and the dependants to recheck) |
| `redfirst <id> [--accept-errored "<reason>"] [--uncaptured <REQ-ID>="<reason>" ...]` | after the checks for the changed IDs were regenerated and before any code is: run the unit's tests against the old code, classify each failing test as an assertion failure or errored, write `gen/<id>/redfirst.json` with the check files it ran, print errored checks / unrelated failures / captured / partly captured / not captured (exit 1 on the first two and on partly captured); refuses unless the unit is `stale-body`, its implementation files match the lock and its contract is unchanged (past the thresholds it runs, as evidence for a clarification only). `--accept-errored` counts the errored tests as failing and records the reason; `--uncaptured` records why a changed ID needs no failing test |
| `lock [--selective \| --clarification \| --regenerated "<reason>"] <id>` | write `gen/<id>/lock.json`, only if `check <id>` passes and no blocking hole is open for the unit. Full lock: resets the generation; with the node unchanged since the lock and files differing from it, refused unless `--regenerated` says why (recorded as `regenerated`). `--selective`: needs a captured `redfirst.json` for the current node and check files (or, with the node unchanged, the `recheck.json` of a failing recheck for the current check files), a changed implementation file, an unchanged contract, the thresholds, and a complete mutation of the changed lines (a current `mutation.json` whose `changed` set, taken against the commit holding the locked generation, has every outcome, not all of them invalid, and no unclassified or `gap` survivor); prints that set's classified survivors before it writes the lock; adds a patch. `--clarification`: needs no implementation file changed, an unchanged contract, and a not-captured `redfirst.json` for the current node and check files; keeps the generation. Every form warns, without refusing, when `mutation.json` is missing, stale, or has unclassified or gap survivors; the full form also when the unit replaces a committed generation and has no `compare.json` for the node and implementation as they stand, or one whose verdict is not clean. Every form ends by listing the dependants now in `recheck` or `stale-dep` because of the unit, and the `recheck` command to run, then runs the checks of every locked unit that depends on it (transitively): exit 1, the lock written, when one fails |
| `recheck [id...]` | after a constraint changed, or a dependency (its contract, or its node behind an unchanged contract): run checks and tests; on success rewrite only the lock's constraint and dependency hashes, on failure print what failed, write `gen/<id>/recheck.json` (the evidence `lock --selective` needs with the node unchanged) and leave the lock (default: every unit in `recheck` and `stale-dep`, in build order, those whose recheck a dependency caused only once it is fresh) |
| `mutate <id> [--sample <n>] [--seed <s>] [--only <id,...>] [--rerun] [--jobs <n>] [--extra <file.json>]` | (ts units; a tla unit is refused, exit 2) mutation testing of the unit's checks: generate the mechanical mutants (and the extras), run the selected ones not yet run for this implementation and these checks (`--jobs`, default 2, in parallel; the baseline first, alone and at that concurrency), confirm alone those killed only by timing or memory checks, write `gen/<id>/mutation.json`, report counts, score and survivors; exits 1 while a survivor is unclassified or a gap |
| `mutate <id> --changed [--ref <ref>] [--rerun] [--jobs <n>] [--extra <file.json>]` | every mechanical mutant (never a sample) on a line of an implementation file that differs from the commit at `<ref>` (default `HEAD`), and the extras; records the changed set as `changed` in `mutation.json`; reports the changed lines, the changed set's counts and survivors; exits 1 while a survivor of the changed set (or an extra) is unclassified or a gap. Needs git |
| `mutate <id> --classify <mutant>=equivalent\|unpromised\|gap [--note <text>] ...` | record the class (and note) of survivors in `mutation.json`, then report |
| `mutate <id> --show <mutant>` \| `--materialize <mutant> <dir>` \| `--list` | print a mutant as a unified diff \| write the mutated tree (the unit, its dependencies, `package.json`, `tsconfig.json`, `node_modules` linked) into `<dir>`, outside the project \| list every mutant generated for the implementation as it stands, with its outcome when it has one (the ids for `--only`) |
| `compare <id> [--ref <ref>] [--cases <n>] [--seed <s>]` | (ts units; a tla unit is refused, exit 2) compare the generation committed at `<ref>` (default `HEAD`) with the working tree: changed requirements; A, the cases of `check/compare.ts` (default 2000, seed 1) against both, explained and unexplained differences; B, the old checks on the new code; C, the new checks on the old code; the bench; write `gen/<id>/compare.json`; exits 0 only when clean (and for a first generation, with nothing to compare) |
| `trace <REQ-ID \| path[:line]>` | requirement ↔ code and tests |
| `impact <id...>` | blast radius of a decision, upstream record, hole, requirement or node id: requirements, tests and code files |
| `holes [--owner] [--all]` | open holes by class, with applied and pending units (`--all`: resolved too; `--owner`: what needs the owner) |
| `fetch-upstream [name...]` | clone the sources in `spec/sources.json` at their pinned commits into `.upstream/<name>/` |
| `fetch-tools` | download the pinned TLA+ tools (`tla2tools.jar` v1.7.4, verified by sha256) into `.tools/`; nothing to do when they are there; nothing written when the hash does not match |
| `diagram <id> [<trace.json>...] [--out <dir>]` | render a tla unit's counterexample traces (default: all of `gen/<id>/traces/`) as SVG space-time diagrams, next to each trace or into `<dir>` |
| `upstream-hash <name>:<path> <a>-<b>` | sha256 of lines a..b of `.upstream/<name>/<path>`, for upstream records |

`--json` gives machine-readable output; `-h` prints the usage. Two more tools
take `--root` too: `specgraph-svg.ts` draws the graph as an SVG, and
`specgraph-explorer.ts [out.json]` writes `spec/explorer-data.json`, the data
for an interactive viewer page (units, constraints, requirements with their
code and tests, decisions, upstream records, holes). With the package scripts
above these are `npm run spec:status`, `npm run check`,
`npm run spec:lock -- <id>`, `npm run spec:mutate -- <id> --sample 200`, and
so on.

For whoever publishes the workflow itself (an adopter needs none of this):
`node <workflow>/tools/site.ts --out <dir> --base-url <url/> [--version <v>]`
builds the static site that publishes this directory for agents that cannot
clone it: `index.html` and `ADOPTING.md` (the entry document), `llms.txt`,
`llms-full.txt`, every file git tracks here under `workflow/`, and the same
tree as `specgraph-workflow.tgz` (reproducible, with `workflow/VERSION`) and
its `.sha256`. The site's URL and the version (default: the commit) replace
their placeholders, `SITE_URL` and `VERSION` in double braces, in every file;
the build fails if `ADOPTING.md` is missing or a placeholder is left
(`npm run site -- --base-url <url/>`, run in the workflow directory, writes
`../_site`).

## Status

What the tool enforces today:

- **graph validity**: frontmatter and required sections of every node and
  record, unique and well-formed IDs, `depends` that exist and have no cycle
  and respect targets (a tla unit depends on tla units only, a ts unit on no
  tla unit), `target`, `models`, `checked-only` and `diagram` values, a
  constraint's `targets`,
  `affects`, `about` and `applied` references that resolve, evidence files
  that exist, decision statuses, hole classes and `world` values from the
  fixed lists, `blocks-reason` where an open hole overrides its class,
  upstream sources listed in `spec/sources.json`, `spec/config.json`
  thresholds and `tla` settings, upstream hashes against the clones when present;
- **staleness** by node hash and by the contract hash of each dependency,
  `recheck` when an in-scope constraint changed since the lock or a
  dependency's node changed behind an unchanged contract (by the dependency
  node hashes the lock records), and, per requirement and per section, what
  changed in a `stale-body` node;
- the **mechanical constraint checks** (imports and boundaries, exported
  surface versus contract, typecheck, erasable syntax, casts, clocks and
  randomness, presence of an `NQ-1` test, traceability in both directions),
  plus the unit's tests; for a tla unit, `TLA-1` to `TLA-7` (layout and
  module names, a model independent of its checks, what each cfg runs, the
  stated bound, no side effects in the model, imports, traceability in both
  directions with `checked-only`), plus SANY and TLC, each property's
  outcome, expected violations and deadlocks, and the traces and diagrams;
  the constraints that apply are those whose `targets` include the unit's;
- **lock refusal** while `check` fails or a blocking hole (by class, or by
  override) is open for the unit; and, for a full lock of a unit whose node is
  unchanged, while files differ from the lock without `--regenerated` and a
  reason, which the lock records;
- **tests that ran**: a test file that ends before its declared tests report
  fails the check, whatever its exit status;
- the **selective path's gates**: the red-first evidence (`redfirst` runs the
  regenerated checks on byte-identical old code, tells assertion failures
  from errored tests, records which changed IDs assertion failures capture
  and the check files it ran; `lock --selective` requires that record, for
  the node and the check files as they now stand (`adv-` files may be added),
  with the verdict captured, every changed ID captured or given a recorded
  reason, and prints any errored tests accepted with `--accept-errored` and
  the reasons given with `--uncaptured`); with the node unchanged, the record
  of a failing `recheck` for the check files as they stand; a changed
  implementation file for `lock --selective`; an unchanged contract
  for `redfirst`, `lock --selective` and `lock --clarification`; no
  implementation change and a not-captured red-first record for the node and
  check files as they stand for `lock --clarification`; the thresholds
  (`maxPatches` and `maxChanged` refuse, `warnPatches` and `warnChanged`
  warn), the warning for changed files that cite none of the changed IDs;
  and the mutation of the changed lines (`lock --selective` refuses unless
  `mutation.json` is current, holds the changed set of a `mutate --changed`
  run taken against the commit with the locked generation, every mutant of
  it has an outcome, not every one is invalid, and no survivor of it is
  unclassified or a gap, and it prints that set's classified survivors, or
  warns that lines changed with no mutant on them);
- **recheck** without regeneration, after a constraint change, a
  dependency's contract change or a dependency's change behind an unchanged
  contract, refusing on drift, on a dependency that is not fresh, or on
  failure (and then recording the failure in `recheck.json`); the list of
  dependants to recheck at the end of every lock, and the checks of every
  locked dependant, transitively, run after it;
- **hand-edit detection** against `lock.json`, with the records
  (`lock.json`, `redfirst.json`, `recheck.json`, `mutation.json`,
  `compare.json`) outside it: `check` fails (HAND-EDIT) and `status` shows
  `drift`; and no symlink under a unit;
- **mutation testing** as far as it is mechanical: the mutants of the named
  operators with stable ids, the validation of extras, the seeded stratified
  sample, the isolated copies, the green baseline alone and at the chosen
  concurrency, the timeout, the outcomes and the confirmation pass, the
  accumulation of outcomes and their staleness by implementation and check
  hashes, the score and the exit code, the changed set of `--changed` (lines
  from `git diff` against the ref, every mutant touching them); and `lock`'s
  warnings about missing, stale, unclassified or gap evidence;
- **generation comparison**: the old generation from git, the changed
  requirements from its lock, the three cross-checks with their split into
  explained and unexplained differences and expected failures and findings,
  the canonical serialisation, the bench note, the verdict; and the full
  `lock`'s warning when a committed generation is replaced without a
  comparison, or with one whose verdict is not clean;
- **impact, trace, plan and hole queries**, and **fetch-upstream**;
- **process hygiene**: every test run, mutant, comparison and TLC or SANY
  run runs in a process group of its own, which is killed when the run ends
  or times out, so nothing a test started outlives it; TLC runs in temporary
  directories outside the project;
- **fetch-tools**: the pinned TLA+ tools, by URL and sha256.

Planned: **mutation testing of models**. `mutate` and `compare` refuse a tla
unit today. The mutants of a model would weaken a guard, drop a conjunct of
an action or of `Init`, or widen a set a variable ranges over, and each
should make some property be violated; a mutant every property survives is a
property gap, classified like a surviving code mutant. Until then the model
adversary's review (`briefs/adversary-model.md`) carries that judgment, and
`lock --selective` of a tla unit has no mutation gate.

What is convention, carried by the briefs and the coordinator, not enforced:

- the declaration of an edit as a clarification or a behaviour change, and
  the items of "When this path does not apply" that the tool cannot see
  (properties over all inputs, resource bounds, removed behaviour), the
  choice between the three tiers, and that a full lock follows only a blind
  reimplementation or a full regeneration;
- in the selective path: that the checks were regenerated by an agent who did
  not read the code (the tool sees only that the implementation files are
  unchanged when `redfirst` runs), that only the code citing the failing
  requirements was regenerated (`lock --selective` warns about other changed
  files but accepts them), and the narrow adversarial pass before the lock;
- in a blind reimplementation: that the implementer saw neither the old code
  nor its history (the tool sees only the comparison);
- that a reason given with `--accept-errored`, `--uncaptured` or
  `--regenerated` is true (the tool records it, and prints the first two; it
  does not judge them), and so that code locked with `--regenerated` was
  regenerated, not edited by hand;
- that a blind implementer or model author runs `check --no-tests`, never
  the tests (the tool offers the switch; it cannot see who runs what);
- the judgment over the tools' evidence: the classification of every
  survivor (the tool sees that a class was given, not that it is right; on
  the selective path, that it was not given by the agent that wrote the
  patch), the semantic mutants, the killing test and the `check-gap` hole
  for every gap, the ruling on every difference `compare` reports, and that
  the new generation is kept whole; `lock` warns about missing evidence but,
  except for the changed lines of a selective patch, does not refuse;
- the adversarial loop, and the rule that a unit is locked only after a
  round that finds nothing;
- the blindness between roles (implementer never reads checks, check writer
  never reads implementation, adversaries write nothing in the project but
  `mutation.json` through `mutate`, the adjudication reviewer sees no
  coordinator messages);
- that every ruling is recorded as a hole, and the adjudication review;
- the promotion of `adv-` tests;
- what each decision status and each `world` value means, and that
  `world: open` is backed by a decision record;
- what the scaling test measures (the tool checks only that an `NQ-1` test
  exists), and the insertion-order clause of `DET-1`;
- for a tla unit: that the model author never read the properties and the
  property writer read the model only as far as the Contract fixes it; that
  the bounds are large enough for the scenarios the node names, and that the
  properties are not vacuous (the model adversary's review; the tool checks
  that every bound is stated and every expected witness is found); that the
  model's guards are no stronger than the rules; that a model is right about
  the code it `models` (nothing compares the two: they agree through the
  spec).
