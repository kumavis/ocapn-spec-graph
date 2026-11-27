---
id: syrup-0027
kind: hole
about: [SYRUP-DEC-7, SYRUP-OPT-2]
found-by: adversary-code
class: contradiction
status: open
blocks: false
blocks-reason: default limits (256 MiB) cannot reach it; only a caller raising maxValueBytes beyond the engine maximum string length can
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

Proposed: a string or symbol payload longer than 2^29 − 24 bytes is
`LIMIT_SIZE` at the token's start, checked before the payload is buffered (it
cannot be decoded whatever its content). State the number in the contract.
Add M and P vectors with a declared length just over it. Owner may prefer a
lower cap.
