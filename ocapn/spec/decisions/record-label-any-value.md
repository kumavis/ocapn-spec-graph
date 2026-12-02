---
id: record-label-any-value
kind: decision
status: decided
affects: [SYRUP-DEC-13, SYRUP-ENC-10, SYRUP-ENC-13, SYRUP-HELP-4]
sources: [upstream:notation-record, upstream:syrup-records]
---
# A record's label may be any Syrup value; a record without a label, <>, is RECORD_MISSING_LABEL

## Decision

A record is `<`, its label, its fields, `>`, and the label is any
`SyrupValue`. `encode` writes the label's encoding after `<` whatever its type
(SYRUP-ENC-10) and walks it before the fields (SYRUP-ENC-13), and `record`
takes any `SyrupValue` as `label` (SYRUP-HELP-4). The decoder reads any value
at the label position, except that the byte `>` there throws
`RECORD_MISSING_LABEL` at its offset (SYRUP-DEC-13). Vectors V45 to V50
(symbol, string, integer and record labels) and M38 (`<>`).

Reason: Notation.md (upstream `notation-record`) says of a record's first
value "The first value is typically a symbol to multiplex the shapes and
behaviors implied by the record, but may be any value", with the example
`<"foo 1 2 3>` for `<3"foo 1+ 2+ 3+>`. Its grammar,
`_concrete-record_: < _concrete-field_* >`, admits zero values, but Syrup's
records section (upstream `syrup-records`) says "A record begins with a `<`,
then followed by the record label", and `SyrupRecord` has no representation
for a missing label; rejecting `<>` follows Syrup and departs from the
notation grammar's `*`. Every label CapTP defines is a symbol, so messages
and locators are unaffected by which other labels are admitted; the choice
is visible to peers that send other labels. Endo's Syrup reader at
endojs/endo 04974c8 (read from source) accepts only string, symbol and
byte-array labels and rejects `<>`; on its OCapN path it reads a byte-array
label as a string and ignores the label's type, so it takes
`<8"op:abort…>` and `<8:op:abort…>` as `op:abort`, and every label it writes
is a symbol. So the records Endo writes decode here, and a record with an
integer, boolean, float, list, struct or record label decodes here and is
rejected by Endo.

## Alternatives

- **Symbol labels only**: SYRUP-ENC-10, SYRUP-ENC-13, SYRUP-DEC-13 and the
  `label` parameter of `record` change; V46, V47 and V50 become errors, and
  Notation.md's `<"foo 1 2 3>` example is rejected.
- **String, symbol or byte-array labels only**: SYRUP-DEC-13 rejects the
  others, and SYRUP-ENC-10, SYRUP-ENC-13 and the `record` helper's type
  narrow; V47 and V50 become errors. This also departs from Notation.md's
  "may be any value".
- **Accept `<>`**: SYRUP-DEC-13 and the `SyrupRecord` type change (the label
  becomes optional), and M38 decodes. Syrup's records section gives every
  record a label, and every reader of `label` would have to handle its
  absence.
