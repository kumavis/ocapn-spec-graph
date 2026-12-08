---
id: session-0018
kind: hole
about: [SES-LSN-1, SES-NOT-1]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# What does a receiver do with `op:listen` whose target is an object, not a promise?

CapTP Specification.md:682-694 (record `captp-d05-op-listen`) binds only
the sender and the promise case: "`to-desc` MUST be a `desc:export` or
`desc:answer` which corresponds to a promise on the remote side", and
"When receiving this message, providing `to-desc` matches a promise
exported to this session, a mechanism MUST be setup to fulfill or break
the provided resolver". A `desc:export` names objects and promises alike
(CapTP Specification.md:902-915), so a receiver can be sent
`op:listen` on an object, and the draft says nothing about it. Searched
the `op:listen` section and the Implementation Guide for "object",
"not a promise" and "otherwise": none.

Readings, for `<op:listen <desc:export 5> <desc:import-object 2>>` where 5
is an exported object:

1. Notify at once, fulfilled with the object: the receiver sends
   `op:deliver <desc:export 2> ['fulfill <desc:import-object 5>] false
   false`.
2. Break the listener: `['break <error>]` to 2.
3. Treat it as a peer fault and abort the session.
4. Ignore it: the listener is never notified.

A peer that listens on whatever reference it holds, without knowing
whether it is a promise, is notified, refused, disconnected or left
waiting depending on the reading.

The pinned conformance suite listens only on promises
(tests/op_listen.py), so it accepts every reading.

The project takes reading 1: "`op:listen` on an object is answered at
once with the object" (decision `session-promise-propagation`; SES-LSN-1,
which applies it to an object, resolver or bootstrap Ref).

## Resolution

Settled locally by decision `session-promise-propagation` (decided): a
listener on an object, resolver or the bootstrap object is notified at
once as fulfilled with it (SES-LSN-1, SES-NOT-1). The receiver's duty for
a non-promise target is for the owner to raise.
