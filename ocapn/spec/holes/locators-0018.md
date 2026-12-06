---
id: locators-0018
kind: hole
about: [LOC-DEF-1, LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4]
found-by: adversary-checks
class: check-gap
status: open
blocks: false
evidence: [spec/holes/evidence/locators/mutation-2026-12-06/kill-LOC-DEF-1-LOC-VAL-1-LOC-VAL-2-LOC-VAL-3-LOC-VAL-4-utf8-edges.test.ts]
---
# No check follows a high surrogate with U+E000, the first code unit above the low surrogates

Mutant `num-fabdec8d` (`text.ts:22`, `d > 0xdfff` → `d > 0xe000`) survives
the full mutation run of 2026-12-06. It takes a high surrogate followed by
U+E000 for a surrogate pair, so text that is not well-formed is accepted. The
checks follow a high surrogate only with another surrogate or an ASCII
character.

The killing test uses the strings U+D800 U+E000 and `a` U+DBFF U+E000 `b`,
asserts that `isWellFormed()` is `false` for each, and asserts that
`peerLocator` throws `BAD_TRANSPORT` with the string as transport,
`BAD_DESIGNATOR` with it as designator, and `BAD_HINT` with it as a hint key
and as a hint value. It fails on the mutant and passes on the locked unit.

## Resolution

Port the killing test into `gen/locators/check/` as an `adv-` check, and
promote it into the node as vectors at the node's next revision.
