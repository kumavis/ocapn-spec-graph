---
id: reject-noncanonical-nan
kind: decision
status: decided
affects: [SYRUP-DEC-8, SYRUP-DEC-17, SYRUP-PREFIX-4, CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6]
sources: [upstream:model-float64, upstream:notation-float64, syrup#D5, syrup#Q2, divergences#8]
---
# Reject non-canonical NaN encodings

## Decision

Only `D 7f f8 00 00 00 00 00 00` decodes to NaN; any other NaN bit pattern is
NON_CANONICAL_NAN, tested on the input bytes. Chosen by the syrup author (D5)
against the PM's recommendation (item 8: accept any NaN and collapse it) and
Model.md's "any concrete NaN representation may validly round trip".

Triage: needs-owner — contradicts Model.md's "any concrete NaN representation may validly round trip".

## Alternatives

- **Accept any NaN and collapse it to the single NaN (item 8)**: SYRUP-DEC-8
  loses NON_CANONICAL_NAN and SYRUP-PREFIX-4 its trigger; SYRUP-DEC-17 weakens;
  a signed value carrying such a NaN re-encodes to different bytes, so
  CRYPTO-VER-5, MSG-RT-1 and MSG-SIG-6 need the "verify over re-encoding"
  caveat. Vectors M21-M24, M63-M75, P25 flip. Not chosen: it breaks the
  bijection.

## Endo

Endo rejects every NaN except the canonical bit pattern, and it tests the input bytes:
`packages/ocapn/src/syrup/decode.js:35` `const canonicalNaN64 = freeze([0x7f, 0xf8, 0, 0, 0, 0, 0, 0]);`
and `decode.js:242-245` `if (Number.isNaN(value)) {` … `if (!bufferReader.matchAt(start, canonicalNaN64)) {`
… `Non-canonical NaN at index ${start} of Syrup ${name}`. The test
`packages/ocapn/test/syrup/decode.test.js:81-108` rejects `D ff f8 00 00 00 00 00 00`. The error is a
plain `Error` with no code, wrapped in a `cause` chain by `codec.js:49-62`. The same function also
rejects -0 bytes (`decode.js:236-241` "Non-canonical zero"), which our SYRUP-DEC-8 accepts.

Endo-verdict: same
Endo-change: none for NaN. (Endo's -0 rejection on decode is a separate difference from SYRUP-DEC-8 and Model.md, reported separately.)

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
