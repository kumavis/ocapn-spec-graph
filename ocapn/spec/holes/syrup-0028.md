---
id: syrup-0028
kind: hole
about: [SYRUP-ENC-5, SYRUP-ENC-6]
found-by: adversary-checks
class: check-gap
status: open
blocks: false
evidence: [spec/holes/evidence/syrup/mutation-2026-12-06/kill-SYRUP-ENC-5.test.ts]
---
# No check encodes U+0080, the first code point whose UTF-8 form is two bytes

Mutants `cmp-c9dbfb6e` (`encode.ts:89`, `c < 0x80` → `c <= 0x80`) and
`num-85868423` (same line, `0x80` → `0x81`) survive the full mutation run of
2026-12-06. Both count U+0080 as a one-byte UTF-8 sequence, so `encode` of a
string or symbol containing it writes a length one too small and a truncated
payload. No check encodes a string or symbol containing U+0080.

The killing test asserts that `encode('\u0080')` is the bytes `32 22 c2 80`,
that `encode(symbol('\u0080'))` is `32 27 c2 80`, that `encode('a\u0080b')`
is `34 22 61 c2 80 62`, and that `decode(encode('\u0080'))` is `'\u0080'`.
It fails on both mutants and passes on the locked unit.

## Resolution

Port the killing test into `gen/syrup/check/` as an `adv-` check, and promote
it into the node as a vector or a stated property at the node's next
revision.
