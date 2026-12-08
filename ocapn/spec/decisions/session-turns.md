---
id: session-turns
kind: decision
status: convention
affects: [SES-TURN-1, SES-TURN-2, SES-RTE-1, SES-OBJ-1, SES-SET-1]
sources: [upstream:ig-d05-vats]
---
# Deliveries to local objects and settlement callbacks are turns the engine hands to an `enqueue` function; the embedder runs them, and a delivery turn after the end does nothing

## Decision

The engine never calls a handler, `fetch`, `bootstrapMethods` or a
settlement callback from inside a Session method. Each delivery to a local
object, resolver or the bootstrap object, and each settlement callback, is
a turn passed to `options.enqueue` in the order the requirements create
them (SES-TURN-1, SES-RTE-1, SES-SET-1); the embedder runs turns one at a
time when no Session method is running. A delivery turn run after the
session has ended does nothing; a settlement-callback turn always runs
(SES-TURN-2).

Reason: a vat is "an event loop whose messages are queued in a FIFO and
delivered one at a time" (record `ig-d05-vats`), and the ordering model
separates a receipt (`Receive`) from the turn that delivers it (`Deliver`)
and lets several sessions of one vat share one run queue. With turns handed
out, `receive` maps to one `Receive` step and running a turn to one
`Deliver` step; an embedder with several sessions passes them one shared
queue, and a test chooses when each turn runs. Running a handler inside
`receive` would let it call back into a half-processed receipt, and two
queued messages could be delivered out of order. Skipping deliveries after
the end means no handler runs for a session whose results could no longer
be sent. Only the embedder observes this.

## Alternatives

- **Run handlers inside `receive`**: SES-TURN-1 is withdrawn; a receipt and
  its delivery become one step, and a handler's own sends can overtake
  messages already routed to a promise it resolves.
- **An internal run queue drained by a `step()` method**: SES-TURN-1 changes
  the Contract; several sessions of one vat could no longer share one queue
  in arrival order.
