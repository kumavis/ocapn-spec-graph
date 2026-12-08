---
id: session-0020
kind: hole
about: [SES-ERR-4]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# The pinned draft defines `op:get`, `op:index` and `op:untag`, which the project does not implement

CapTP Specification.md:701-825 (record `captp-d05-op-get`, which covers
`op:index` and `op:untag` too) defines three pipelining operations. What
it asks of the receiver: for `op:get`, "export a promise at the answer
position specified by `new-answer-pos`. The promise should eventually
resolve to the value at the field specified by `field-name` ... If the
`receiver-desc` promise breaks, or the `field-name` is absent on the
eventual receiver, the promise breaks" (lines 735-741); for `op:index`, "a
promise should be exported at the answer position ... should eventually
resolve to the value at the index ... If ... the `index` is out of the
bounds of the receiver List, the promise should break" (lines 777-784);
for `op:untag`, "a promise should be exported ... should eventually
resolve to the tagged value ... or rejected if the received tag does not
match" (lines 819-824). The receiver's duties are lowercase "should"; the
"must" in these sections bind the sender's fields (lines 726-733, 768-775,
810-817). The pinned conformance suite never sends them.

Proposals newer than the pinned draft are reported to withdraw these
operations; none is pinned in `sources.json`, so the pinned draft is the
only text, and it has them.

Readings, for `<op:get <desc:answer 1> "x" 2>` where answer 1 is fulfilled
with a struct whose field `x` is 5:

1. Implement them: answer 2 is fulfilled with 5.
2. Accept and decline: answer 2 is created broken.
3. Treat them as unknown operations and abort the session.

The project takes reading 2: a received `op:get`, `op:index` or `op:untag`
is checked like an `op:deliver` and creates its answer broken with
`<desc:error "unsupported operation">`; the project never sends them:
decision `session-pipelining-ops` (SES-ERR-4). The project has no
passable-value layer for Structs, Lists and Tagged values to select from
(decision `session-value-layering`).

## Resolution

Settled locally by decision `session-pipelining-ops` (decided): the answer
is created broken (SES-ERR-4, vector X13). This is a departure from the
pinned draft's "should", which a peer using these operations observes as a
broken promise. Whether the operations stay in the protocol is for the
owner to settle upstream; a pinned text that withdraws them would turn this
departure into conformance.
