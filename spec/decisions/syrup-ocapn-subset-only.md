---
id: syrup-ocapn-subset-only
kind: decision
status: needs-owner
affects: [SYRUP-DEC-3, SYRUP-DEC-10, SYRUP-TYPE-1, SYRUP-ENC-13]
sources: [upstream:notation-value, upstream:syrup-sets, upstream:syrup-float, upstream:model-float64, syrup#D7, divergences#1]
---
# Only the Notation.md subset: no sets, no single floats, no csexp delimiters

## Decision

Sets (`#...$`) and single floats (`F`) are UNSUPPORTED_TYPE wherever a value
may begin and are never emitted; the legacy bencode/csexp delimiters `( l d e`
accepted by the reference readers are UNEXPECTED_BYTE. Chosen by the PM (item
1) and the syrup author (D7).

Triage: needs-owner — rejects sets, single floats and legacy delimiters that the reference readers accept.

## Alternatives

- **Full Syrup (sets and single floats)**: SYRUP-TYPE-1 and SYRUP-ENC-13 gain
  types, SYRUP-DEC-3/10 accept them. Not chosen: Notation.md is the normative
  subset and Model.md excludes other float precisions.
