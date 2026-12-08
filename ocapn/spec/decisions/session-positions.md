---
id: session-positions
kind: decision
status: convention
affects: [SES-EXP-1, SES-GC-4, SES-GC-5]
sources: [upstream:captp-d05-descriptors]
---
# Export positions are allocated from 1 upward on first emission, one per Ref, and never reused in the session

## Decision

A local Ref gets an export position on each session the first time it is written there
while it has none; positions come from a counter that starts at 1 and grows
by 1, and a position is never given to another Ref in the same session,
even after `op:gc-exports` removes it; a Ref whose export was removed gets a
new position when it is emitted again (SES-EXP-1, SES-GC-5); the bootstrap
object alone is exported at position 0 again (SES-GC-4). Objects,
resolvers and promises share the counter. Position 0 is the bootstrap
object.

Reason: the pinned draft requires positions "unique to this CapTP session"
and reserves 0 for the bootstrap object (record `captp-d05-descriptors`).
Allocating at first emission, in walk order, makes positions a function of
what was sent, which the vectors pin; never reusing a position means a
message the peer sent before it collected a position can never reach a
different object. Peers see only the numbers.

## Alternatives

- **Reuse freed positions**: SES-GC-5 changes and later vectors could
  repeat a number; a late message to a freed position reaches whatever now
  holds it.
- **Separate counters for objects and promises**: SES-EXP-1 changes and L4
  emits `[IP(1), IO(2)]` as `[IP(1), IO(1)]`; the draft's one namespace per
  side (a `desc:export` carries no kind) would name two references with one
  position.
