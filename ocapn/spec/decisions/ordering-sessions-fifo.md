---
id: ordering-sessions-fifo
kind: decision
status: convention
affects: [ORD-SES-1, ORD-SES-2]
sources: [upstream:captp-d05-overview, upstream:netlayers-d05-properties, upstream:captp-d05-establishing-connection]
---
# Sessions are reliable FIFO channels that exist from the start

## Decision

Each ordered pair of distinct vats has one channel that never loses,
duplicates or reorders a message (CapTP:59-61, "reliable, in-order"), even
though the netlayer text says only "should" (Netlayers:32; hole
`ordering-0004`). Every session between the workload's vats exists, set up
and empty, in the initial state, with each vat's bootstrap object exported
on it; session setup is not modelled.

Why it neither hides nor creates a reordering of the guarantee: a session
that the draft would create during a handoff (CapTP:85, 378) starts empty, so
the only effect of creating it later is that messages on it are sent later,
which the model already allows by scheduling. A non-FIFO netlayer would
violate even point-to-point FIFO and is outside what the draft intends.

Triage: convention — an idealisation the draft itself states in its
overview.

## Alternatives

- **Model session establishment** (start-session exchange, crossed hellos):
  more states and actions, no effect on the order of deliveries.
- **Non-FIFO or lossy channels**: ORD-P2P-1 and ORD-DONE-1 would be violated
  for reasons unrelated to promises.
