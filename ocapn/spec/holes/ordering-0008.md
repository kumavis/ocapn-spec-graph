---
id: ordering-0008
kind: hole
about: [ORD-RECV-1, ORD-SEND-3]
found-by: spec-author
class: clarification
status: resolved
evidence: []
---
# op:deliver's field comments are narrower than its text

CapTP:575 gives `to-desc` the comment `; desc:export`, while CapTP:588-594
says it MUST be a `desc:answer` when pipelining. CapTP:578 allows
`resolve-me-desc` to be `desc:import-object | desc:import-promise`, while
CapTP:621-622 says it "is a `desc:import-object`".

## Resolution

Applied: the model follows the text: `to` is an export or an answer
(ORD-RECV-1), and a resolve-me-desc names a resolver, an object
(ORD-SEND-3). No vector distinguishes more: the model has no promise-valued
resolve-me.
