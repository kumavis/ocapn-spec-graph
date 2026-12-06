---
id: locators-0017
kind: hole
about: [LOC-DEF-1, LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/locators/mutation-2026-12-06/kill-LOC-DEF-1-LOC-VAL-1-LOC-VAL-2-LOC-VAL-3-LOC-VAL-4-utf8-edges.test.ts]
---
# No check puts U+07FF, the last code point whose UTF-8 form is two bytes, at a byte limit

Mutant `num-f6a1d442` (`text.ts:19`, `c < 0x800` → `c < 0x7ff`) survives the
full mutation run of 2026-12-06. It counts U+07FF as three UTF-8 bytes
instead of two, so a transport, designator, hint key or hint value made of
U+07FF that is exactly at its byte limit is rejected as too long. The checks
measure lengths with U+00E9, U+00F6 and code points from U+0800 up, never
with U+07FF.

The killing test asserts that `peerLocator` accepts a transport of 32 ×
U+07FF (64 bytes), a designator of 512 × U+07FF (1,024 bytes), and a hint
with such a key and such a value; that one more byte gives `BAD_TRANSPORT`,
`BAD_DESIGNATOR` and `BAD_HINT` respectively; and that `parseUri` accepts
`ocapn://` followed by 512 × `%DF%BF`, a full stop and 32 × `%DF%BF`. It
fails on the mutant and passes on the locked unit.

## Resolution

Resolved (2026-12-06): the killing test is ported without a change to its
assertions into `gen/locators/check/adv-LOC-DEF-1-LOC-VAL-1-LOC-VAL-2-utf8-length-boundaries.test.ts`,
test "LOC-DEF-1, LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4, LOC-URIP-7, LOC-URIP-10: U+07FF is 2 UTF-8 bytes at every byte limit", and locked with the unit (979 tests pass). It is an `adv-` check,
written by an agent that saw the code: it is to be promoted into the node as
vectors at the node's next revision.
