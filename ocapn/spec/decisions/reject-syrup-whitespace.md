---
id: reject-syrup-whitespace
kind: decision
status: decided
affects: [SYRUP-DEC-3, SYRUP-DEC-9, SYRUP-DEC-12, SYRUP-DEC-13, SYRUP-DEC-14, SYRUP-DEC-16, SYRUP-DEC-17, CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6, LOC-RT-2]
sources: [upstream:notation-notation-of-the-notation]
---
# Syrup decoding skips no byte: SP, HT, CR and LF are errors wherever they occur

## Decision

No byte of the input is skipped (SYRUP-DEC-9). SP, HT, CR and LF are handled
like any other byte that cannot start a value: where a value, a list element,
a record label or field, or a struct key or value may begin, they throw
`UNEXPECTED_BYTE` at their offset (SYRUP-DEC-3, SYRUP-DEC-12, SYRUP-DEC-13,
SYRUP-DEC-14); after a complete top-level value, `decode` throws
`TRAILING_BYTES` (SYRUP-DEC-16). Vectors M3, M4, M5, M7 and P20.

Reason: with no byte skipped, an accepted byte string is exactly what
`encode` writes for its value (SYRUP-DEC-17), so a signature verified over
the re-encoding of a decoded value covers the bytes received (CRYPTO-VER-5,
MSG-SIG-6), and decoded messages and locators re-encode to their input
(MSG-RT-1, LOC-RT-2). Notation.md's section "Notation of the Notation"
(upstream `notation-notation-of-the-notation`) says: "Both grammars ignore
arbitrary ASCII space (SP), tab (HT), carriage return (CR), and line feed
(LF) characters between tokens." That section lists the conventions in which
the grammars are written down (`literal`, `*`, `+`, `?` and so on); this
spec reads the sentence as part of those conventions, describing how grammar
text may be laid out, and not as a rule that a decoder accepts whitespace in
a byte string. Read the other way, it departs from the pinned text: a peer
that writes whitespace between tokens gets `UNEXPECTED_BYTE` or
`TRAILING_BYTES`. Endo's Syrup reader at endojs/endo 04974c8 (read from
source) rejects whitespace as an unexpected character, so no message
exchanged with Endo carries it.

## Alternatives

- **Skip SP, HT, CR and LF between whole values and before closers**:
  SYRUP-DEC-3, SYRUP-DEC-9, SYRUP-DEC-12, SYRUP-DEC-13, SYRUP-DEC-14 and
  SYRUP-DEC-16 change; SYRUP-DEC-14 must compare re-encoded keys rather than
  input slices; M3 to M5, M7 and P20 decode. Several byte strings then decode
  to one value, so SYRUP-DEC-17 holds only up to re-encoding and CRYPTO-VER-5,
  MSG-RT-1, MSG-SIG-6 and LOC-RT-2 lose the equality between received and
  re-encoded bytes. The grammar also does not say whether a length prefix and
  its payload are separate tokens, so two decoders following this reading
  could disagree on `3: abc`.
