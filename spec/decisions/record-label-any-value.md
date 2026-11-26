---
id: record-label-any-value
kind: decision
status: decided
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

## Endo

The Syrup reader in Endo accepts only three label types: `packages/ocapn/src/syrup/decode.js:219-224`
`if (type === 'selector' || type === 'string' || type === 'bytestring') {` … `Syrup record labels must be
strings, selectors, or bytestrings` (citing ocapn/syrup#22). So integer, boolean, float, list, struct and
record labels are rejected. `<>` is also rejected, with a generic `Unexpected character ">"`
(`decode.js:107-111`), because the label read sees `>`. On the OCapN path,
`makeRecordUnionCodec` turns a bytestring label into a string and then ignores the label's type
(`packages/ocapn/src/syrup/codec.js:676-680` `labelInfo.type === 'bytestring' ? decodeBytestringLabel(labelInfo.value) : labelInfo.value;`).
So `<8"op:abort…>` and `<8:op:abort…>` are accepted as `op:abort`, which is the same as `<8'op:abort…>`.
Every label Endo writes is a selector (`packages/ocapn/src/codecs/util.js:32-38`). The debug codec reads
selector labels only (`packages/ocapn/src/syrup/js-representation.js:259`).

Notation.md: "The first value is typically a symbol … but may be any value."

Endo-verdict: conflicts-with-drafts
Endo-change: to match Endo, SYRUP-DEC-13 accepts only a string, symbol or byte-array label and rejects the rest (new error or UNEXPECTED_BYTE), and SYRUP-ENC-10/13 and the `record` helper type narrow the label. That changes the contract types. RECORD_MISSING_LABEL stays.

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo differs because it follows an older dialect or is narrower than the drafts; the drafts win, so the working choice stands.
