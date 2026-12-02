---
id: syrup-ocapn-subset-only
kind: decision
status: decided
affects: [SYRUP-DEC-3, SYRUP-DEC-10, SYRUP-TYPE-1, SYRUP-ENC-13]
sources: [upstream:notation-value, upstream:syrup-sets, upstream:syrup-float, upstream:model-float64]
---
# Sets and single floats are UNSUPPORTED_TYPE and never written; the delimiters ( l d e are UNEXPECTED_BYTE

## Decision

The codec covers the nine types of Notation.md's concrete representation and
no other Syrup type. Wherever a value may begin, nested positions included,
the set opener `#` (0x23) and the single-float type byte `F` (0x46) throw
`UNSUPPORTED_TYPE` at that byte (SYRUP-DEC-3, SYRUP-DEC-10; vectors M45 to
M48), and `(`, `l`, `d` and `e` throw `UNEXPECTED_BYTE` (SYRUP-DEC-3; M44).
`SyrupValue` has no set or single-float form (SYRUP-TYPE-1): every `number`
encodes as a float64, and any other JS value, a `Set` included, is
`INVALID_VALUE` (SYRUP-ENC-13), so `encode` never writes `#` or `F`.

Reason: Notation.md (upstream `notation-value`) lists the concrete values as
"_concrete-boolean_ / _concrete-integer_ / _concrete-float64_ /
_concrete-symbol_ / _concrete-string_ / _concrete-byte-array_ /
_concrete-struct_ / _concrete-list_ / _concrete-record_", and Model.md
(upstream `model-float64`) says "OCapN provides no support for other
floating point precisions", so a decoded set or single float has no OCapN
meaning. The Syrup specification defines both (upstream `syrup-sets`: "The
record begins with a `#`, … and then finally ending with a `$`"; upstream
`syrup-float`: "serialized with an `F` followed by 4 octets"), so this unit
departs from full Syrup, and a peer sending either gets an error. The
distinct code lets a caller tell a valid Syrup value outside the subset
(`UNSUPPORTED_TYPE`) from bytes that are not Syrup at all
(`UNEXPECTED_BYTE`). Neither the pinned Syrup specification nor Notation.md
defines `(`, `l`, `d` or `e`. On its OCapN path Endo at endojs/endo 04974c8
(read from source) also rejects `#`, `F`, `(`, `l`, `d` and `e`, with errors
that carry no code, so neither side writes them to the other.

## Alternatives

- **Full Syrup, with sets and single floats**: SYRUP-TYPE-1 and SYRUP-ENC-13
  gain representations for both, SYRUP-DEC-3 and SYRUP-DEC-10 accept them,
  and M45 to M48 decode. The decoded values have no type in OCapN's model,
  and every layer above would have to reject them.
- **Accept the legacy delimiters `( l d e`**: SYRUP-DEC-3 gains a second
  grammar and M44 decodes. No pinned text defines that grammar.
