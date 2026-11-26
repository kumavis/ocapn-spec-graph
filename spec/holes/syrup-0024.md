---
id: syrup-0024
kind: hole
about: [SYRUP-LIM-1]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Are the decode limit defaults right for interoperability?

This is Q3 of the syrup node. The defaults are `maxDepth` 128,
`maxIntegerDigits` 1024 and `maxValueBytes` 16 MiB. No other OCapN
implementation documents limits, and the upstream documents name none. A peer
that sends 129 nested lists (one more than V51), or a 16777217-byte value
(P17, `16777217:` → `LIMIT_SIZE` @16777216), is rejected by us and may be
accepted elsewhere.

## Resolution

The owner records the defaults as a decision node, ideally after asking
upstream or surveying Goblins and Endo. If they change, SYRUP-LIM-1 and
vectors V51, V52, M49, M52, M53, M58 and P17 move to the new boundary: one
vector at the limit that succeeds, and one just past it that fails.

Resolved (2026-11-26, syrup node revision 3): Settled by the owner's rulings on `syrup-limit-defaults` and `frame-size-default`: `maxValueBytes` (and the new `maxOutputBytes`) default to 268435456; depth 128 and 1024 digits stand as working choices (node Q3). SYRUP-LIM-1 updated; boundary vectors moved: M58/P17 (`268435447:` → `LIMIT_SIZE` @268435456), M76/P28 (`268435446:` → `TRUNCATED` @10 / `incomplete`), E77/E78, R2.

## Endo

See the `## Endo` sections of spec/decisions/syrup-limit-defaults.md and syrup-limits.md: Endo has no limits or defaults. Endo-verdict: silent.
