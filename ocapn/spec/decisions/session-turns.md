---
id: session-turns
kind: decision
status: convention
affects: [SES-TURN-1, SES-TURN-2, SES-RTE-1, SES-OBJ-1, SES-SET-1]
sources: [upstream:ig-d05-vats]
---
# Deliveries and settlement callbacks are turns handed to the vat's one `enqueue`; a delivery turn for a message received on a session that has since ended does nothing

## Decision

The vat has one turn queue: it hands every turn it creates to the one
`enqueue` function of its options, in the order it creates them, and never
runs a turn itself (SES-TURN-1). The embedder runs turns one at a time, each
once, in the order `enqueue` received them; the order in which messages
reach an object across vats depends on it. A turn run in another order
still performs its own work, with the state when it runs. A delivery
to a local object or resolver and a settlement callback are turns
(SES-RTE-1, SES-OBJ-1, SES-SET-1). A message carries the session it was
received on; its delivery turn does nothing if that session has ended.
Deliveries the application sent and settlement callbacks always run
(SES-TURN-2).

Reason: the upstream guide describes a vat as one event loop with a queue of
turns (upstream `ig-d05-vats`), and the project's ordering model has one run
queue per vat. With the turns handed out, the engine has no asynchrony of
its own: every effect of one received operation is observable before the
next, a test can hold several vats and choose what is delivered next, and
one received operation is one step of the model. The choice is visible only
to the embedder.

## Alternatives

- **The engine runs deliveries itself, synchronously inside `receive`:**
  SES-TURN-1 and SES-TURN-2 go. A handler that sends to the object being
  delivered to re-enters the engine, and the order of effects depends on
  call depth.
- **Handlers return JavaScript promises and the engine awaits them:**
  SES-OBJ-1 changes and the Contract gains asynchronous methods. A test
  cannot tell when one delivery's effects are complete without a settle
  point.
- **Skip the application's own deliveries after any session ends:**
  SES-TURN-2 changes and vector ZA4 with it. Work the application queued
  would depend on connections that have nothing to do with it.
