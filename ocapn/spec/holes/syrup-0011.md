---
id: syrup-0011
kind: hole
about: [SYRUP-DEC-1, SYRUP-DEC-2, SYRUP-STREAM-3]
found-by: checker
class: clarification
status: resolved
blocks: false
evidence: []
---
# LIMIT_SIZE vectors do not say which byte triggers the error

Vectors M55–M60, P17, P22 and P23 give `LIMIT_SIZE` and its offset `s + M`,
but not whether SYRUP-DEC-1 (reading byte `s + M`) or SYRUP-DEC-2 (the
declared end `e`) raised it. For `decode` the outcome is the same. For a
stream it is not, because SYRUP-STREAM-3 makes a different `push` fail in
each case:

- M55, `5"hello` with `maxValueBytes: 4`, is raised by DEC-2 at the `"`
  (index 1). Pushed as `5"` then `hello`, the *first* push throws.
- M56, `[1+2+]` with `maxValueBytes: 5`, is raised by DEC-1. The push that
  delivers byte s + M − 1 = 4 throws. Pushed as `[1+2` then `+]`, the second
  push throws, and pushed as `[1+2+` alone, that push throws.

A checker that derives stream splits from the M table has to work this out
itself. Found by the checker (the vectors could not be used directly).

## Resolution

Add a "trigger" column to these rows, saying `DEC-1 @ index i` or
`DEC-2 @ index t`, and add one S vector for each kind, using the splits
above.

Resolved (2026-11-26, syrup node revision 3): Tables M and P now give the trigger index T of every throwing row, naming DEC-1 or DEC-2 for each `LIMIT_SIZE`. Stream vectors S18 (DEC-2 split of M55), S19 and S20 (DEC-1 splits of M56); S7, S12, S13 also name the rule.
