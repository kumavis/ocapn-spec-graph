# Spec-graph driven development

A workflow for building software in which **the spec is the source and the
only documentation**. Code and its checks are build artifacts: they are
generated from the spec by agents, checked mechanically, attacked by other
agents, and thrown away and regenerated when the spec changes.

It addresses two problems:

- **Documentation drifts from code.** Here there is no separate documentation
  to drift: the spec is what the code is built from, every line of code and
  every test names the requirement it exists for, and a tool refuses to accept
  code that no longer matches the spec it was locked against.
- **Being stuck on an existing implementation.** When code is the source,
  its accidents become its contract and changing direction means editing
  history. Here any unit can be rebuilt from the spec at any time; that the
  rebuild passes the checks is the proof the spec pins the behaviour.

This directory holds the method (this file), a library of constraints
(`constraints/`), briefs for the agent roles (`briefs/`) and the tooling
(`tools/`). It refers to no particular project. Every id, requirement ID and
file name in the examples below is **illustrative**, taken from an invented
small project with a `textcodec` unit (encodes and decodes text to bytes) and a
`config` unit that depends on it.

**Rule: code is never fixed by hand.** If behaviour is wrong, either

- the generated code violates the spec — a check fails — so regenerate it; or
- the code satisfies the spec and is still wrong — so the spec is wrong or
  silent; change the spec, then regenerate.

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
gen/<id>/lock.json      written by the tool
gen/<id>/redfirst.json  written by the tool during a selective change: the red-first evidence
.upstream/<name>/       not committed: clones of the pinned sources, written by
                        fetch-upstream, so the tool can verify upstream hashes
