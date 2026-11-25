---
id: shared-0008
kind: hole
about: [SYRUP-STREAM-2, SYRUP-STREAM-3, MSG-FRAME-5]
found-by: implementer
class: contradiction
status: open
blocks: true
evidence: []
---
# "Results do not depend on how S is split" vs discarding values on failure

Messages' pending list records that MSG-FRAME-5 says both:
- "Results … do not depend on how S is split into chunks";
- the failing call "returns nothing, discarding operations completed earlier
  in the same chunk".

Syrup has the same pair: SYRUP-STREAM-2 says "The values … do not depend on
how S is split", and SYRUP-STREAM-3 says the failing call "returns no values,
even values completed earlier in the same chunk". (The syrup instance was
noticed while migrating. It is not in syrup's pending list.)

The distinguishing input, in syrup, is S = `tx`:
- one chunk, `tx`: `push` throws `UNEXPECTED_BYTE` @1, and no value is ever
  returned;
- two chunks, `t` then `x`: the first push returns `[true]`, then the second
  throws.

The values returned differ, so the two sentences cannot both hold. Messages
behaves the same with a valid frame followed by a bad header byte.

## Resolution

In both nodes, restate split-independence as: "the sequence of values
returned before the failure, followed by every value completed in the failing
call, is the same for every split. The failing byte and the error code are
the same for every split. Which values the failing call discards depends on
the split." Lift the shared wording into a stream-decoder convention that
both nodes cite. Add the `tx` splits above as an S vector, and a
frame-decoder twin as an FR vector.
