---
id: session-promise-propagation
kind: decision
status: decided
affects: [SES-PRM-1, SES-RTE-1, SES-RTE-2, SES-NOT-1, SES-LSN-1, SES-SET-1, SES-FL-5]
sources: [upstream:captp-d05-op-deliver, upstream:captp-d05-op-listen, upstream:captp-d05-promise-resolver-objects, upstream:model-d05-reference]
---
# A resolved promise passes its queued messages on at once, before notifying its listeners; a listener is told at settlement, or given a promise of its own side

## Decision

When a local promise resolves (SES-PRM-1), its queued messages are routed at
once to what it resolved to, in queue order, even when that is another
unresolved promise or a reference on the peer, and only then are its
listeners notified, in registration order. A message whose route ends at a
reference on the peer is sent to the peer, and one that asked for an answer
is sent with a question of this side's own, to which its answer is
resolved (SES-RTE-2). A peer listener is notified (SES-NOT-1) when End of
the promise is broken, fulfilled with a non-reference, an object, or a
promise on the listener's own side (an import-promise or question of this
session, sent as `desc:export` or `desc:answer`); while End is an
unresolved promise of this side the notification waits on it.
`op:listen` on an object is answered at once with the object.

Reason: the pinned draft says that a promise resolved to another promise
"forwards the queued messages to the next Promise" (Model:442-443), which
is the forwarding chosen here; the order of forwarding and notifying, and
when a listener is told, it leaves open. Each choice is one of the
options the ordering model allows (ORD-PROM-1 rather than ORD-PROM-5's
hold, an order ORD-PROM-2 allows, ORD-RES-2's defer for a local promise
and ORD-RES-4 for the listener's own promise, ORD-REF-6 with a resolver),
so an engine trace is a trace of the model with `Flush = FALSE`, or with
`Flush = TRUE` on sessions that flush: on a session opened with
`flush: true`, a listener for which End is an import or a question of any
session is flushed instead of notified (decision `session-received-flush`). Routing
before notifying keeps a peer's pipelined messages, already on the wire, in
front of the messages the peer sends after it learns the shorter
reference. Not notifying on a promise of this side follows the draft ("should
NOT be notified when the promise is fulfilled with another promise on the
same peer unless that promise has been settled", record
`captp-d05-op-listen`); giving the listener its own promise is the draft's
case 3, "Eventually fulfilled with a promise on our peer". The suite
re-listens when given a promise (`utils/captp.py`,
`expect_promise_resolution`). Peers observe the order of messages and what
each notification carries.

## Alternatives

- **Hold the queue until the chain reaches an object** (ORD-PROM-5): SES-PRM-1
  changes and F4 sends its forwarded messages later; pipelining through a
  chain of promises costs a round trip per link.
- **Notify listeners before routing the queue**: F4's two
  `op:deliver(E(8), …)` come after the notifications; a peer can then send
  to the shorter reference ahead of the messages queued here.
- **Defer a listener on the peer's own promise until it settles**: SES-NOT-1
  changes and F5 emits nothing until the question resolves; this side
  would have to listen on the peer's promise to learn what the peer already
  knows.
