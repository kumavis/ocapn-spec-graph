---
id: session-peer-faults
kind: decision
status: needs-owner
affects: [SES-ERR-1, SES-ERR-2, SES-ERR-3, SES-DLV-1, SES-LSN-1, SES-GC-6, SES-GC-7, SES-IMP-1, SES-HS-4, SES-HS-5, SES-FL-3, SES-FL-5]
sources: [upstream:captp-d05-op-deliver, upstream:captp-d05-op-listen, upstream:captp-d05-op-gc-exports, upstream:captp-d05-op-gc-answers, upstream:captp-d05-descriptors, upstream:captp-op-start-session]
---
# A message that is malformed for the session's state aborts the session with a fixed code as the reason, and has no other effect

## Decision

The engine checks every received operation against its tables before
applying any part of it (SES-ERR-3). The first fault, in the order the
requirements fix, ends the session: the engine sends `op:abort` whose reason
is the fault's code and ends with that reason (SES-ERR-2). The faults are:
an undecodable message (`INVALID_MESSAGE`, also a malformed
descriptor-labelled record inside `args`); an operation other than
`op:start-session` or `op:abort` before the handshake (`NOT_STARTED`); a
second `op:start-session` (`UNEXPECTED_START`); a `desc:export` of a
position not exported (`UNKNOWN_EXPORT`) or a `desc:answer` of one not live
(`UNKNOWN_ANSWER`), in a target or in arguments; an `answer-pos` already
live (`ANSWER_IN_USE`); one import position used as both an object and a
promise (`IMPORT_KIND`); an `op:gc-exports` naming a position not exported
or a delta larger than the count (`GC_UNKNOWN_EXPORT`, `GC_DELTA`); an
`op:gc-answers` naming a position not live or one twice
(`GC_UNKNOWN_ANSWER`).

Reason: the remote peer is untrusted, and each of these messages has no
meaning under the pinned draft: positions "MUST be unique to this CapTP
session and refer to this specific object" (record `captp-d05-descriptors`),
an answer position "must be unique within the CapTP session" (record
`captp-d05-op-deliver`), a second `op:start-session` "MUST be aborted"
(record `captp-op-start-session`), and a count cannot fall below 0 when the
peer reports only what it received. Guessing a meaning (ignoring a stale
position, clamping a count) would let a faulty or hostile peer leave the
two sides' tables different with neither noticing; aborting makes the
disagreement visible at once, and checking before applying means no
half-applied message is ever left behind. A fixed code as the reason makes
the abort reproducible and tells the peer's operator which check failed,
and it carries no data from the session. Peers observe the abort, its reason
text and the moment it is sent.

The flush faults are peer faults too: an `op:flush` whose `to` names no
resolver that has a promise (`FLUSH_NOT_RESOLVER`); a flush response for a
flush already answered (`FLUSH_ANSWERED`); and a flush response that is not
exactly `[fulfill, import descriptor]` (`BAD_FLUSH_RESPONSE`) (SES-FL-3,
SES-FL-5).

## Alternatives

- **Ignore the faulty message or the faulty entry and continue**: SES-ERR-2
  covers fewer codes and those vectors (X1 to X14, GX6, G7, GA5) emit
  nothing; tables can silently diverge from the peer's, and a hostile peer
  can probe positions without consequence.
- **Break the message's answer instead of aborting** for an unknown target:
  SES-DLV-1 changes for `to` only; the peer gets a broken promise for a
  message that names no object, while faults in arguments and GC messages
  still need another rule.
- **A free-text reason**: SES-ERR-2 names the text instead of the code;
  vectors then pin the text, with no added information for the peer.
