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
on every observable behaviour a caller could depend on. Anything a caller could
depend on that is not stated is a spec gap.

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
| Spec leaves behaviour unpinned | two readings + an input that tells them apart | spec is clarified |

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
