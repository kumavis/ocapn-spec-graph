---
id: session-received-flush
kind: decision
status: decided
affects: [SES-NOT-1, SES-FL-1, SES-FL-2, SES-FL-3, SES-FL-4, SES-FL-5, SES-FL-6, SES-ERR-2, SES-END-3, SES-IMP-3]
sources: [upstream:captp-pr277-op-flush, upstream:captp-pr277-shortening-shortener, upstream:captp-pr277-shortening-holder]
---
# The engine answers every `op:flush` in a turn and, on sessions opened with `flush: true`, flushes a listener at once instead of notifying it of a reference on another path

## Decision

The engine implements the ordering model's flush rules with `Flush = TRUE`
on each session whose embedder sets `flush: true` (decisions
`ordering-flush-gating`, `ordering-flush-trigger`,
`ordering-flush-mechanics`, `ordering-flush-concurrent-shortening`). It
answers a received `op:flush` on every session, whatever that session's
option (SES-FL-3, SES-FL-4).

Where the model allows a choice, the engine takes one:

- It flushes a listener as soon as End of the promise is an import or a
  question of any session; it does not leave the listener waiting
  (ORD-RES-2's defer) (SES-NOT-1, SES-FL-1).
- Only listeners are flushed: a Holder that does not listen keeps its path
  through this vat.
- The Holder handles `op:flush`, and the Shortener handles the response,
  each in a turn (SES-FL-3, SES-FL-5).
- The confirmation is a `desc:import-object`.
- The Holder's new promise forwards its queue as soon as it is fulfilled
  (no hold as ORD-PROM-5 allows) (SES-FL-4).
- The response passes End of the target taken in that turn, a pending local
  promise included, and no second flush is sent for that fulfilment
  (SES-FL-5, SES-FL-6).

Beyond the model: a flush may target any resolver that has a promise; the
faults `FLUSH_NOT_RESOLVER`, `FLUSH_ANSWERED` and `BAD_FLUSH_RESPONSE` abort
the session (SES-ERR-2); and ending a session breaks a pending promise that
one of its flush turns created (SES-END-3).

Reason: every engine trace on such sessions is then a trace of the model
with `Flush = TRUE`, where end-to-end order (ORD-E2E-1) is checked. Flushing
at once bounds the listener's notification by one round trip. Aborting on a
malformed flush follows decision `session-peer-faults`. Breaking the new
promise when the session ends keeps the messages waiting at it from waiting
for ever.

The option is temporary. It exists while the proposed standard and the
implementations do not yet agree on `op:flush`; once they do, every session
flushes and the option goes.

The option is off by default because a peer that implements only the pinned
draft does not know `op:flush`: with `flush: true` on every session the
pinned conformance suite fails one test with "Unknown captp type: op:flush"
(23 of 24), and passes 24 of 24 without it (the reviser's run of 2026-12-08
against transcriptions, `research/ts-flush-replay/conformance-flush.log`).

This departs from the pinned d05fd19 draft, which has no `op:flush`, and
from PR #277's concurrent paragraph. Replayed on a transcription of the
node with a scheduler that chooses what is delivered next
(`research/ts-flush-replay/`): with this rule no order violation in 50,000
sampled interleavings of `pingpong` and of `pingpong3` and 20,000 of the
four-vat scenario; with PR #277's rule 203 violations in 50,000 of
`pingpong3` and 37 in 20,000 of the four-vat scenario; with no flush 1,779
in 20,000 and 1,231 in 20,000. The exhaustive run of `pingpong` with flush
on did not finish.

The first two generations of the unit aborted the session on a received
`op:flush` with `UNSUPPORTED_FLUSH`.

## Alternatives

- **Abort on a received `op:flush`:** SES-FL-3 to SES-FL-6 go and vector X9
  aborts with `UNSUPPORTED_FLUSH`. A peer that flushes loses the session.
- **Leave the listener waiting when the fulfilment is a promise:** SES-NOT-1
  registers and listens instead of flushing; vectors FS2 and FC2 emit
  `op:listen`. The listener learns nothing until the chain reaches an
  object.
- **Hold the queue at the Holder's new promise until the chain reaches an
  object:** vector FH5 emits nothing at the fulfilment.
- **PR #277's concurrent rule** (keep forwarding the Holder's messages after
  answering a flush; pass the second Shortener's reference): vector FC5
  forwards `m2` on T and FC6 passes `A(0)`. It loses order in `pingpong3`
  and in the four-vat scenario (the counts above).
- **Switch flushing on for a session after the peer's first `op:flush`:**
  decision `ordering-flush-gating` allows it; SES-FL-1 would change. The
  model does not do it, so it is left out.
- **Flush on every session, with no option:** the `flush` field goes. A
  peer of the pinned draft receives an operation it does not know.
