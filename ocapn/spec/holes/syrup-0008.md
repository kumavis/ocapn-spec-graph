---
id: syrup-0008
kind: hole
about: [SYRUP-ERR-3, SYRUP-DEC-1, SYRUP-DEC-2, SYRUP-OPT-2]
found-by: implementer
class: contradiction
status: resolved
blocks: true
evidence: []
---
# The LIMIT_SIZE offset s + M can exceed Number.MAX_SAFE_INTEGER

SYRUP-DEC-1 and SYRUP-DEC-2 give `LIMIT_SIZE` the offset `s + M`. SYRUP-ERR-3
requires an offset to be exactly the index named, as a non-negative integer
`number`. SYRUP-OPT-2 allows `maxValueBytes` up to `Number.MAX_SAFE_INTEGER`.
Take `createStreamDecoder({ maxValueBytes: Number.MAX_SAFE_INTEGER })` and push
the ASCII bytes `tt9007199254740992:`. The third value starts at s = 2. When
the terminator is read, e − s = 17 + 2^53, which is greater than M, so the
decoder throws `LIMIT_SIZE` with offset s + M = 2^53 + 1. That integer cannot be
represented as a `number`: the result rounds to 9007199254740992. The
requirement cannot be met for this input.

## Resolution

Cap the `maxValueBytes` range at 2^52 (the default is unchanged), and state in
SYRUP-ERR-3 that streams longer than `Number.MAX_SAFE_INTEGER − M` bytes are
outside the contract. Add these vectors:
- O: `decode(b, { maxValueBytes: 2 ** 52 + 1 })` → `RangeError`;
- S: the stream above with `maxValueBytes: 2 ** 52` → `LIMIT_SIZE` @
  `2 + 2 ** 52`, which is exact.

Resolved (2026-11-26, syrup node revision 3): `maxValueBytes` and the new `maxOutputBytes` are capped at 2^52 (SYRUP-OPT-2); SYRUP-ERR-3 states offsets are safe integers for every stream with |S| ≤ 2^52 − 1 and that longer streams are outside the contract (also in the Contract's closed-world bullet). Vectors S21 (`LIMIT_SIZE` @ 2 + 2^52, exact), O28 (2^52 + 1 and `MAX_SAFE_INTEGER` → `RangeError`); O9, M62, P24, S14 now use 2^52.
