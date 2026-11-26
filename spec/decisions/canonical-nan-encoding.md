---
id: canonical-nan-encoding
kind: decision
status: needs-owner
affects: [SYRUP-ENC-4, SYRUP-ENC-12]
sources: [upstream:model-float64, upstream:notation-float64, syrup#D5, divergences#8]
---
# Every NaN encodes as 7ff8000000000000

## Decision

Whatever its sign or payload, a NaN is encoded as the canonical bytes, so two
NaN struct keys are duplicates. Chosen by the PM (item 8) and the syrup author
(D5); Model.md only "encourages" a canonical NaN.

Triage: needs-owner — goes beyond Model.md's "encourages" and fixes the bytes emitted for every NaN.

## Alternatives

- **Preserve NaN payload bits on encode**: SYRUP-ENC-4 changes and
  SYRUP-ENC-12's NaN-duplicate example no longer holds; JS engines may
  canonicalise payloads anyway. Not chosen.
