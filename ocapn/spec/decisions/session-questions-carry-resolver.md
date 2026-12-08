---
id: session-questions-carry-resolver
kind: decision
status: needs-owner
affects: [SES-SND-2, SES-SND-3, SES-RTE-2, SES-SET-1]
sources: [upstream:captp-d05-op-deliver, upstream:captp-d05-op-gc-answers]
---
# Every question this side asks carries both an answer position and a resolver; answer positions count up from 0 and are not reused

## Decision

An `op:deliver` this side sends with an answer (`send` with `answer: true`
on a remote target, or a forwarded message with an answer) has
`answer-pos` n, the next value of a counter starting at 0, and
`resolve-me-desc` a `desc:import-object` of a new resolver exported for the
question (SES-SND-2, SES-RTE-2). The question learns its resolution only
through that resolver (SES-SND-3), so `whenSettled` on a question sends no
`op:listen` (SES-SET-1). n is given back by `op:gc-answers` when the
application releases the question and is never used again in the session.

Reason: the pinned draft allows a false `resolve-me-desc` with a later
`op:listen` (record `captp-d05-op-deliver`); attaching the resolver at once
saves a message and a round trip, and the conformance suite requires it of
the Greeter (`tests/op_gc.py` fulfills `greeting_op.exported_resolve_me_desc`
and waits for `op:gc-answers` of `greeting_op.answer_position`). Starting at
0 is what Endo and the suite do; never reusing a position avoids sending a
position the peer may not yet have collected, which the draft's "can be
re-used" (record `captp-d05-op-gc-answers`) permits but does not require.

## Alternatives

- **No resolver; `op:listen` when the application asks**: SES-SND-2 sends
  `false`, SES-SET-1 sends `op:listen` for questions too, and S3, G4 and F4
  change; the Greeter fails the suite's `op:gc-answers` test.
- **Reuse released positions**: SES-SND-2's counter changes; a message to a
  reused position can reach an answer the peer has not yet collected.
