---
id: captp-op-deliver-only
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: answer-pos
lines: 599-616
sha256: 2a1697b042e905da565e96dd3805f13863f7f2bbd5299edbf80c2c66ec463fb6
affects: [MSG-REC-1]
---
With promise pipelining, `answer-pos` is where the receiver creates the
promise, chosen by the sender: "a positive integer, which must be unique
within the CapTP session", usually incrementing; it is referenced with
`desc:answer`, and `op:gc-answer` tells the other side when it is no longer
needed. "If no result is expected from the message being sent, then this
value MUST be false. If a result is expected but no promise pipelining is
needed, this value can be false so long as a non-false `resolve-me-desc` is
provided."
