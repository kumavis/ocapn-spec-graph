---
id: syrup-0002
kind: hole
about: [SYRUP-ENC-14, SYRUP-ENC-15]
found-by: adversary-code
class: contradiction
status: open
blocks: true
evidence: []
---
# A cyclic value can fail with a code other than LIMIT_DEPTH

Pilot finding B1. SYRUP-ENC-14 says "A cyclic value throws `LIMIT_DEPTH`".
SYRUP-ENC-15 says that the first fault met in the depth-first walk is the one
reported, and that on reaching a value the walk first checks its validity
(step 1) and well-formedness (step 3). These two inputs satisfy both premises
but give different codes:

- `s = { kind: 'struct', entries: [] }; s.entries.push([s, 1n], [1n])`. Under
  ENC-15 step 1, the whole `entries` array is checked before any key is
  walked, and `[1n]` is not a 2-element array, so the result is
  `INVALID_VALUE`. Under ENC-14 it is `LIMIT_DEPTH`.
- `c = ['\uD800']; c.push(c)`. Under ENC-15 the first child is a lone
  surrogate, so the result is `LONE_SURROGATE` at depth 2. Under ENC-14 it is
  `LIMIT_DEPTH`.

Generation 2 follows ENC-15. The two requirements cannot both hold.

## Resolution

Restate the last sentence of ENC-14: "A cyclic value never loops or
overflows the stack. Unless the walk of SYRUP-ENC-15 meets another fault
first, it throws `LIMIT_DEPTH`." Add these E vectors:
- the two inputs above, expecting `INVALID_VALUE` and `LONE_SURROGATE`;
- `l = []; l.push(l)`, expecting `LIMIT_DEPTH`.
