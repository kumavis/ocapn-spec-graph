---
id: reject-noncanonical-nan
kind: decision
status: needs-owner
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
