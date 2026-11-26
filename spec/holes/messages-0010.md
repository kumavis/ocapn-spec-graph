---
id: messages-0010
kind: hole
about: [MSG-FRAME-4]
found-by: checker
class: contradiction
status: resolved
blocks: false
evidence: []
---
# MSG-FRAME-4 said both "no size limit below N" and "never fails with LIMIT_SIZE"

The generation-2 implementer read "no size limit below N" as decoding the
payload with `maxValueBytes` equal to the frame limit. The check writer read
the parenthetical "a payload ... never fails with LIMIT_SIZE" as absolute. For
the stream `2:9:` (a 2-byte payload `9:` that announces a 9-byte byte array)
with a small frame limit, the first reading gives `SYRUP` with cause
`LIMIT_SIZE` and the second gives cause `TRUNCATED`. 428 of 429 checks passed;
this was the one disagreement.

## Resolution

Ruled for the parenthetical: the payload is decoded with `maxValueBytes` at
syrup's maximum (2^52), so a payload decode never reports `LIMIT_SIZE`; an
inner length that runs past the payload is `TRUNCATED`. MSG-FRAME-4 now says
so and names the `2:9:` case. The check `MSG-FRAME-4: a payload never fails
with LIMIT_SIZE` already pins it; `frame.ts` is regenerated.

Correction (2026-11-26, after the adversarial code review): the first ruling
said the payload decode "NEVER fails with LIMIT_SIZE". That was wrong, and the
error was the PM's: with `maxValueBytes` at 2^52, syrup still reports
`LIMIT_SIZE` for an inner length that ends beyond 2^52 (`18:99999999999999999:`).
The requirement now states both cases exactly; the code already behaved this
way and is unchanged. The reviewer's three tests expected `TRUNCATED` for
those inputs and were not added to the checks.
