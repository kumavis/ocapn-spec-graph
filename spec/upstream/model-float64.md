---
id: model-float64
kind: upstream
source: ocapn:draft-specifications/Model.md
section: Float64
lines: 110-175
sha256: 21e400ddc0281e368639e842fb14fa99d03450d6e864f808c9a20f076b477059
affects: [SYRUP-ENC-3, SYRUP-ENC-4, SYRUP-ENC-12, SYRUP-DEC-8, SYRUP-DEC-10, SYRUP-DEC-17]
---
Float64 preserves -0 and infinities, collapses all NaNs to one (canonical 0x7ff8...), and supports no other precision.
