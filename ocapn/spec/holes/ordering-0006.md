---
id: ordering-0006
kind: hole
about: [ORD-RES-5, ORD-ABS-1]
found-by: spec-author
class: clarification
status: open
evidence: []
---
# The Receiver's local promise and its withdraw promise are two promises in the text

CapTP:376-377 says the Receiver constructs "a local promise ... [that] should
eventually resolve to the remote reference"; CapTP:384-386 says "the promise
created by sending the message [withdraw-gift] SHOULD resolve to the
deposited gift". The text does not say how the two are linked, nor whether
messages the Receiver's application sends on the reference go to the
withdraw answer by pipelining (op-flush §2.1 step 8 assumes so).

## Resolution

Proposed: one promise, the withdraw question; messages on the handed-off
reference are pipelined on the withdraw answer (ORD-RES-5, decision
`ordering-handoff-abstraction`). A local promise forwarded to the question
would route every message the same way, one step later, so the order of
deliveries is the same under both readings.
