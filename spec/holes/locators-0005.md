---
id: locators-0005
kind: hole
about: [LOC-LIM-2, NQ-2]
found-by: checker
class: clarification
status: resolved
blocks: false
evidence: []
---
# Deep nesting behaviour is checked but not required

Generation 1's checks assert that a Syrup value nested 100,000 deep gives
`WRONG_LABEL` or `NOT_RECORD` from `peerFromSyrup` and its siblings, not a
stack overflow. No requirement states this. LOC-LIM-2 says only "No
function's recursion depth depends on its input", and the Throws prose says
"no stack overflow". Under the adversarial-review rule, a test that asserts
behaviour no requirement states is a spec gap.

## Resolution

Add a requirement in place of the NQ-2 stand-in: "`peerFromSyrup`,
`sturdyRefFromSyrup` and `locatorFromSyrup`, given a value nested 100,000
containers deep (built iteratively), throw `WRONG_LABEL` when the nesting is
in the record label and `NOT_RECORD` when the value is a nested list. They
never throw `RangeError`." Add two F vectors built by the expressions
`let v = 1n; for (i < 1e5) v = record(v, [])` and the same with `v = [v]`.

Resolved (2026-11-26): new requirement LOC-LIM-3 (a value nested 100,000 deep gives `WRONG_LABEL` for label nesting and `NOT_RECORD` for list nesting, no stack overflow) with vectors F48 (label), F49 (list) and F50 (inside a sturdyref's peer field), built iteratively with `reduce`. `locatorFromSyrup` no longer exists (LOC-SYR-7 withdrawn).
