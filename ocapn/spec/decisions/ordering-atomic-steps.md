---
id: ordering-atomic-steps
kind: decision
status: convention
affects: [ORD-VAT-1, ORD-VAT-2, ORD-VAT-3, ORD-RECV-1, ORD-RECV-2, ORD-LSN-2, ORD-RECV-3, ORD-DLV-1]
sources: [upstream:ig-d05-vats, upstream:model-d05-reference, upstream:captp-d05-op-deliver]
---
# One model step is one send, receipt, turn or listen of one vat, and every delivery to an object goes through the vat's FIFO run queue

## Decision

A step of the `ordering` model is exactly one of (ORD-VAT-2): one
application turn of one vat that sends one workload message (`AppSend`); the
receipt by one vat of the message at the head of one session (`Receive`);
one turn of one vat that runs the item at the head of its run queue
(`Deliver`, ORD-VAT-3); one vat sending one `op:listen` (`Listen`); or
`Terminating`. Everything the rules say a step does (decoding descriptors,
creating cells, routing a message along the vat's own chain of resolved
promises, appending to sessions and to the run queue, resolving promises and
sending their notifications) happens in that step, in the order the rules
give.

Every delivery to an object of a vat, whether an application object, a
resolver or the bootstrap object, is appended to that vat's run queue in the
step that routes it, and runs later, in queue order, as a `Deliver` turn of
its own (ORD-VAT-1): receipts of `deliver`, `fulfill`, `deposit` and
`withdraw` append run-queue items (ORD-RECV-1 to ORD-RECV-3; `op:flush`
likewise, ORD-FL-2), and a turn
delivers one item (ORD-DLV-1). A message addressed to an unresolved promise
is queued on that promise in the step that routes it, and the promise's
queue is FIFO. An `op:listen` is not a delivery to an object: its receipt
registers or notifies the listener in the receiving step (ORD-LSN-2).

Reason. The model is implementable and its interleavings are those of real
vats: a vat is an event loop that handles one event at a time, its turns are
atomic, and "messages sent to these objects are queued up in a FIFO, the
messages a delivered one at a time to the objects" (IG:654, non-normative,
record `ig-d05-vats`); Model.md reads "OCapN queues messages delivered to a
Promise" and forwards "the queued messages" (Model:441-445, record
`model-d05-reference`), taken as FIFO. Vats share only the sessions, whose
operations are an append by the sender and a removal of the head by the
receiver, so any finer interleaving of the parts of two vats' steps is
equivalent to an interleaving of whole steps. Receipt and turn are separate
steps because in a vat the arrival of a message and the running of its
delivery are separate events with other events possible between them.

The grain neither hides nor creates a reordering: the run queue is the one
place a vat orders deliveries to its objects, and it is FIFO in the model as
in a vat; promise queues are FIFO; routing within one step follows the
vat's own resolved promises, which a vat does in program order. When a
receipt or a turn happens is left to the scheduler, so TLC explores every
interleaving of steps.

## Alternatives

- **Receipt and delivery as one step**: ORD-RECV-1 to ORD-RECV-3 run the
  delivery instead of appending to `runq`, and ORD-VAT-1 and ORD-VAT-3
  lose their subject. Fewer states, but the behaviours in which a vat
  receives further messages before running an earlier delivery disappear,
  so a reordering that needs them would not be found.
- **Resolver and bootstrap messages acted on at receipt, not through the
  run queue**: ORD-RECV-2 and ORD-RECV-3 resolve promises and record gifts
  at receipt. Fewer states, but the behaviours in which later messages on
  the same session are routed before a resolution takes effect disappear,
  and an application delivery queued ahead of the resolution would run
  after it, which a vat delivering in FIFO order does not do.
