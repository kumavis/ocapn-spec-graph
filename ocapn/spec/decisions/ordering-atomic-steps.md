---
id: ordering-atomic-steps
kind: decision
status: convention
affects: [ORD-VAT-1, ORD-VAT-2, ORD-VAT-3, ORD-RECV-1, ORD-RECV-2, ORD-LSN-2, ORD-RECV-3, ORD-DLV-1]
sources: [upstream:ig-d05-vats, upstream:model-d05-reference, upstream:captp-d05-op-deliver]
---
# One model step is one receipt or one turn of one vat; local deliveries go through a FIFO run queue

## Decision

A step of the `ordering` model is one of: one application turn of one vat
that sends one message; the receipt of the message at the head of one
session by its receiving vat; one turn of one vat that runs the delivery at
the head of its run queue; one vat sending one `op:listen`. Everything a step
does (decoding descriptors, creating cells, routing a message along a vat's
own chain of resolved promises, appending to sessions and to the run queue,
resolving promises and sending their notifications) happens in that step.

Every delivery to an object of a vat, whether an application object, a
resolver or the bootstrap object, is appended to the vat's run queue at the
moment it is routed and runs later, in queue order, as a turn of its own. A
message addressed to an unresolved promise is queued on that promise at
receipt; Model.md:441-445 ("OCapN queues messages delivered to a Promise ...
forwards the queued messages") is read as a FIFO queue.

Why this is implementable: a vat is a single-threaded event loop that
processes one event at a time, and each turn is atomic (IG Appendix A,
non-normative); the only state vats share is the sessions, whose operations
are an append by the sender and a removal of the head by the receiver. Steps
of different vats touch different state except through those two operations,
so any finer interleaving of their parts is equivalent to an interleaving of
whole steps. Receipt and the turn are separate steps because in a vat the
arrival of a message and the running of its delivery are separate events,
with other events possible between them.

Why it neither hides nor creates a reordering: the run queue is the one
place a vat orders deliveries to its objects, and it is FIFO in both the
model and a vat; promise queues are FIFO; routing within one step follows the
vat's own resolved promises, which a real vat does in program order. What the
model does not fix (when a receipt or a turn happens) is left to the
scheduler, so every interleaving of steps is explored.

Triage: convention — the modelling grain; no compatibility effect.

## Alternatives

- **Receipt and delivery as one step**: fewer states, but it removes the
  behaviours in which a vat receives further messages before running a
  delivery, so it could hide a reordering. Not chosen.
- **Resolver and bootstrap messages acted on at receipt, not through the run
  queue**: fewer states; removes the behaviours in which later messages on
  the same session are routed before the resolution takes effect. Not chosen.
