---
id: reject-zero-wire-delta
kind: decision
status: decided
affects: [MSG-REC-1]
sources: [upstream:captp-op-gc-exports, upstream:captp-d05-op-gc-exports]
---
# A wire-delta of 0 in `op:gc-exports` is `OUT_OF_RANGE`

## Decision

Each element of `op:gc-exports`' `wireDeltas` has the kind `positive`
(MSG-REC-1): it is 1 to `MAX_POSITION` (MSG-TYPE-2 with m = 1), and 0 is
`OUT_OF_RANGE`, on decode (MF97, `<op:gc-exports [1] [0]>`) and on encode
(TE15). The positions in the other list may be 0 (`positions-allow-zero`).

Reason: the pinned draft types the list "list of positive integers" and
defines each delta as "the number of times the reference has been received
since the last `op:gc-exports` message for that reference was sent" (section
`op:gc-exports`, upstream record `captp-d05-op-gc-exports`). A peer lists a
reference only when it releases it, after receiving it at least once, so a
correct delta is at least 1, and a delta of 0 changes no count. A peer that
sends 0 has its `op:gc-exports` rejected here, so the session reports it
rather than ignoring a message that cannot come from a correct count. Endo at
04974c8 reads the list with a codec that rejects 0 and aborts the session, so
the two agree on every `op:gc-exports` either sends.

## Alternatives

- **Accept 0 as "no change"**: the `wireDeltas` kind in MSG-REC-1 becomes
  `position`, the Contract comment on `OpGcExports.wireDeltas` changes, and
  MF97 and TE15 are accepted. This unit could then emit a zero delta, which
  Endo rejects by aborting the session, and a counting fault at a sending
  peer would go unreported.
