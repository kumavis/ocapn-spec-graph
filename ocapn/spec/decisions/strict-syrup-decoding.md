---
id: strict-syrup-decoding
kind: decision
status: decided
affects: [SYRUP-DEC-4, SYRUP-DEC-5, SYRUP-DEC-14, SYRUP-DEC-16, SYRUP-DEC-17, SYRUP-TYPE-5, SYRUP-ERR-2, SYRUP-PREFIX-4, CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6, MSG-FRAME-4, LOC-RT-2]
sources: [upstream:syrup-overview, upstream:notation-integer, upstream:syrup-dictionaries]
---
# Syrup decoding accepts only canonical encodings: leading zeros, 0-, unsorted or duplicate struct keys and trailing bytes are errors

## Decision

The decoder accepts exactly the byte strings `encode` writes, so for every
accepted `b`, `encode(decode(b))` is byte-identical to `b` (SYRUP-DEC-17):

- a digit run that starts with `0` and has a second digit throws
  `LEADING_ZERO` at the run's start, for integers and for length prefixes
  alike (SYRUP-DEC-4; vectors M8, M10, M11, M12, P9);
- the run `0` followed by `-` throws `NEGATIVE_ZERO` (SYRUP-DEC-5; M9);
- each struct key's input bytes are compared with the previous key's by
  `compareBytes`: smaller is `UNSORTED_KEYS`, equal is `DUPLICATE_KEY`, at the
  key's start (SYRUP-DEC-14; M32 to M36, P15, P27), so decoded entries are in
  ascending order of their encoded keys (SYRUP-TYPE-5);
- `decode` throws `TRAILING_BYTES` when bytes follow the value
  (SYRUP-DEC-16; M6, M61), and so does a frame payload holding more than one
  value (MSG-FRAME-4).

Each error is reported where the single left-to-right pass meets it
(SYRUP-ERR-2), with the trigger index of SYRUP-PREFIX-4. Whitespace and NaN
bit patterns are decided in `reject-syrup-whitespace` and
`reject-noncanonical-nan`.

Reason: with one accepted encoding per value, verifying a decoded value by
re-encoding it checks exactly the bytes the signer signed (CRYPTO-VER-5,
MSG-SIG-6), decoded messages and locators re-encode to their input
(MSG-RT-1, LOC-RT-2), and bytewise comparisons of encodings, such as the
crossed-hellos comparison and struct key order, cannot be confused by
alternate spellings of one value. The pinned texts define only the canonical
form: Syrup's overview (upstream `syrup-overview`) says "A serialized Syrup
structure is canonicalized; the same data thus always serializes to the same
set of octets"; Notation.md's integer grammar (upstream `notation-integer`)
is `( 0 / ( 1 - 9 ) _digit_* )`; Syrup's dictionaries section (upstream
`syrup-dictionaries`) sorts entries "by first serializing all keys to their
respective Syrup values". None of them says a decoder must reject other
forms, so rejecting them goes beyond the pinned text, and a peer that sends
a non-canonical form gets an error. Endo at endojs/endo 04974c8 (read from
source) accepts leading zeros in integers and lengths and `0-` (`007+` gives
7n, `03"abc` gives "abc"), and reads bytes after a value as the next
message; it rejects unsorted and duplicate struct keys, but orders keys by
JS string comparison of the raw key strings. So Endo writes
`{2"aa1+1"b2+}`, which this unit rejects as `UNSORTED_KEYS` (M33), and
rejects the canonical `{1"b1+2"aa2+}` (V40) that this unit writes: a struct
whose string keys sort differently under the two orders cannot pass between
them in either direction.

## Alternatives

- **Accept non-canonical forms and decode them to the same value**:
  SYRUP-DEC-4, SYRUP-DEC-5, SYRUP-DEC-14 and SYRUP-DEC-16 lose
  `LEADING_ZERO`, `NEGATIVE_ZERO`, `UNSORTED_KEYS` and `TRAILING_BYTES`;
  M6, M8 to M12, M32 to M34, P9 and P15 decode; SYRUP-DEC-17 weakens to "re-encodes
  to the canonical form", and CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6 and LOC-RT-2
  no longer hold. Two byte strings for one value would let a signature
  verified over the re-encoding differ from the bytes received.
- **Order struct keys by JS string comparison of the key strings**:
  SYRUP-ENC-11, SYRUP-DEC-14 and SYRUP-TYPE-5 change; V40 and M33 swap
  outcomes. This changes the wire format and departs from Syrup's sorting
  rule, which compares serialized octets.
