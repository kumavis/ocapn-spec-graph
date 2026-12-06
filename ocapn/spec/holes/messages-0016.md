---
id: messages-0016
kind: hole
about: [MSG-TYPE-1]
found-by: adversary-checks
class: clarification
status: open
blocks: false
evidence: []
---
# The node does not say whether the decoder object createFrameDecoder returns is frozen

Mutant `call-e1de10bd` (`frame.ts:261`, `Object.freeze` removed from the
object `createFrameDecoder` returns) survives the full mutation run of
2026-12-06 and was classified `unpromised`. In the locked unit
`Object.isFrozen(createFrameDecoder(() => {}))` is `true`; with the mutant it
is `false`, and assigning to the decoder's `push` property replaces the
method.

MSG-TYPE-1 requires the typed operations and descriptors that functions
return to be frozen. No requirement says whether the frame decoder object is
frozen. A caller that hands the decoder to other code and relies on that code
being unable to replace `push` or `pending` depends on the unstated
behaviour.

## Resolution

Proposed: the node states, next to MSG-TYPE-1 or in the frame decoder's
requirements, that the object `createFrameDecoder` returns is frozen, with a
vector for it. To be applied at the node's next revision.
