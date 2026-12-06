---
id: messages-0014
kind: hole
about: [MSG-REC-1, MSG-REC-2]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/messages/mutation-2026-12-06/kill-MSG-REC-1-MSG-REC-2-bytes32-too-short.test.ts]
---
# No check decodes a 31-byte value in a 32-byte field of desc:handoff-give or desc:handoff-receive

Mutants `num-a5ac5afe` (`desc.ts:78`, the lower bound of `gifterSide` moved
from 32 to 31) and `num-3e5f52fa` (`desc.ts:114`, the same for
`receivingSession`) survive the full mutation run of 2026-12-06. With each,
decoding accepts a 31-byte value in a field that MSG-REC-1 gives as exactly
32 bytes, where MSG-REC-2 requires `BAD_LENGTH`. The checks try only a
33-byte value for these fields.

The killing test builds the wire form of `desc:handoff-give` and of
`desc:handoff-receive` through the contracts of `syrup`, `crypto` and
`locators`, asserts that the well-formed values decode, and then, with a
31-byte value in turn as the give's session, the give's `gifterSide`, the
receive's `receivingSession` and the receive's `receivingSide`, asserts that
`descFromSyrup` throws a `MessageError` with code `BAD_LENGTH` for the
descriptor itself, for the descriptor inside a `desc:sig-envelope`, and that
`collectDescriptors` does for a list holding it. It fails on each of the two
mutants and passes on the locked unit.

## Resolution

Resolved (2026-12-06): the killing test is ported without a change to its
assertions as `gen/messages/check/adv-MSG-REC-1-MSG-REC-2-MSG-WALK-3-bytes32-too-short.test.ts`,
test "MSG-REC-1, MSG-REC-2, MSG-WALK-3: 31-byte bytes(32) fields of handoff-give / handoff-receive are BAD_LENGTH on decode", and locked with the unit (464 tests pass). It is an `adv-` check,
written by an agent that saw the code: it is to be promoted into the node as
vectors at the node's next revision.
