# Spec

This directory is the source of the project. Everything under `gen/` is a build
artifact of it and is thrown away and regenerated when the spec changes.

**Rule: code is never fixed by hand.** If behaviour is wrong, either

- the generated code violates the spec — a check fails — so regenerate it; or
- the code satisfies the spec and is still wrong — so the spec is wrong or
  silent; change the spec, then regenerate.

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

## Authored nodes

Behaviour nodes are derived text: an agent wrote them from the inputs below.
The inputs are **authored nodes**. They are the only places a human decision
or an external fact enters the graph, and each carries `affects` edges to what
was derived from it. `npm run spec:impact -- <id>` follows those edges.

**Decision** (`spec/decisions/<id>.md`) — one choice between legitimate
alternatives.

```
---
id: swiss-num-bytes
kind: decision
status: decided        # decided:     the owner chose
                       # convention:  chosen by an agent; internal shape or style, no effect on the wire,
                       #              no credible alternative. Recorded so requirements have a reason.
                       # needs-owner: chosen by an agent as a working default, but it departs from or
                       #              goes beyond upstream, affects interoperability or security, or
                       #              sets a limit a peer can hit. Stands until the owner rules.
                       # open:        no working choice yet
affects: [LOC-VAL-6, MSG-REC-1]     # requirement IDs; a bare node id means the whole node
sources: [upstream:locators-sturdyref, divergences#47]
---
# Title
## Decision
## Alternatives      (each with what would change)
```

**Upstream** (`spec/upstream/<id>.md`) — one section of a pinned external
document.

```
---
id: captp-op-deliver
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: op:deliver            # heading text at the pinned commit
lines: 578-671
sha256: <hash of those lines>  # changes when upstream changes
affects: [MSG-REC-1, MSG-REC-2]
---
One-line summary.
```

## Holes

A **hole** (`spec/holes/<id>.md`) is a finding against the spec, the code or
the checks. Holes are not normative and never invalidate a unit.

```
---
id: syrup-0007
kind: hole
about: [SYRUP-STREAM-6]        # requirement IDs or node ids
found-by: adversary-code       # spec-author | tool-builder | implementer | checker | adversary-code | adversary-checks | differential
class: contradiction           # see table
status: open                   # open | resolved
blocks: false                  # true: the unit may not be locked while this is open
evidence: [spec/holes/evidence/syrup/x.test.ts]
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
hole seen in two nodes is lifted into a constraint; resolved holes stay, so a
requirement can be traced to why it exists. `npm run spec:holes` lists the
open ones; `--owner` lists only those that need the owner.

## Behaviour node format

Frontmatter is `key: value` lines; a list is either inline (`[a, b]`) or a
block of `  - item` lines; `#` starts a comment. Section headings must be
spelled exactly as below. Subheadings (`###`) are allowed inside any section.

```
---
id: syrup
kind: behaviour
depends: []                 # node ids; only their contracts may be used
upstream: [ocapn:draft-specifications/Notation.md]   # repo:path, see upstream.md
prefix: SYRUP               # optional; requirement-ID prefix, default is the id upper-cased
randomness: false           # optional; true lets the unit call node:crypto random functions (DET-2)
---
# Title

One paragraph: what this unit is for.

## Contract
The exact exported surface of gen/<id>/index.ts as a ```ts block of
declarations, plus prose for anything observable that types cannot say
(errors thrown, ordering, mutation, resource use).

## Requirements
- **SYRUP-INT-1** One testable statement per bullet. IDs are
  `<NODE>-<TOPIC>-<n>`, never renumbered, never reused.

## Vectors
Concrete input/output pairs, in a form a test can consume directly.

## Decisions
Where upstream is silent or contradicts itself: what we chose and why.
A decision is normative; the requirements must already reflect it.

## Open questions
Things the spec owner (a human) must settle. Each names the requirement IDs
that would change.
```

Requirements must be precise enough that two independent implementations agree
on every behaviour the node promises. **Closed world:** what a node's Contract
and Requirements do not state is outside the contract; callers must not depend
on it and checks must not assert it (decision `closed-world-contracts`).
Arguments are assumed to be genuine values of their declared types. A node says
"outside the contract" explicitly only where a reader would otherwise assume a
promise.

## Generated unit layout

```
gen/<id>/index.ts            exports exactly the contract, nothing else
gen/<id>/*.ts                internals
gen/<id>/check/*.test.ts     checks
gen/<id>/lock.json           written by the tool: hashes this unit was built from
```

Implementation and checks are written by **different agents, each seeing only
the spec** (the node, the contracts of its `depends`, the constraints). When
they disagree, that is a spec ambiguity: the spec is clarified and both are
regenerated.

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

Traceability, in both directions:

- every test name starts with the requirement ID(s) it checks:
  `test('SYRUP-INT-1: ...')`;
- implementation code carries `// req: SYRUP-INT-1` on the code that exists
  because of that requirement.

## Commands

- `npm run spec:status` — which units are stale, and why
- `npm run check` — typecheck, constraint checks, tests
- `npm run spec:lock -- <id>` — stamp a unit after its checks pass
- `npm run spec:trace -- <REQ-ID | path>` — requirement ↔ code/tests
