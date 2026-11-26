---
id: reject-syrup-whitespace
kind: decision
status: decided
affects: [SYRUP-DEC-3, SYRUP-DEC-9, SYRUP-DEC-12, SYRUP-DEC-13, SYRUP-DEC-14, SYRUP-DEC-16, SYRUP-DEC-17, CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6, LOC-RT-2]
sources: [upstream:notation-notation-of-the-notation, syrup#D4, syrup#Q1, divergences#7]
---
# Reject whitespace in Syrup input

## Decision

No byte is skipped: SP/HT/CR/LF anywhere is UNEXPECTED_BYTE or TRAILING_BYTES.
Chosen by the syrup author (D4) and confirmed by the owner. Notation.md line 41,
in its "Notation of the Notation" section, says "Both grammars ignore arbitrary
ASCII space (SP), tab (HT), carriage return (CR), and line feed (LF) characters
between tokens"; this is read as describing how the grammars are written down,
not as a rule that decoders accept whitespace on the wire.

## Alternatives

- **Skip SP/HT/CR/LF between whole values and before closers (item 7)**:
  SYRUP-DEC-3, 9, 12-14 and 16 change; SYRUP-DEC-17 weakens; SYRUP-DEC-14 must
  compare re-encoded keys, not input slices; the cross-node "decoded bytes
  equal re-encoded bytes" statements (CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6,
  LOC-RT-2) break. Vectors M3-M5, M7, P20 flip. Not chosen: it breaks the
  bijection, and it is unclear whether a length prefix and its payload are
  separate tokens.
