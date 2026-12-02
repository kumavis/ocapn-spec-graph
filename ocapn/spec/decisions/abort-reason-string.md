---
id: abort-reason-string
kind: decision
status: convention
affects: [MSG-REC-1]
sources: [upstream:captp-op-abort, upstream:captp-d05-op-abort]
---
# An `op:abort` reason that is not a String is `BAD_FIELD_TYPE`

## Decision

The one field of `op:abort`, `reason`, has the kind `text` (MSG-REC-1): on
decode, a `SyrupValue` that is not a JS `string` is `BAD_FIELD_TYPE`
(MSG-REC-2), so `<op:abort 'closed>` (a Symbol, MF87) and `<op:abort 1:x>` (a
ByteArray, MF88) are rejected; any string is accepted, the empty string and
non-ASCII text included (OP10, OP11, OP12). The typed `OpAbort.reason` is a
`string` and is emitted as given; a lone surrogate in it is rejected only by
`encode`, as `SYRUP` (O7, O8, O9).

Reason: the pinned CapTP draft gives the field one type, "`<op:abort reason>
; reason: String`" (upstream record `captp-d05-op-abort`), and this follows it
exactly. The difference is observable only by the session that receives a
non-String reason: it gets a `MessageError` instead of an `OpAbort`. Either
way the peer has ended the session (the same record: "when this is sent the
connection should be severed"), so no peer can tell which happened, and no
message a peer following the draft sends is rejected.

## Alternatives

- **Accept any Syrup value as the reason**: the `op:abort` row of MSG-REC-1
  gets a kind that accepts every value, `OpAbort.reason` in the Contract
  becomes a `SyrupValue`, and MF87 and MF88 are accepted. Every session
  consumer then has to handle a reason that may be a record, a list or bytes,
  for an operation whose type the pinned draft states as String, with nothing
  gained on the wire, since the session ends in both cases.
