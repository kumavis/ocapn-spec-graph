---
id: strict-unicode-text
kind: decision
status: needs-owner
affects: [SYRUP-ENC-5, SYRUP-ENC-7, SYRUP-DEC-7, LOC-URIP-9, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4, LOC-DEF-1]
sources: [upstream:model-string, upstream:model-symbol, upstream:notation-string, syrup#D8, divergences#9]
---
# Text must be well-formed Unicode; invalid UTF-8 is rejected, not repaired

## Decision

Lone surrogates fail on encode and in locator fields; invalid UTF-8 (overlong,
encoded surrogates, > U+10FFFF, truncated) fails on decode and in
percent-decoded URI parts. Nothing is normalised; a leading U+FEFF is content,
U+0000 and noncharacters are allowed, and the empty symbol is valid. Chosen by
the PM (item 9) and the syrup and locators authors.

Triage: needs-owner — decides which byte sequences are accepted as text, where a replacing decoder would differ.

## Alternatives

- **Replace invalid sequences with U+FFFD**: SYRUP-DEC-7 and LOC-URIP-9 lose
  their errors and the bijection breaks. Not chosen.
- **Strip a leading BOM / normalise to NFC**: SYRUP-ENC-5, SYRUP-DEC-7,
  LOC-URIP-9 and LOC-DEF-1 change; identities would collide. Not chosen.
