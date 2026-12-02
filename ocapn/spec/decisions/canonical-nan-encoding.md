---
id: canonical-nan-encoding
kind: decision
status: decided
affects: [SYRUP-ENC-4, SYRUP-ENC-12]
sources: [upstream:model-float64, upstream:notation-float64]
---
# encode writes every NaN as the 9 bytes D 7f f8 00 00 00 00 00 00

## Decision

`encode` writes every `number` that is a NaN, whatever its sign bit and
payload bits, as exactly `D 7f f8 00 00 00 00 00 00` (SYRUP-ENC-4; vectors
V11, E3, E4). Two NaN keys in one struct therefore have byte-identical
encoded keys, and `encode` throws `DUPLICATE_KEY` (SYRUP-ENC-12; vector E9).
Every other `number`, -0 included, keeps its exact bits (SYRUP-ENC-3).

Reason: Model.md (upstream `model-float64`) says "OCapN collapses the complete
set of NaN values to a single abstract NaN" and "we encourage use of a
canonical representation for NaN. Concretely, the canonical NaN is
`0x7ff8_0000_0000_0000`"; Notation.md (upstream `notation-float64`) gives
`nan` as the bytes `44 7f f8 00 00 00 00 00 00`. With one encoding for the one
abstract NaN, the decoder can accept exactly that pattern
(`reject-noncanonical-nan`) and still decode everything `encode` writes, so
SYRUP-DEC-17 holds in both directions and a signature over a value containing
a NaN covers the same bytes on both sides. The output does not depend on
which NaN payload the JS engine happens to hold, which it may change when it
reads or stores a float. The choice goes beyond the pinned text, which only
encourages the canonical NaN, and every peer observes it: a NaN this unit
sends always arrives as those 8 bytes. The ocapn-test-suite's reference
encoder (`contrib/syrup.py` at 31f0b80) keeps a NaN's payload, so for a NaN
with a payload its bytes differ from this unit's (vectors E3, E4). Endo's
Syrup encoder at endojs/endo 04974c8 (read from source) writes every NaN as
the canonical bytes, and Endo's decoder rejects every other NaN pattern, so
the NaNs this unit sends are accepted there.

## Alternatives

- **Keep the NaN's sign and payload bits**: SYRUP-ENC-4 encodes the bits as
  given, E3 and E4 write `7ff8000000000001` and `fff8000000000000`, E9
  encodes instead of throwing, and SYRUP-ENC-12 loses its NaN example. The
  decoder rejects those patterns (SYRUP-DEC-8), so `decode(encode(v))` would
  fail for such a NaN and SYRUP-DEC-17 would break, and the bytes written
  would depend on the payload the engine keeps.
