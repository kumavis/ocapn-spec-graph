---
id: session-0010
kind: hole
about: [SES-ERR-2, SES-ERR-3, SES-DLV-1, SES-LSN-1, SES-GC-6, SES-GC-7, SES-HS-4]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# What does a receiver do with an operation that is well formed but meaningless in the session's state?

The pinned draft names such states but gives no consequence for most of
them:

- an answer position already in use: "The answer position is a positive
  integer, which must be unique within the CapTP session ... provided the
  answer position is not in use, it is a valid answer position" (CapTP
  Specification.md:604-607, record `captp-d05-op-deliver`);
- a position not exported: positions "MUST be unique to this CapTP session
  and refer to this specific object" (CapTP Specification.md:881-883,
  record `captp-d05-descriptors`), and `desc:answer` "should not be
  referenced after the `op:gc-answer` message has been sent for this
  position" (CapTP Specification.md:921-922);
- `op:listen` "providing `to-desc` matches a promise exported to this
  session" (CapTP Specification.md:690-691, record `captp-d05-op-listen`),
  with nothing for the other case;
- an `op:gc-exports` delta larger than the count: "the reference count for
  each `answer-pos` is decremented by its corresponding `wire-delta`. When a
  reference count reaches 0, the corresponding object can be garbage
  collected" (CapTP Specification.md:842-844, record
  `captp-d05-op-gc-exports`), with nothing below 0, and nothing for a
  position not exported; `op:gc-answers` likewise (CapTP
  Specification.md:854-868);
- an operation before the handshake: the session "can be used to send and
  receive messages" once the steps are completed (CapTP
  Specification.md:99-101), with nothing for one received earlier.

The draft gives a consequence only for a second `op:start-session` ("the
session MUST be aborted", CapTP Specification.md:531-532) and a wrong
version (CapTP Specification.md:534-535). Searched for "abort", "invalid",
"unknown", "in use" and "error" in CapTP and the Implementation Guide: no
other passage.

Readings, for `op:deliver <desc:export 9> [] false <desc:import-object 4>`
when 9 was never exported:

1. Abort the session: the receiver sends `op:abort` and nothing else.
2. Break the message's answer: the receiver sends `op:deliver <desc:export
   4> ['break <error>] false false` and keeps the session.
3. Ignore the operation: the receiver sends nothing.

The same three readings apply to an answer position in use, a too-large GC
delta (or, under reading 3, a count clamped at 0) and an operation before
`op:start-session`. Two implementations that differ here leave their
tables different, or end a session the other expects to keep.

The pinned conformance suite sends none of these inputs.

The project takes reading 1 for every one of them, with the fault's code
as the abort reason, checking the whole operation before applying any of
it: decision `session-peer-faults` (SES-ERR-2, SES-ERR-3, SES-DLV-1,
SES-LSN-1, SES-GC-6, SES-GC-7, SES-HS-4).

## Resolution

Settled locally by decision `session-peer-faults` (decided): each such
operation aborts the session with a fixed code (`UNKNOWN_EXPORT`,
`UNKNOWN_ANSWER`, `ANSWER_IN_USE`, `IMPORT_KIND`, `GC_UNKNOWN_EXPORT`,
`GC_DELTA`, `GC_UNKNOWN_ANSWER`, `NOT_STARTED`) and has no other effect
(SES-ERR-2, SES-ERR-3). The codes are this project's; what the draft
should require of a receiver is for the owner to raise.
