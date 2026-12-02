---
id: ordering-sessions-fifo
kind: decision
status: convention
affects: [ORD-SES-1, ORD-SES-2]
sources: [upstream:captp-d05-overview, upstream:netlayers-d05-properties, upstream:captp-d05-establishing-connection]
---
# Sessions are reliable FIFO channels that exist, empty, from the start

## Decision

Each ordered pair of distinct vats has one channel, `chan[<<u, v>>]`, that
never loses, duplicates or reorders a message: a send appends to it, and a
receipt removes and processes its head only (ORD-SES-1). Every session
between the workload's vats exists in the initial state, set up and empty,
with each vat's bootstrap object exported on it; session setup is not
modelled (ORD-SES-2).

Reason. The draft's overview states the channel as reliable and in order: "A
CapTP session consists of two entities exchanging CapTP messages over a
reliable, in-order OCapN Netlayer channel" (CapTP:59-61, record
`captp-d05-overview`), although the netlayer text says only "Messages
should be received in the order in which they were sent" (Netlayers:32,
record `netlayers-d05-properties`). The model takes the overview's reading.
A non-FIFO or lossy channel would violate point-to-point FIFO (ORD-P2P-1)
and eventual delivery (ORD-DONE-1) for reasons that have nothing to do with
promises.

A session the draft would create during a handoff (CapTP:85, 378, record
`captp-d05-establishing-connection`) starts empty, so creating it at the
start changes only when its first messages can be sent, which the scheduler
already leaves open: it neither hides nor creates a reordering.

## Alternatives

- **Model session establishment** (the `op:start-session` exchange, crossed
  hellos): ORD-SES-2 is replaced by setup actions; more states and actions,
  and no effect on the order of deliveries.
- **Non-FIFO or lossy channels**: ORD-SES-1 changes; ORD-P2P-1 and
  ORD-DONE-1 are violated by the channel itself.
