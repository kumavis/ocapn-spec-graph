---
id: reject-noncanonical-nan
kind: decision
status: decided
affects: [SYRUP-DEC-8, SYRUP-DEC-17, SYRUP-PREFIX-4, CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6]
sources: [upstream:model-float64, upstream:notation-float64]
---
# Decoding accepts one NaN, 7f f8 00 00 00 00 00 00; every other NaN bit pattern is NON_CANONICAL_NAN

## Decision

After a `D` at index `p`, if the 8 bytes `p+1` to `p+8` encode a NaN
(exponent bits all ones, mantissa not zero) and are not exactly
`7f f8 00 00 00 00 00 00`, the decoder throws `NON_CANONICAL_NAN` with offset
`p` (SYRUP-DEC-8); its trigger index is `p + 8` (SYRUP-PREFIX-4). The test is
on the 8 input bytes, not on the decoded `number`: any difference in any bit,
the sign bit and the lowest mantissa bit included, is rejected (vectors
M21 to M24, M63 to M75, P25). Every other bit pattern, -0, the infinities and
subnormals included, decodes to the `number` with exactly those bits.

Reason: together with `canonical-nan-encoding` this keeps decoding a
bijection (SYRUP-DEC-17): a byte string is accepted only if `encode` writes
it back unchanged. So verifying a decoded value by re-encoding it checks the
received bytes (CRYPTO-VER-5), and a decoded message re-encodes to the bytes
that arrived (MSG-RT-1, MSG-SIG-6). The test must be on the input bytes
because a JS engine may change a NaN's payload when it reads the float, so
the decoded `number` cannot show a non-canonical NaN on every engine;
M63 to M75 set one bit in each float byte to catch a test on the `number`.
This departs from Model.md (upstream `model-float64`): "any concrete NaN
representation may validly round trip even if it results in a different
concrete representation". A peer that sends a NaN with another bit pattern,
which Model.md admits, gets `NON_CANONICAL_NAN` and the value is not decoded.
Endo's Syrup decoder at endojs/endo 04974c8 (read from source) also accepts
only the canonical bytes, tested on the input, so between Endo and this unit
a NaN is exchanged only in its canonical form.

## Alternatives

- **Accept any NaN and decode it to `NaN`**: SYRUP-DEC-8 loses
  `NON_CANONICAL_NAN` and SYRUP-PREFIX-4 that trigger; M21 to M24, M63 to M75
  and P25 decode to `NaN`; SYRUP-DEC-17 holds only up to re-encoding. A signed
  value holding such a NaN would re-encode to other bytes than those
  received, so CRYPTO-VER-5, MSG-RT-1 and MSG-SIG-6 would need a caveat and a
  signature made over the received bytes would fail `verifyValue`.
