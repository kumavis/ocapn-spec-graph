---
id: reject-syrup-whitespace
kind: decision
status: default
affects: [SYRUP-DEC-3, SYRUP-DEC-9, SYRUP-DEC-12, SYRUP-DEC-13, SYRUP-DEC-14, SYRUP-DEC-16, SYRUP-DEC-17, CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6, LOC-RT-2]
sources: [upstream:notation-notation-of-the-notation, syrup#D4, syrup#Q1, divergences#7]
---
# Reject whitespace in Syrup input

## Decision

No byte is skipped: SP/HT/CR/LF anywhere is UNEXPECTED_BYTE or TRAILING_BYTES.
Chosen by the syrup author (D4), against both Notation.md's literal "both
grammars ignore ... between tokens" and the PM's recommendation (item 7: skip
SP/HT/CR/LF between values only, never emit).

## Alternatives

- **Skip SP/HT/CR/LF between whole values and before closers (item 7)**:
  SYRUP-DEC-3, 9, 12-14 and 16 change; SYRUP-DEC-17 weakens; SYRUP-DEC-14 must
  compare re-encoded keys, not input slices; the cross-node "decoded bytes
  equal re-encoded bytes" statements (CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6,
  LOC-RT-2) break. Vectors M3-M5, M7, P20 flip. Not chosen: it breaks the
  bijection, and it is unclear whether a length prefix and its payload are
  separate tokens.
