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
spec/upstream.md        the table of pinned external sources (repository, commit, use)
spec/holes/<id>.md      findings; spec/holes/evidence/<unit>/ holds their test files
gen/<id>/index.ts       the generated unit: exactly the node's contract
gen/<id>/*.ts           its internals
gen/<id>/check/*.test.ts
                        its checks
gen/<id>/lock.json      written by the tool
.upstream/<repo>/       optional, not committed: clones of the pinned sources, so the
                        tool can verify upstream hashes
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
   "spec:trace":    "node ../workflow/tools/specgraph.ts --root . trace",
   "spec:impact":   "node ../workflow/tools/specgraph.ts --root . impact",
   "spec:holes":    "node ../workflow/tools/specgraph.ts --root . holes",
   "check":         "node ../workflow/tools/specgraph.ts --root . check",
   "spec:graph":    "node ../workflow/tools/specgraph-svg.ts --root .",
   "spec:explorer": "node ../workflow/tools/specgraph-explorer.ts --root ."
   ```

3. If the spec is derived from external documents, list them with their
   pinned commits in `spec/upstream.md` and provide a script that clones them
   into `.upstream/<repo>/` (the tool's notes suggest `tools/fetch-upstream.sh`).
4. Write the first behaviour node (`briefs/spec-author.md`) and run a full
   generation of it (below).

The tools need Node 22.18 or later (they run as TypeScript through type
stripping) and the `typescript` package (compiler API) available to them.

## Roles

| Role | Does | Brief |
|---|---|---|
| **Owner** | A human. Makes the decisions between legitimate alternatives; rules on `needs-owner` decisions and on holes of class `decision` and `upstream-gap`. | — |
| **Coordinator** | The session that runs the workflow: spawns the other roles, adjudicates findings from the spec, records holes, runs the tool, locks, commits. | `coordinator.md` |
| **Spec author / reviser** | Writes or revises a behaviour node from the authored inputs. | `spec-author.md`, `spec-reviser.md` |
| **Implementer** | Writes `gen/<id>/*.ts` from the spec alone; never reads the checks. | `implementer.md`, `selective-code.md` |
| **Check writer** | Writes `gen/<id>/check/` from the spec alone; never reads the implementation. | `check-writer.md`, `selective-checks.md` |
| **Adversarial reviewers** | Read everything, write nothing in the project; one attacks the code, one attacks the checks. | `adversary-code.md`, `adversary-checks.md`, `port-tests.md` |

`briefs/README.md` lists the briefs and when each is used. The blindness rules
are the point of the roles: implementer and check writer each see only the
spec, so a disagreement between them exposes a spec ambiguity instead of a
shared assumption; no agent reads another agent's scratch directory.

## Graph

Two kinds of node.

**Behaviour nodes** (`spec/nodes/<id>.md`) say what a unit does. Each owns
exactly one directory, `gen/<id>/`. A node may use other nodes only through
their *contract*, and only those listed in `depends`.

**Constraint nodes** (`spec/constraints/<id>.md`) say what must be true of
code. They own no code. Each has a `scope` (`all`, or a list of node ids) and a
mechanical check.

Invalidation:

| Change | What regenerates |
|---|---|
| A node's body (requirements, vectors, decisions) | that node's unit |
| A node's `## Open questions` section | nothing (it is not normative) |
| A node's `## Contract` section | that unit and every unit that depends on it |
| A constraint added or tightened | only the in-scope units that fail its check |
| A constraint loosened or removed | nothing |

## Changing a requirement

The table above is the coarse rule the tool enforces today: any edit to a
node's normative text marks the whole unit stale. This section is the process
for making a change cheaply when that is sound. **The tool does not yet
enforce it**; where a step is done by hand, it says so.

Every edit to a requirement is first declared as one of:

- **clarification**: the text changes, the promised behaviour does not;
- **behaviour change**: some input now has a different promised outcome. The
  edit must come with at least one vector that tells old from new (the same
  rule as for resolving a hole).

Then:

1. **Regenerate the checks** for the changed requirements only: the tests that
   cite those IDs, and any reference-model rule or generator in the check
   helpers that encodes the old rule. `spec:impact <IDs>` lists them. The
   check writer still sees the spec and the existing checks, never the
   implementation (`briefs/selective-checks.md`).
2. **Run the regenerated checks against the existing code** (red first).

   | Edit declared as | New checks on old code | Meaning | Next |
   |---|---|---|---|
   | behaviour change | some fail | the change is captured by a test | step 3 |
   | behaviour change | all pass | the checks did not capture the change | get a distinguishing test written; if none can be, regenerate the whole unit |
   | clarification | all pass | nothing promised has changed | step 5 |
   | clarification | some fail | it was a behaviour change after all, or the code was already wrong | treat as a behaviour change |

3. **Regenerate only the code that cites the failing requirements**
   (`// req:` comments; `spec:impact` lists the files). The implementer sees
   the spec and the existing implementation files, never the checks, and is
   responsible for the whole file it rewrites (`briefs/selective-code.md`).
4. **Run the whole unit's suite.** All green, including everything unrelated
   to the change.
5. **A narrow adversarial pass** aimed at the changed requirements (code and
   checks), then lock.

**When this path does not apply**, regenerate the whole unit and run the full
adversarial review instead:

- the requirement is a property over all inputs (round trip, split
  independence, "nothing else is thrown"): a finite test can pass on code that
  violates it;
- the requirement is a resource bound (time, memory);
- the `## Contract` section changes (dependants are re-checked regardless);
- the change removes behaviour, so that old tests may all still pass;
- the same unit has taken several selective changes since its last full
  regeneration. Code that survives many edits accumulates history; a clean
  rebuild from the spec is the remedy, and that it still passes is the proof
  the spec pins the behaviour.

Passing checks only prove what the checks cover. Mutation testing of suites
that were fully green has found real gaps every time it has been run, so step
5 is not optional.

Done by hand today: the tool has no per-requirement hashes, so `status` cannot
say which requirements changed, and `lock` re-runs everything. An
illustrative case: a blind check for `CODEC-DEC-3` disagrees with the code;
the owner rules on the reading; the node's text is clarified with a vector
that tells the readings apart; the regenerated `CODEC-DEC-3` tests fail on the
old code; the one file of `textcodec` carrying `// req: CODEC-DEC-3` is
regenerated; the whole suite passes; a narrow adversarial pass on
`CODEC-DEC-3` finds nothing; the unit is locked.

## Closed world

Requirements must be precise enough that two independent implementations agree
on every behaviour the node promises. **Closed world:** what a node's Contract
and Requirements do not state is outside the contract; callers must not depend
on it and checks must not assert it. This covers the incidental shape of what
a unit returns (where an error's fields live, prototypes, key order beyond
what a caller needs) and how a unit reads its arguments (receivers, overridden
methods, objects that only imitate a declared type). Arguments are assumed to
be genuine values of their declared types — every value of those types. A node
says "outside the contract" explicitly only where a reader would otherwise
assume a promise.

A project should record this rule as a decision of its own (for example
`closed-world-contracts`, status `decided`), so nodes and holes can cite it,
and revisit it for any unit whose surface is reachable by untrusted code:
there, how arguments are read is a real property and needs requirements.

## Authored nodes

Behaviour nodes are derived text: an agent wrote them from the inputs below.
The inputs are **authored nodes**. They are the only places a human decision
or an external fact enters the graph, and each carries `affects` edges to what
was derived from it. `spec:impact <id>` follows those edges. Authored nodes
are validated but never hashed into a lock: they are not normative for code.

**Decision** (`spec/decisions/<id>.md`) — one choice between legitimate
alternatives.

```
---
id: codec-reject-overlong
kind: decision
status: decided        # decided:     the owner chose
                       # convention:  chosen by an agent; internal shape or style, no effect on
                       #              interoperability, no credible alternative. Recorded so
                       #              requirements have a reason.
                       # needs-owner: chosen by an agent as a working default, but it departs from
                       #              or goes beyond upstream, affects interoperability or security,
                       #              or sets a limit a caller or peer can hit. Stands until the
                       #              owner rules.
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
source: codecspec:format.md      # <repo>:<path>; <repo> is listed in spec/upstream.md
section: Decoding                # heading text at the pinned commit
lines: 120-188
sha256: <hash of those lines>    # changes when upstream changes; specgraph upstream-hash computes it
affects: [CODEC-DEC-1, CODEC-DEC-3]
---
One-line summary.
```

Once a node exists, the node wins over upstream: upstream changes are adopted
by editing nodes, and `status` reports upstream records whose hash no longer
matches the clone in `.upstream/`.

## Holes

A **hole** (`spec/holes/<id>.md`) is a finding against the spec, the code or
the checks. Holes are not normative and never invalidate a unit.

```
---
id: textcodec-0007
kind: hole
about: [CODEC-DEC-3]           # requirement IDs or node ids
found-by: adversary-code       # spec-author | tool-builder | implementer | checker | adversary-code | adversary-checks | differential
class: contradiction           # see table
status: open                   # open | resolved
blocks: true                   # true: the unit may not be locked while this is open
evidence: [spec/holes/evidence/textcodec/dec-3.test.ts]
---
# Title
What was found: the readings and the input that tells them apart, or the
failing test / surviving mutant.
## Resolution      (proposed while open; what was done once resolved, with the
                    requirement IDs, vectors or decision it produced)
```

| Class | Meaning | Resolved by | Blocks |
|---|---|---|---|
| `contradiction` | requirements disagree, or one cannot be met | agent, reviewed | yes |
| `clarification` | intent is clear, text is not | agent | no |
| `outside-contract` | nobody may depend on it | agent, by declaring it | no |
| `decision` | two legitimate behaviours a caller could care about | the owner → a decision node | no, unless security-relevant |
| `upstream-gap` | the upstream documents do not say | the owner → a decision node | no |
| `code-fault` | code violates a clear requirement | regenerate | yes |
| `check-gap` | a faulty implementation passes the checks | a new check | no |

Rules: a resolved hole adds a vector or check that tells the readings apart; a
hole seen in two nodes is lifted into a constraint (or, while it is pending,
recorded once as a shared hole whose resolution is applied node by node); resolved holes
stay, so a requirement can be traced to why it exists. `spec:holes` lists the
open ones; `--owner` lists only those that need the owner, with the decisions
awaiting a ruling.

## Behaviour node format

Frontmatter is `key: value` lines; a list is either inline (`[a, b]`) or a
block of `  - item` lines; `#` starts a comment. Section headings must be
spelled exactly as below. Subheadings (`###`) are allowed inside any section.

```
---
id: textcodec
kind: behaviour
depends: []                 # node ids; only their contracts may be used
upstream: [codecspec:format.md]   # repo:path, see spec/upstream.md
prefix: CODEC               # optional; requirement-ID prefix, default is the id upper-cased
randomness: false           # optional; true lets the unit call node:crypto random functions (DET-2)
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
gen/<id>/lock.json           written by the tool: hashes this unit was built from
```

`lock.json` records the node's hash (normative text, without `## Open
questions`), the contract hash of each dependency, the hash of each in-scope
constraint and a hash of every file of the unit. A locked unit whose files
differ from it fails `check` (HAND-EDIT) unless `--allow-unlocked-changes` is
given while it is being regenerated.

Implementation and checks are written by **different agents, each seeing only
the spec** (the node, the contracts of its `depends`, the constraints). When
they disagree, that is a spec ambiguity: the spec is clarified and both are
regenerated.

### Full generation of a unit, step by step

1. **Spec.** An agent writes or revises the node from the authored inputs
   (decisions with their rulings, upstream sections, open holes), verifies
   every vector by code it ran, and re-reads the node as an implementer and as
   a test writer.
2. **Implementation and checks, in parallel and blind to each other.** The
   implementer reports every place the node promises something unclear; the
   check writer leaves a disagreeing test failing and reports it. A
   disagreement is adjudicated from the spec: regenerate the code, or fix the
   spec and regenerate what it touched.
3. **Adversarial review** (below): one reviewer attacks the code with its own
   reference model, one mutates the code to attack the checks.
4. **Findings become hole records**; gap-closing tests join the checks
   (`briefs/port-tests.md`); spec defects are fixed in the node.
5. **Lock**, by a person or agent other than the ones who wrote the unit,
   after running `status` and the unit's full check themselves.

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
(spec, code, checks) attack the unit. A finding counts only with mechanical
evidence:

| Target | Evidence | Outcome |
|---|---|---|
| Code violates a requirement | a failing test citing the requirement | test joins the checks; affected code regenerates |
| Checks miss a fault | a mutant of the code that the suite passes | a new check citing the requirement |
| Spec leaves behaviour unpinned, and a caller could reasonably depend on it | two readings + an input that tells them apart | the owner pins it or leaves it outside the contract |

A test that asserts behaviour no requirement states is not a finding against
the code; it is a spec gap. The loop repeats with fresh reviewers until a
round finds nothing, then the unit is locked.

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
| `status [--verbose]` | unit staleness (`missing`, `stale-body`, `stale-dep`, `fresh`), graph validation, build order, authored records and open holes |
| `check [id...] [--allow-unlocked-changes]` | constraint checks and unit tests (default: every unit in `gen/`); a locked unit whose files differ from `lock.json` fails (HAND-EDIT) |
| `lock <id>` | write `gen/<id>/lock.json`, only if `check <id>` passes and no blocking hole is open |
| `trace <REQ-ID \| path[:line]>` | requirement ↔ code and tests |
| `impact <id...>` | blast radius of a decision, upstream record, hole, requirement or node id: requirements, tests and code files |
| `holes [--owner] [--all]` | open holes by class (`--all`: resolved too; `--owner`: what needs the owner) |
| `upstream-hash <repo>:<path> <a>-<b>` | sha256 of lines a..b of `.upstream/<repo>/<path>`, for upstream records |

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
  `affects` and `about` references that resolve, evidence files that exist,
  decision statuses and hole classes from the fixed lists, upstream hashes
  against the clones when present;
- **staleness** by node hash and by the contract hash of each dependency, with
  notes when an in-scope constraint changed since the lock;
- the **mechanical constraint checks** (imports and boundaries, exported
  surface versus contract, typecheck, erasable syntax, casts, clocks and
  randomness, presence of an `NQ-1` test, traceability in both directions),
  plus the unit's tests;
- **lock refusal** while `check` fails or a blocking hole is open;
- **hand-edit detection** against `lock.json`;
- **impact, trace and hole queries**.

What is convention, carried by the briefs and the coordinator, not enforced:

- the selective red-first path for changing a requirement (the tool has no
  per-requirement hashes);
- the adversarial loop and the rule that a unit is locked only after a round
  that finds nothing;
- the per-role blindness (implementer never reads checks, check writer never
  reads implementation, adversaries write nothing in the project);
- who may lock, and that the locker ran `status` and `check` themselves;
- what each decision status means, and that a hole of a blocking class is
  marked `blocks: true` (the tool only warns);
- what the scaling test measures (the tool checks only that an `NQ-1` test
  exists), and the insertion-order clause of `DET-1`.
