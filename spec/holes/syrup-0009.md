---
id: syrup-0009
kind: hole
about: [SYRUP-ENC-7, TS-1]
found-by: implementer
class: clarification
status: resolved
blocks: false
evidence: []
---
# SYRUP-ENC-7 defines well-formedness by an API the configured lib does not type

SYRUP-ENC-7 defines "not well-formed" as `String.prototype.isWellFormed` being
false. That method is ES2024, and the repository's `tsconfig.json` uses the
`es2023` lib, so a call to it fails TS-1 unless it is cast. The intent is
clear: a string is ill-formed if it contains a lone surrogate code unit. Found
by the generation-2 implementer. The pending list says "generation 2" only.

## Resolution

Define the rule by surrogate pairing, with no API named. A string is
well-formed iff:
- every code unit in 0xD800–0xDBFF is immediately followed by one in
  0xDC00–0xDFFF; and
- every code unit in 0xDC00–0xDFFF is immediately preceded by one in
  0xD800–0xDBFF.

The vectors that tell the boundaries apart are those in the killing test of
syrup-0017 (for example U+D7FF and U+E000 are accepted, while
`\uD800` and `\uDBFF􏰀` give `LONE_SURROGATE`). Add them to
table E.

Resolved (2026-11-26, syrup node revision 3): SYRUP-ENC-7 now defines well-formedness by surrogate pairing, naming no API. Vectors E49 (six well-formed boundary strings and symbols) and E55 (eight lone-surrogate cases).
