---
id: regenerate-from-spec
kind: decision
status: decided
affects: [traceability, boundaries]
sources: []
---
# Code in gen/ changes only by regeneration from the spec, never by hand

## Decision

`gen/` is a build product of the spec. A wrong behaviour is corrected by
changing the node and regenerating the code it affects; generated code is
never edited by hand to differ from what the spec yields. Every requirement
therefore carries links to the code and tests that realise it: each ID
starts at least one test name and appears in a `// req:` comment, and no
link names an ID the spec lacks (TRACE-1 to TRACE-3). Checks import a unit
only through its `index.ts` (BOUND-3).

Reason: after any regeneration, the links let the tool find, for each
requirement, the code and tests that must change, and show a requirement
nothing realises; checks that import only `index.ts` keep working when a
unit's internals are rebuilt, so a regenerated unit is judged by the same
checks as the one before. A hand edit would carry a behaviour that the spec
does not state and that the next regeneration silently removes.

## Alternatives

- **Code maintained by hand, with the spec as its documentation**: the
  traceability and boundaries constraints, the locks and the regeneration
  checks lose their purpose, and spec and code can drift apart unnoticed.
