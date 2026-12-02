---
id: ordering-silence-is-nondeterminism
kind: decision
status: convention
affects: [ORD-PROM-2, ORD-PROM-5, ORD-RES-2, ORD-SEND-3, ORD-RES-5, ORD-LSN-1]
sources: [upstream:captp-d05-op-listen, upstream:captp-d05-op-deliver, upstream:captp-d05-handoff-receiver, upstream:captp-d05-deposit-gift]
---
# Where the pinned draft leaves a choice to the implementation, the model allows every option

## Decision

Each of these is a nondeterministic choice of the step concerned, and no
option is excluded:

- **Resolve-me and listening**: whether an answer-requesting send carries a
  resolve-me resolver (ORD-SEND-3), whether a withdraw carries one
  (ORD-RES-5), and whether and when a vat sends `op:listen` on a promise it
  references remotely (ORD-LSN-1) (CapTP:620-627, 682-687, 379-386).
- **Notifying with a promise**: when a promise resolves to something whose
  `End` is itself a promise, whether the host notifies a listener now, with
  a descriptor for that promise, or defers until that promise resolves
  (ORD-RES-2). This includes whether a host whose promise resolves to its
  own question to a third vat hands that question off now, as the
  Exporter's answer (ORD-RES-3; decision `ordering-answers-as-gifts`), or
  waits.
- **Order at a resolution**: how the host interleaves forwarding the
  messages queued on the promise, which stay in queue order, with sending
  the notifications, a handoff's deposit among them; listeners are notified
  in any order, and any notification may come before, between or after the
  routings (ORD-PROM-2; witnessed by ORD-SCN-15).
- **Holding a queue**: when a promise resolves to an unresolved promise,
  whether the host forwards its queued and later messages onward at once or
  keeps them queued until that promise resolves further (ORD-PROM-5;
  witnessed by ORD-SCN-21, ORD-SCN-28, vector V9).

Reason. The draft does not fix any of these. CapTP:620-627 makes
`resolve-me-desc` optional and lets "an `op:listen` ... be sent at a later
time" (record `captp-d05-op-deliver`). Its `op:listen` notifications include
"Eventually fulfilled with a promise on our peer" and "on a third peer"
(CapTP:658-664), yet "should NOT" notify of a promise on the same peer
unless it has settled (CapTP:696-699, record `captp-d05-op-listen`): a
SHOULD NOT permits both. "Messages sent to this promise MUST be delivered to
the object when the promise resolves" (CapTP:636-637) says neither in what
order against the notifications nor whether the queue moves on at a
resolution to another promise.

A model that fixed an option would check only the implementations that
take it, and the options decide the order of deliveries. In Scenario A
(`handoff`), a host that forwards a queued message before sending the
handoff's deposit puts that message ahead of the deposit on the session to
the Exporter, and the withdraw cannot complete before it arrives, so order
is kept; a host that sends the deposit first produces the reordering of
ORD-SCN-1 and V2. ORD-PROM-2's interleavings also reach states that neither
whole order reaches: in `bouncep` with `Flush = FALSE`, 17 904 distinct
states against 17 828 for the two whole orders together (measured on a
prototype of the model that is not saved as evidence). Endo at commit
04974c80 (`packages/ocapn/src`, read from source) holds a promise's queued
messages and notifications until a chain settles, one option of ORD-PROM-5
and ORD-RES-2; a model that forwarded at once only would not cover it.

## Alternatives

- **Fix one option per choice** (for example: always attach a resolve-me,
  always notify before routing, always hold): ORD-SEND-3, ORD-RES-5,
  ORD-LSN-1, ORD-RES-2, ORD-PROM-2 and ORD-PROM-5 lose their "may", and the
  witnesses of the excluded option (ORD-SCN-15, ORD-SCN-19, ORD-SCN-20,
  ORD-SCN-21) are withdrawn. The checks then cover one implementation's
  choices rather than the draft, and a fix shown to work could fail for an
  implementation that chose otherwise.
