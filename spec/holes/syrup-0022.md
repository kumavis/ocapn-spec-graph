---
id: syrup-0022
kind: hole
about: [SYRUP-DEC-3, SYRUP-DEC-9, SYRUP-DEC-12, SYRUP-DEC-13, SYRUP-DEC-14, SYRUP-DEC-16, SYRUP-DEC-17]
found-by: spec-author
class: decision
status: resolved
blocks: false
evidence: []
---
# Should decoders accept whitespace between tokens?

This is Q1 of the syrup node (decision D4). Notation.md's sentence literally
allows SP, HT, CR and LF between tokens. The node rejects them so that the
decoder accepts exactly the canonical encodings.

| Input | Today (strict) | Lenient reading |
|---|---|---|
| M3, `2074` (` t`) | `UNEXPECTED_BYTE` @0 | `true` |
| M4, `[ 1+]` | `UNEXPECTED_BYTE` @1 | `[1n]` |
| M5, `[1+ ]` | `UNEXPECTED_BYTE` @3 | `[1n]` |
| M7, `t` LF | `TRAILING_BYTES` @1 | `true` |
| P20 | throws | accepted |

The lenient reading would also change these requirements:
- SYRUP-DEC-3, SYRUP-DEC-9, SYRUP-DEC-12 to SYRUP-DEC-14 and SYRUP-DEC-16;
- SYRUP-DEC-17 must weaken to "`encode(decode(b))` is the canonical form of
  `b`";
- SYRUP-DEC-14 must compare re-encoded keys, not raw input slices.

## Resolution

The owner decides, and the answer is recorded as a decision node that affects
these IDs. If the answer is "accept", the vectors above flip, and a vector
`[1+ 2+]` → `[1n, 2n]` whose re-encoding is `[1+2+]` tells the two forms of
DEC-17 apart.

Resolved by the owner (2026-11-25): rejection is correct; decision
`reject-syrup-whitespace` is now `decided`. No requirement changes. The
distinguishing vectors already exist (M3-M5, M7, P20).
