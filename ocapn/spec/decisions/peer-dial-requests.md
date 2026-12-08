---
id: peer-dial-requests
kind: decision
status: convention
affects: [PEER-DIAL-1, PEER-DIAL-3, PEER-DIAL-4, PEER-DIAL-5]
sources: [upstream:captp-op-start-session, upstream:captp-d05-handoff-receiver]
---
# At most one dial per peer is pending; requests for that peer wait on it and run on the first session with that peer to be established, or fail with the dial's failure reason

## Decision

A request for a peer (a sturdyref fetch or a gift withdrawal) runs at once
on the established session with that peer; otherwise it joins the pending
dial to that peer, or starts one (PEER-DIAL-1). When any session with that
peer becomes established, inbound or dialled, the pending dial's requests
run on it in order, inside `onEstablished` (PEER-DIAL-3). When the dial
fails, its requests fail with `err(reason)`, the transport's reason
(PEER-DIAL-4); when the dialled session ends before any session with that
peer was established, with `err(endReason)` (PEER-DIAL-5), checked in a
turn because `onEnd` may not call the vat. A dialled session that ended
as `CROSSED_HELLOS` does not end its dial: the requests wait for the
connection that was kept, or until the transport calls `failed`
(PEER-DIAL-4; decisions `peer-crossed-dial-requests`,
`peer-dial-timeout`).

Reason: the draft requires that "an implementation MUST use an active
session with a peer rather than open a new one" (record
`captp-op-start-session`), and the Receiver must "Establish a connection to
the Exporter if one does not exist" (record `captp-d05-handoff-receiver`).
Running the requests on whichever session is established first serves them
also when the dialled connection loses crossed hellos to the peer's own
connection, which the session engine establishes in the same `receive`
call that aborts the dialled one. The reasons are seen only by the
application.

## Alternatives

- **One dial per request**: the second dial to a peer is aborted by the
  engine as a duplicate or crossed session, and its request fails for no
  fault of the peer.
- **Retry a failed dial**: a policy with a count or a delay, which needs a
  clock; the application can call `enliven` again.
