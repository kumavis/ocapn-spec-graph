---
id: session-0019
kind: hole
about: [SES-RTE-1, SES-PRM-1]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# What happens to the answer of a message sent to a promise that is fulfilled with a value that is not a reference?

The pinned Model says only that such messages are not forwarded: "If the
eventual fulfillment value of the Promise is a Target, OCapN forwards the
queued messages to the Target. OCapN does not forward messages to
non-references (non-capabilities)" (Model.md:444-446, record
`model-d05-reference`). CapTP gives the outcome only for a broken promise:
"If the promise instead `break`s and thus has no resolved object, messages
cannot be delivered and promises created during the sending of those
messages should also break" (CapTP Specification.md:160-163, record
`captp-d05-promise-resolver-objects`). Searched CapTP and Model for
"non-reference", "not a reference", "value" near "deliver": no rule for the
answers of messages queued on, or later sent to, a promise fulfilled with
a non-reference value.

Readings, for a promise at answer position 3 that is fulfilled with the
integer 7, and `op:deliver <desc:answer 3> ['go] 4 <desc:import-object 9>`
sent to it:

1. The message's answer breaks: 9 receives `['break <error>]`.
2. The message is dropped and its answer stays pending for the life of
   the session: 9 receives nothing.
3. The session is aborted.

A pipelining peer sees a failure, a promise that never settles, or a lost
session.

The pinned conformance suite's pipelining tests fulfil with objects or
break (tests/op_deliver.py), so it accepts every reading.

The project takes reading 1, breaking the answer with
`<desc:error "not a reference">`: decision `session-break-reasons`
(SES-RTE-1).

## Resolution

Settled locally by decision `session-break-reasons` (decided): a message
routed to a promise fulfilled with a value that is not a Ref breaks its
answer with `err('not a reference')` (SES-RTE-1). What the protocol
requires is for the owner to raise.
