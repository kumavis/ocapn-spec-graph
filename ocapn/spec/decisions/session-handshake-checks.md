---
id: session-handshake-checks
kind: decision
status: needs-owner
affects: [SES-API-1, SES-HS-1, SES-HS-2, SES-HS-3, SES-HS-4]
sources: [upstream:captp-d05-establishing-connection, upstream:captp-op-start-session, upstream:ig-starting-sessions]
---
# Each side sends its `op:start-session` at once; the peer's is refused for a bad signature, for this side's own key, or for a location other than the one dialed

## Decision

`createSession` sends this side's `op:start-session` before it returns,
without waiting for the peer's (SES-API-1). The peer's `op:start-session` is
checked in this order: the location signature, by `verifyStartSession`,
which also refuses a small-order or otherwise invalid key (`BAD_SIGNATURE`);
a session key equal to this side's own (`SAME_KEY`); and, when the embedder
gave `expectedPeer` (it dialed the peer), `samePeer` of the claimed location
and that locator, hints ignored (`WRONG_PEER`) (SES-HS-2). A wrong
`captp-version` never reaches the engine: the messages decoder rejects it,
and the embedder reports it by `receiveInvalid` (`INVALID_MESSAGE`). Until
the handshake completes the only other operation accepted is `op:abort`
(SES-HS-4).

Reason: the pinned draft has each side "Send a `op:start-session` message"
and then "Receive and verify the remote endpoints's `op:start-session`"
(record `captp-d05-establishing-connection`), so sending first needs no
wait, and the conformance suite expects the reply without having to send
more (`tests/op_start_session.py`). The signature check is the draft's
"MUST be valid". A peer that echoes this side's own `op:start-session`
presents a valid signature over this side's location without holding the
private key; refusing an equal key closes that reflection, which the draft
does not mention. Checking the dialed peer's identity is beyond the draft
(it leaves location authentication to the netlayer); with it, a netlayer
whose designator is the peer's key lets the session refuse a different peer
answering at the dialed address. A peer observes the abort reason.

## Alternatives

- **Wait for the peer's `op:start-session` before sending ours**: SES-API-1
  changes and H1, HB1 to HB9 emit `START_S` later; two peers that both wait
  never start.
- **No `SAME_KEY` check**: HB3 establishes the session; a reflected
  handshake is accepted and the Session ID is computed from one key twice.
- **No `expectedPeer` check**: HB4 establishes the session; identity is
  left to the netlayer alone.
