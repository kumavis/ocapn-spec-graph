---
id: syrup-0017
kind: hole
about: [SYRUP-ENC-7]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/SYRUP-ENC-7.surrogate-boundaries.test.ts, spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# Checks have no edge cases at the surrogate-range boundaries

Eight mutants of the surrogate checks at `encode.ts:65–68` survive: m0474,
m0514, m0515, m0517, m0525, m0526, m0646 and m0720. They shift a bound
(0xd800 → 0xd7ff, 0xdfff → 0xe000, 0xdc00 → 0xdc01 / 0xdbff, `>=` → `>`) or
delete the lone-trail guard.

The killing test checks both strings and symbol names.

| Input | Expected |
|---|---|
| U+D7FF; U+E000; D800 DC00; DBFF DFFF; `a` D7FF `b` E000 `c`; U+FFFF | encodes to its UTF-8 |
| DC00 DC00; DFFF; DBFF; D800 DBFF; D800 E000; D800 D7FF; DBFF DBFF DC00; `x` DC00 DC00 `y` | throws `LONE_SURROGATE` with `offset` undefined |

## Resolution

Add the test to `gen/syrup/check/`, and add these strings as E vectors (see
also syrup-0009). It kills all eight mutants.

Resolved (2026-11-26, syrup node revision 3): Vectors E49 and E55 (strings and symbol names); SYRUP-ENC-7.
