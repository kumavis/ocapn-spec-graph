---
id: record-label-any-value
kind: decision
status: needs-owner
affects: [SYRUP-DEC-13, SYRUP-ENC-10, SYRUP-ENC-13, SYRUP-HELP-4]
sources: [upstream:notation-record, upstream:syrup-records, syrup#D9, divergences#10]
---
# A record label may be any value; a record without a label is an error

## Decision

The concrete record is `<` label value* `>` with the label any value (every
label CapTP uses is a Symbol); `<>` is RECORD_MISSING_LABEL. Chosen by the PM
(item 10, repairing Notation.md's defective concrete-record grammar) and the
syrup author (D9).

Triage: needs-owner — repairs Notation.md's defective grammar and decides which record encodings (e.g. <>) are accepted.

## Alternatives

- **Symbol labels only**: SYRUP-ENC-10/13, SYRUP-DEC-13 and the `record` helper
  type change; Notation.md's `<"foo 1 2 3>` example becomes invalid. Not
  chosen.
- **Allow `<>`**: SYRUP-DEC-13 and the SyrupRecord type change (no
  representation for a missing label). Not chosen.
