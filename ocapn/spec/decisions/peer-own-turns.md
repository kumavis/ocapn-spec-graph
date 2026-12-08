---
id: peer-own-turns
kind: decision
status: convention
affects: [PEER-TURN-1, PEER-RCV-1, PEER-END-1, PEER-END-2]
sources: []
---
# The peer's work that must call the vat after a hook or a session's end is a turn passed to the vat's own `enqueue`

## Decision

The handoff turn queued by the import hook (PEER-RCV-1) and the end turn
queued in each session's `onEnd` (PEER-END-1, PEER-END-2) go to
`options.enqueue`, the function the vat's turns go to, in the order they
are created, and run under the same rule as the vat's turns (PEER-TURN-1).
Everything else the peer does happens inside the call that causes it.

Reason: the session contract lets an import hook only create promises and
objects and send to other sessions, and lets `onEnd` call no method of the
vat, yet a received give must lead to a withdrawal and a resolved or broken
promise, and an ended session to broken withdrawals and failed dials. One
queue keeps the embedder's one way of running work, and a test sees these
turns among the vat's and can order them.

## Alternatives

- **A queue of the peer's own, run by a separate call**: the embedder runs
  two queues and must choose between them; the order across them becomes a
  second policy.
