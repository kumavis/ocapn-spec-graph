---
id: peer-crossed-dial-requests
kind: decision
status: needs-owner
affects: [PEER-DIAL-6]
sources: [upstream:captp-op-start-session, upstream:ig-starting-sessions]
---
# A request already sent on a session is not repeated when that session ends, also when the remote peer aborts it as crossed hellos after this side saw it established

## Decision

Once a request (a `fetch` or a `withdraw-gift`) has run on a session, the
peer does not run it again: if that session ends, the question it sent is
broken by the session engine with the end reason, and the promise the
application holds with it (PEER-DIAL-6). When two peers dial each other at
once, the side whose dialled connection is accepted first can see that
session established (the acceptor sends its `op:start-session` as soon as
the connection opens) before the acceptor, receiving the second
connection's start, aborts the first as `CROSSED_HELLOS`; the requests the
first side sent on it then fail with `err("CROSSED_HELLOS")` (vectors X4,
X5). When each side receives the other's dialled start before the
acceptor starts arrive, both sides agree and no request fails (vectors XC1
to XC3).

Reason: with the session contract as it is, this peer cannot tell a
dialled session that the remote will keep from one it is about to abort as
crossed, and a request cannot be withdrawn once sent. Repeating a request
would send its `fetch` or `withdraw-gift` twice when the first was in fact
answered. A peer observes the difference: under this choice, the
application's promise breaks and nothing is resent.

## Alternatives

- **The session engine sends an accepted session's `op:start-session`
  only after the dialler's has passed its checks** (a session option, or
  the rule for sessions opened without `expectedPeer`): the acceptor then
  aborts a crossed connection before the dialler can see it established,
  both sides keep the same connection, and no request is lost. SES-API-1
  changes for accepted sessions, PEER-DIAL-6 and vectors X4, X5 change.
  The conformance suite's `setup_session` sends first on every connection,
  so its tests are unaffected.
- **Hold the application's promise until the request's answer settles,
  and repeat the request when its session ended as crossed hellos**:
  PEER-REF-2 and PEER-RCV-3 change; messages sent to the promise are no
  longer pipelined on the request's answer, and a request can be sent
  twice.