```

## Adopting the workflow

1. Create the layout above. Copy the constraints the project wants from
   `workflow/constraints/` into its `spec/constraints/`; adjust a constraint's
   `scope` if it should not apply to every unit. Requirement IDs of the
   library constraints are what the tool mechanises, so keep them.
2. Add package scripts that call the tools with `--root` pointing at the
   project, for example (paths relative to the project):

   ```json
   "spec:status":   "node ../workflow/tools/specgraph.ts --root . status",
   "spec:lock":     "node ../workflow/tools/specgraph.ts --root . lock",
   "spec:plan":     "node ../workflow/tools/specgraph.ts --root . plan",
   "spec:redfirst": "node ../workflow/tools/specgraph.ts --root . redfirst",
   "spec:recheck":  "node ../workflow/tools/specgraph.ts --root . recheck",
   "spec:trace":    "node ../workflow/tools/specgraph.ts --root . trace",
   "spec:impact":   "node ../workflow/tools/specgraph.ts --root . impact",
   "spec:holes":    "node ../workflow/tools/specgraph.ts --root . holes",
   "spec:fetch":    "node ../workflow/tools/specgraph.ts --root . fetch-upstream",
   "check":         "node ../workflow/tools/specgraph.ts --root . check",
   "spec:graph":    "node ../workflow/tools/specgraph-svg.ts --root .",
   "spec:explorer": "node ../workflow/tools/specgraph-explorer.ts --root ."
   ```

3. If the spec is derived from external documents, list their repositories
   with pinned commits in `spec/sources.json` ("Authored nodes") and run
   `fetch-upstream`.
4. Write the first behaviour node (`briefs/spec-author.md`) and run a full
   generation of it (below).

The tools need Node 22.18 or later (they run as TypeScript through type
stripping) and the `typescript` package (compiler API) available to them;
`fetch-upstream` also needs `git`.

## Roles

| Role | Does | Brief |
|---|---|---|
| **Owner** | A human. Makes the decisions between legitimate alternatives; rules on `needs-owner` decisions, on holes of class `decision` and `upstream-gap`, and on rulings the adjudication reviewer disputes. | — |
| **Coordinator** | The session that runs the workflow: spawns the other roles, adjudicates findings from the spec and records every ruling as a hole, runs the tool, locks, commits. | `coordinator.md` |
| **Spec author / reviser** | Writes or revises a behaviour node from the authored inputs. | `spec-author.md`, `spec-reviser.md` |
| **Implementer** | Writes `gen/<id>/*.ts` from the spec alone; never reads the checks. | `implementer.md`, `selective-code.md` |
| **Check writer** | Writes `gen/<id>/check/` from the spec alone; never reads the implementation. | `check-writer.md`, `selective-checks.md`, `port-tests.md` |
| **Adversarial reviewers** | Read everything, write nothing in the project; one attacks the code, one attacks the checks. | `adversary-code.md`, `adversary-checks.md` |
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
their *contract*, and only those listed in `depends`.

**Constraint nodes** (`spec/constraints/<id>.md`) say what must be true of
code. They own no code. Each has a `scope` (`all`, or a list of node ids) and a
mechanical check.

Invalidation:

| Change | Status | What regenerates |
|---|---|---|
| A node's body (requirements, vectors, decisions, introduction) | `stale-body` | that node's unit: fully, or by the selective path of "Changing a requirement" when `plan` allows it |
| A node's `## Open questions` section | — | nothing (it is not normative) |
| A node's `## Contract` section | `stale-body`, and `stale-dep` for every dependant | that unit, fully; each dependant is rechecked and regenerated only if its check fails |
| A constraint added, changed or removed | `recheck` for every in-scope locked unit | only the files that fail the constraint's check or the tests |

A unit in `recheck` is otherwise fresh: `missing`, `stale-body` and
`stale-dep` take precedence, and the status detail names the constraints that
changed. `recheck [unit...]` runs the unit's constraint checks and tests. If
all pass, it rewrites only the constraint hashes in `lock.json`; the node,
dependency and file hashes are untouched. It refuses, changing nothing, if the
unit is not otherwise fresh, if its files differ from the lock, or if anything
fails; on failure it prints the failing constraint requirement IDs with
file:line, and those files are what gets regenerated
(`briefs/selective-code.md`, then `lock --selective`, which for a unit whose
node is unchanged needs the unit to be in `recheck`: the failing recheck is
its red-first evidence). So a loosened or removed constraint costs one
`recheck` and no regeneration; a tightened one regenerates only what fails.
Nobody edits code by hand.

A **contract change** regenerates the changed unit fully (the contract hash
changed, so the selective path is closed to it) and leaves each dependant
`stale-dep`. A dependant's own node has not changed, so it is not regenerated
on principle: once the changed unit is locked, `recheck` runs the dependant's
full check, which type-checks it against the new contract and runs its tests.
If that passes, `recheck` rewrites only the dependency contract hashes (and
the constraint hashes, if those changed too) in its `lock.json`; if it fails,
it prints what failed, leaves the lock, and the dependant is regenerated.
`recheck` refuses a `stale-dep` unit while any of its dependencies is not
`fresh`: lock the dependency first. With no arguments it takes every unit in
`recheck` and every `stale-dep` unit whose dependencies are fresh, in build
order, so a dependency rechecked earlier in the same run counts as fresh for
its dependants.

## Changing a requirement

The table above is the coarse rule: any edit to a node's normative text marks
the whole unit `stale-body`. This section is the process for making a change
cheaply when that is sound: regenerate only the checks and the code that cite
the changed requirements. The tool tells which requirements changed, gates
the path on red-first evidence, and caps how far a unit may drift from its
last full generation.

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
   outside `check/`, except `lock.json` and `redfirst.json`) is byte-identical
   to the lock, and `plan`'s verdict is "selective path available". It writes
   the evidence to `gen/<unit>/redfirst.json` and prints a verdict:

   | Verdict | Meaning | Next |
   |---|---|---|
   | **captured** | at least one failing test cites a changed ID, and no failing test cites none of them | step 4 |
   | **not captured** | no test fails | a clarification: `lock --clarification <unit>` (step 6); a behaviour change: the checks did not capture it, so get a distinguishing test written, or regenerate the whole unit |
   | **unrelated failures** | a failing test cites none of the changed IDs | the regenerated checks broke something, or the old code was already wrong; do not proceed selectively until it is explained |

   A declared clarification that comes out captured was a behaviour change
   after all, or the code was already wrong: treat it as a behaviour change.
4. **Regenerate only the code that cites the captured requirements**
   (`// req:` comments; `plan` lists them). The implementer sees the spec,
   the existing implementation files, and the names of the failing tests from
   `redfirst.json`, with their expected-versus-actual output on request, never
   test source; it is responsible for the whole file it rewrites
   (`briefs/selective-code.md`).
5. **Run the whole unit's suite.** All green, including everything unrelated
   to the change.
6. **A narrow adversarial pass** aimed at the changed requirements (code and
   checks), the adjudication review of its rulings, then the lock:
   `lock --selective <unit>` after a captured change, `lock --clarification
   <unit>` after a clarification.

The lock forms:

| Form | When | Code changed? | `patches` | `changed` |
|---|---|---|---|---|
| `lock` | after a full generation | all of it | reset to 0 | reset to `[]` |
| `lock --selective` | behaviour change captured red-first | only what failed | + 1 | grows |
| `lock --clarification` | text changed, behaviour did not | none | same | same |
| `recheck` | a constraint or a dependency's contract changed | none | same | same |

`lock --selective` refuses unless there is a `redfirst.json` recorded for the
node as it now stands whose verdict was captured, the `## Contract` section is
unchanged since the lock, the cumulative changed fraction does not exceed
`maxChanged`, the patch count would not exceed `maxPatches`, and the full
check passes. It warns, without refusing, when an implementation file changed
that cites none of the changed IDs, and lists those files. It writes the new
lock with `generation.patches` one higher and the changed IDs added to
`generation.changed`, and deletes `redfirst.json` (every lock form deletes
it: the evidence belongs to the change the lock concludes).
`lock --clarification` refuses unless the unit is `stale-body` with a lock
that has per-requirement hashes, the `## Contract` section is unchanged,
every implementation file is byte-identical to the lock (check files may have
changed), and the full check passes; it leaves `generation` as it was, since a
clarification is not a patch.

**Thresholds.** `generation.patches` counts the selective patches since the
last full lock; `status` shows a non-zero count in the unit's detail and warns
at or above `warnPatches` (default 3), and a selective path is closed beyond
`maxPatches` (5). `generation.changed` is the set of requirement IDs the
selective patches since the last full lock changed, added or removed. The
**cumulative changed fraction** is the size of that set united with the IDs
changed now, divided by the number of requirements in the node now: `status`
and `plan` warn at or above `warnChanged` (0.25), where a full generation is
advised, and above `maxChanged` (0.40) the selective path is closed. A
project overrides any threshold in `spec/config.json`, for example
`{ "selective": { "maxPatches": 4 } }`; an unknown key or an out-of-range
value is a graph error.

**When this path does not apply**, regenerate the whole unit and run the full
adversarial review instead. The tool closes the path itself for the first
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
- the unit is past `warnPatches` or `warnChanged` with a full generation due
  anyway. Code that survives many edits accumulates history; a clean rebuild
  from the spec is the remedy, and that it still passes is the proof the spec
  pins the behaviour.

Passing checks only prove what the checks cover. Mutation testing of suites
that were fully green has found real gaps every time it has been run, so step
6 is not optional.

An illustrative case: a blind check for `CODEC-DEC-3` disagrees with the
code; the owner rules on the reading; the node's text is clarified with a
vector that tells the readings apart. `plan textcodec` lists `CODEC-DEC-3`
as changed, two tests and one code location citing it, and "selective path
available". The `CODEC-DEC-3` tests are regenerated; `redfirst textcodec`
reports them failing on the old code: captured. The one file of `textcodec`
carrying `// req: CODEC-DEC-3` is regenerated; the whole suite passes; a
narrow adversarial pass on `CODEC-DEC-3` finds nothing, the adjudication
reviewer agrees with the rulings, and `lock --selective textcodec` takes the
patch counter from 0 to 1 and `generation.changed` to `[CODEC-DEC-3]`. Had
the owner only reworded `CODEC-DEC-3`, `redfirst` would have found nothing
failing and `lock --clarification textcodec` would have left both alone.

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
reachable by guest or third-party code — says `world: open` in its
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
id: codec-reject-overlong
kind: decision
status: decided        # decided:     the owner chose
                       # convention:  chosen by an agent; internal shape or style, no effect on
                       #              compatibility with other implementations or with stored
                       #              data, no credible alternative. Recorded so requirements
                       #              have a reason.
                       # needs-owner: chosen by an agent as a working default, but it departs from
                       #              or goes beyond an upstream source, affects compatibility
                       #              with other implementations or stored data, is
                       #              security-relevant, or sets a limit reachable by untrusted
                       #              input. Stands until the owner rules.
                       # open:        no working choice yet
affects: [CODEC-DEC-3, CONFIG-PARSE-2]   # requirement IDs; a bare node id means the whole node
sources: [upstream:codec-format-decoding]
---
# Title
## Decision
## Alternatives      (each with what would change)
```

Only what the owner actually said is `decided`. When the owner rules on a
`needs-owner` record, the ruling is appended (a `Ruling` line overrides the
Decision text above it) and the status changes.

**Upstream** (`spec/upstream/<id>.md`) — one section of a pinned external
document.

```
---
id: codec-format-decoding
kind: upstream
source: codecspec:format.md      # <name>:<path>; <name> is a key of spec/sources.json
section: Decoding                # heading text at the pinned commit
lines: 120-188
sha256: <hash of those lines>    # changes when upstream changes; upstream-hash computes it
affects: [CODEC-DEC-1, CODEC-DEC-3]
---
One-line summary.
```

The repositories are pinned in `spec/sources.json`:

```json
{ "codecspec": { "url": "https://example.org/codecspec.git",
                 "commit": "<full sha>", "use": "the format textcodec implements" } }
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
id: textcodec-0007
kind: hole
about: [CODEC-DEC-3, CONFIG-PARSE-2]   # requirement IDs or node ids
found-by: adversary-code       # spec-author | tool-builder | implementer | checker | adversary-code | adversary-checks | differential
class: contradiction           # see table; the class decides whether it blocks
status: open                   # open | resolved
applied: [textcodec]           # optional: touched units whose nodes applied the resolution
# blocks: false                # optional: overrides the class default ...
# blocks-reason: <one line>    # ... and then, while open, must say why
evidence: [spec/holes/evidence/textcodec/dec-3.test.ts]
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
id: textcodec
kind: behaviour
depends: []                 # node ids; only their contracts may be used
upstream: [codecspec:format.md]   # name:path, see spec/sources.json
prefix: CODEC               # optional; requirement-ID prefix, default is the id upper-cased
randomness: false           # optional; true lets the unit call node:crypto random functions (DET-2)
world: closed               # optional; closed (default) or open, see "Closed world"
---
# Title

One paragraph: what this unit is for.

## Contract
The exact exported surface of gen/<id>/index.ts as a ```ts block of
declarations, plus prose for anything observable that types cannot say
(errors thrown, ordering, mutation, resource use).

## Requirements
- **CODEC-DEC-1** One testable statement per bullet. IDs are
  `<PREFIX>-<TOPIC>-<n>`, never renumbered, never reused.

## Vectors
Concrete input/output pairs, in a form a test can consume directly.

## Decisions
Where upstream is silent or contradicts itself: what we chose and why, naming
the decision record and its status. A decision is normative; the requirements
must already reflect it.

## Open questions
Things the spec owner (a human) must settle. Each names the requirement IDs
that would change.
```

The dependant `config` (illustrative) would say `depends: [textcodec]`,
`prefix: CONFIG`, and use only what `textcodec`'s `## Contract` states.

Requirement IDs are never renumbered or reused: a requirement is rewritten in
place, new IDs are added at the end of a topic, and a void requirement becomes
a one-line "Withdrawn: …" bullet. Retired vector IDs are not reused either.

## Generated unit layout

```
gen/<id>/index.ts            exports exactly the contract, nothing else
gen/<id>/*.ts                internals
gen/<id>/check/*.test.ts     checks
gen/<id>/check/adv-*.test.ts gap-closing tests from adversarial review, until promoted
gen/<id>/lock.json           written by the tool: hashes this unit was built from
gen/<id>/redfirst.json       written by redfirst: evidence for the next selective lock
```

`lock.json` records:

```
id            the node id
nodeHash      the node's normative text (everything but ## Open questions)
requirements  { "<REQ-ID>": hash of that requirement's text }
sections      { contract, vectors, other }: hashes of ## Contract, ## Vectors and
              the rest of the normative text
deps          { "<dependency>": hash of its ## Contract section }
constraints   { "<constraint>": hash of each in-scope constraint node }
files         { "<unit-relative path>": hash of each file, lock.json and redfirst.json excepted }
generation    { patches, changed }: the selective patches since the last full lock,
              and the requirement IDs they changed, added or removed (a sorted set)
```

`redfirst.json` records the run of the regenerated checks against the old
code:

```
nodeHash           the node hash the run was made for
changed            requirement IDs changed, added or removed since the lock
failing            [ { name, file, ids } ]: each failing test, its file and the IDs it cites
captured           the IDs in changed that at least one failing test cites
unrelatedFailures  names of failing tests citing none of the changed IDs
```

It is evidence, not code: like `lock.json` it is excluded from the lock's
file hashes and from hand-edit detection, and the next lock deletes it. A
locked unit whose files differ from its lock fails `check` (HAND-EDIT) unless
`--allow-unlocked-changes` is given while it is being regenerated.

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
   spec and regenerate what it touched.
3. **Adversarial review** (below): one reviewer attacks the code with its own
   reference model, one mutates the code to attack the checks.
4. **Findings become hole records**, dismissed ones included; gap-closing
   tests join the checks as `adv-` files (`briefs/port-tests.md`); spec
   defects are fixed in the node.
5. **Adjudication review.** A fresh agent that took no part in steps 1–4
   reads the unit's ruled hole records against the node and reports the
   rulings it disagrees with (`briefs/adjudication-review.md`); the
   coordinator settles each disagreement with the owner.
6. **Lock** with a full lock, `lock <unit>`.

Lessons recorded from running this:

- Timing checks use CPU time (`process.cpuUsage`), not wall-clock time, and
  must pass with several suites running at once.
- A harness that runs mutants starts each run in its own process group and
  kills the whole group on timeout; a hung mutant otherwise keeps a core busy
  after its agent has finished.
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

Gap-closing tests are written by an agent that saw the code, so they are not
blind. They are kept, in files named `adv-*.test.ts`, and each must be
**promoted** at the node's next revision: the spec author or reviser states
what it checks as a vector or a property in the node, so that the next full
generation of the checks derives it from the spec alone. A full generation
may drop a unit's `adv-` tests only once they are promoted.

## Traceability

In both directions:

- every test name starts with the requirement ID(s) it checks:
  `test('CODEC-DEC-1: ...')`, several as `'CODEC-DEC-1, CODEC-DEC-2: ...'`;
- implementation code carries `// req: CODEC-DEC-1` on the code that exists
  because of that requirement; a requirement that needs no code of its own is
  listed in a `// req-none: <ID> — <why>` comment in `index.ts`.

`trace` follows the links from a requirement to its code and tests, or from a
file and line back to requirements.

## Commands

```
node <workflow>/tools/specgraph.ts --root <project> [--json] <command>
```

| Command | Does |
|---|---|
| `status [--verbose]` | unit staleness (`missing`, `stale-body`, `stale-dep`, `recheck`, `fresh`); for a `stale-body` unit, the requirement IDs changed, added and removed and the sections changed; patch counts and changed-fraction warnings, graph validation, build order, authored records and open holes; `--json` also gives each node's `world` and each unit's `changes` |
| `check [id...] [--allow-unlocked-changes]` | constraint checks and unit tests (default: every unit in `gen/`); a locked unit whose files differ from `lock.json` fails (HAND-EDIT) |
| `plan <id>` | read-only, for a `stale-body` unit: the changed, added and removed requirement IDs, the checks to regenerate, the code to re-check, whether vector data must be re-extracted, and the verdict (selective path available, or full regeneration required, with the reasons and the dependants to recheck) |
| `redfirst <id>` | after the checks for the changed IDs were regenerated and before any code is: run the unit's tests against the old code, write `gen/<id>/redfirst.json`, print captured / not captured / unrelated failures; refuses unless the unit is `stale-body`, its implementation files match the lock and `plan` allows the selective path |
| `lock [--selective \| --clarification] <id>` | write `gen/<id>/lock.json`, only if `check <id>` passes and no blocking hole is open for the unit. Full lock: resets the generation. `--selective`: needs a captured `redfirst.json` for the current node (or, with the node unchanged, a unit in `recheck`), an unchanged contract, the thresholds; adds a patch. `--clarification`: needs no implementation file changed and an unchanged contract; keeps the generation |
| `recheck [id...]` | after a constraint or a dependency's contract changed: run checks and tests; on success rewrite only the lock's constraint and dependency hashes (default: every unit in `recheck` and every `stale-dep` unit whose dependencies are fresh, in build order) |
| `trace <REQ-ID \| path[:line]>` | requirement ↔ code and tests |
| `impact <id...>` | blast radius of a decision, upstream record, hole, requirement or node id: requirements, tests and code files |
| `holes [--owner] [--all]` | open holes by class, with applied and pending units (`--all`: resolved too; `--owner`: what needs the owner) |
| `fetch-upstream [name...]` | clone the sources in `spec/sources.json` at their pinned commits into `.upstream/<name>/` |
| `upstream-hash <name>:<path> <a>-<b>` | sha256 of lines a..b of `.upstream/<name>/<path>`, for upstream records |

`--json` gives machine-readable output; `-h` prints the usage. Two more tools
take `--root` too: `specgraph-svg.ts` draws the graph as an SVG, and
`specgraph-explorer.ts [out.json]` writes `spec/explorer-data.json`, the data
for an interactive viewer page (units, constraints, requirements with their
code and tests, decisions, upstream records, holes). With the package scripts
above these are `npm run spec:status`, `npm run check`,
`npm run spec:lock -- <id>`, and so on.

## Status

What the tool enforces today:

- **graph validity**: frontmatter and required sections of every node and
  record, unique and well-formed IDs, `depends` that exist and have no cycle,
  `affects`, `about` and `applied` references that resolve, evidence files
  that exist, decision statuses, hole classes and `world` values from the
  fixed lists, `blocks-reason` where an open hole overrides its class,
  upstream sources listed in `spec/sources.json`, `spec/config.json`
  thresholds, upstream hashes against the clones when present;
- **staleness** by node hash and by the contract hash of each dependency,
  `recheck` when an in-scope constraint changed since the lock, and, per
  requirement and per section, what changed in a `stale-body` node;
- the **mechanical constraint checks** (imports and boundaries, exported
  surface versus contract, typecheck, erasable syntax, casts, clocks and
  randomness, presence of an `NQ-1` test, traceability in both directions),
  plus the unit's tests;
- **lock refusal** while `check` fails or a blocking hole (by class, or by
  override) is open for the unit;
- the **selective path's gates**: the red-first evidence (`redfirst` runs the
  regenerated checks on byte-identical old code and records which changed
  IDs failing tests capture; `lock --selective` requires that record, for the
  node as it now stands, with the verdict captured); an unchanged contract
  for `redfirst`, `lock --selective` and `lock --clarification`; no
  implementation change for `lock --clarification`; the thresholds
  (`maxPatches` and `maxChanged` refuse, `warnPatches` and `warnChanged`
  warn), and the warning for changed files that cite none of the changed IDs;
- **recheck** without regeneration, after a constraint change or a
  dependency's contract change, refusing on drift, on a dependency that is
  not fresh, or on failure;
- **hand-edit detection** against `lock.json`;
- **impact, trace, plan and hole queries**, and **fetch-upstream**;
- **process hygiene**: a unit's tests run in a process group of their own,
  which is killed when the run ends or times out, so nothing a test started
  outlives it.

What is convention, carried by the briefs and the coordinator, not enforced:

- the declaration of an edit as a clarification or a behaviour change, and
  the items of "When this path does not apply" that the tool cannot see
  (properties over all inputs, resource bounds, removed behaviour), and that
  a full lock follows only a full generation;
- in the selective path: that the checks were regenerated by an agent who did
  not read the code (the tool sees only that the implementation files are
  unchanged when `redfirst` runs), that only the code citing the failing
  requirements was regenerated (`lock --selective` warns about other changed
  files but accepts them), and the narrow adversarial pass before the lock;
- running mutation testing, the adversarial loop, and the rule that a unit is
  locked only after a round that finds nothing;
- the blindness between roles (implementer never reads checks, check writer
  never reads implementation, adversaries write nothing in the project, the
  adjudication reviewer sees no coordinator messages);
- that every ruling is recorded as a hole, and the adjudication review;
- the promotion of `adv-` tests;
- what each decision status and each `world` value means, and that
  `world: open` is backed by a decision record;
- what the scaling test measures (the tool checks only that an `NQ-1` test
  exists), and the insertion-order clause of `DET-1`.
