---
id: syrup-0027
kind: hole
about: [SYRUP-DEC-7, SYRUP-OPT-2]
found-by: adversary-code
class: contradiction
status: resolved
evidence: []
---
# A well-formed string longer than the engine's maximum string length is reported as INVALID_UTF8

`maxValueBytes` may be raised to 2^52, and the frame limit to 2^30. A string or
symbol payload longer than V8's maximum string length (2^29 − 24 UTF-16 units,
about 512 MiB) is within those limits but cannot become a JS string, so no
conforming result exists. `decode` of a 536870889-byte ASCII string with
`maxValueBytes: 2 ** 30` throws `INVALID_UTF8` at offset 0, which mislabels
valid UTF-8. Default limits (256 MiB) cannot reach this.

## Resolution

Owner approved. Applied: a string or symbol payload longer than 2^29 − 24 bytes is
`LIMIT_SIZE` at the token's start, checked before the payload is buffered (it
cannot be decoded whatever its content). State the number in the contract.
Add M and P vectors with a declared length just over it. Owner may prefer a
lower cap.

Applied to SYRUP-DEC-7 (decode only; `encode` has no matching limit, as
SYRUP-DEC-7 and SYRUP-DEC-17 now state), vectors M77–M82 and P30–P32, through
the selective path (one patch, core.ts). MSG-FRAME-4 revised to name the
second `LIMIT_SIZE` exception.
