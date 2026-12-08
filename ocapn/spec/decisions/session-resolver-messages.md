---
id: session-resolver-messages
kind: decision
status: needs-owner
affects: [SES-RSV-1, SES-LSN-2, SES-PRM-1]
sources: [upstream:captp-d05-promise-resolver-objects, upstream:ts-op-listen]
---
# A resolver accepts exactly `['fulfill v]` or `['break e]`, resolves once, and answers `<void>`; `wants-partial` has no effect

## Decision

A resolver object of this side resolves its promise on a message whose
arguments are exactly two, the first the Symbol `fulfill` or `break`
(SES-RSV-1). A resolver whose promise is already resolved ignores the
message. Either way, the message's own answer, if it asked for one, is
fulfilled with `<void>`. Any other arguments break that answer with
`err('bad resolver message')` and leave the promise unresolved. The Boolean
third field of `op:listen`, `wants-partial`, changes nothing (SES-LSN-2).

Reason: the pinned draft gives `fulfill` and `break` "exactly one argument"
and says nothing about a second resolution or what a resolver returns
(record `captp-d05-promise-resolver-objects`); resolving once is what a
promise is, and `<void>` is the Undefined encoding of decision
`unattested-passable-encodings`. `wants-partial` is not in the pinned draft
at all; the suite sends it as `t` or `f` (record `ts-op-listen`) and Endo
always sends `f`, and with the notification rule of
`session-promise-propagation` there is no partial notification for it to
select. Peers observe the answers and the ignored second resolution.

The resolver's promise is resolved before the message's answer is fulfilled
with `<void>` (SES-RSV-1; vectors L13 and L14). The first two generations
left the order unstated (hole `session-0003`).

## Alternatives

- **Treat a second resolution as a peer fault**: SES-RSV-1 aborts; L8 ends
  the session. A peer racing two resolvers ends sessions for a harmless
  message.
- **Notify partial results when `wants-partial` is true**: SES-LSN-2 is
  withdrawn and SES-NOT-1 gains a case; L7 and the suite's listens would
  get a notification for every promise step.
