---
id: syrup-0023
kind: hole
about: [SYRUP-DEC-8, SYRUP-DEC-17]
found-by: spec-author
class: decision
status: resolved
blocks: false
evidence: []
---
# Should non-canonical NaNs be accepted and collapsed to NaN?

This is Q2 of the syrup node (decision D5). Model.md says that "any concrete
NaN representation may validly round trip", which suggests accepting any NaN
on decode. The node accepts only `7f f8 00 00 00 00 00 00`.

The input that tells the readings apart is M21, `44 7ff8000000000001` (a NaN
with a payload):
- strict (today): `NON_CANONICAL_NAN` @0;
- lenient: it decodes to `NaN`, and `encode(NaN)` gives `447ff8000000000000`,
  which differs from the input.

So the lenient reading breaks the byte-identical round trip of SYRUP-DEC-17
for floats. It affects SYRUP-DEC-8 and SYRUP-DEC-17, vectors M21–M24 and
M63–M75, and P25.

## Resolution

The owner decides, and the answer is recorded as a decision node. If the
answer is "lenient", DEC-17 gains an exception for NaN, and M21 becomes a
valid-decode vector with the expected re-encoding given.

Resolved (2026-11-26, syrup node revision 3): Settled by decision `reject-noncanonical-nan` (decided, owner ruling 2026-11-26): strict. No requirement changes; node D5 cites it; distinguishing vectors M21–M24, M63–M75, P25 stand.

## Endo

See the `## Endo` section of spec/decisions/reject-noncanonical-nan.md: Endo is strict (`Non-canonical NaN`, `packages/ocapn/src/syrup/decode.js:242-246`). Endo-verdict: same.
