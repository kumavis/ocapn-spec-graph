---
id: session-handshake-checks
kind: decision
status: decided
affects: [SES-API-1, SES-HS-1, SES-HS-2, SES-HS-3, SES-HS-4, SES-HS-6]
sources: [upstream:captp-d05-establishing-connection, upstream:captp-op-start-session, upstream:ig-starting-sessions]
---
# The dialling side sends its `op:start-session` at once and the accepting side after the dialler's has passed its checks; the peer's is refused for a bad signature, for this side's own key, or for a location other than the one dialed

## Decision

A session opened for a connection this side dialled sends its
`op:start-session` before `openSession` returns. A session opened for a
connection this side accepted sends its own only when the peer's has passed
every check below, the duplicate and crossed-hellos rules included, and
sends nothing but an `op:abort` when one fails (SES-API-1). The peer's `op:start-session` is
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
(record `captp-d05-establishing-connection`). The dialling side follows it
as written. The accepting side waits so that a session one side has seen
established is never aborted as crossed hellos (decision
`peer-crossed-dial-requests`); a peer that dials and sends first, as the
draft says and as the conformance suite does (`tests/op_start_session.py`),
sees only that the reply comes after its own message. The signature check is the draft's
"MUST be valid". A peer that echoes this side's own `op:start-session`
presents a valid signature over this side's location without holding the
private key; refusing an equal key closes that reflection, which the draft
does not mention. Checking the dialed peer's identity is beyond the draft
(it leaves location authentication to the netlayer); with it, a netlayer
whose designator is the peer's key lets the session refuse a different peer
answering at the dialed address. A peer observes the abort reason.

One session per peer (SES-HS-6). An established duplicate is looked for
among all the vat's other sessions before any crossed connection is
compared (vector CH6). After the checks of SES-HS-2, a session
whose peer location is the same peer as a live established session of the
vat is aborted with `DUPLICATE_SESSION` (the draft: "if one does exist the
new session should be aborted"). A handshaking session the vat dialed to
that peer is crossed hellos: the public identifiers of the dialing side of
each connection (this side's key on its outbound session, the peer's key on
the inbound one) are compared with `comparePublicIds`, and the connection of
the lower one is aborted with `CROSSED_HELLOS` (the draft: "The lower of the
two has its connection aborted"). On equal identifiers the inbound session
is aborted. A dialled session that receives the peer's start is not
compared: the accepting peer has already kept that connection. Peers observe the two codes. The vat sees all its sessions, so
the rule is stated here and needs no layer above.

## Alternatives

- **Both sides send at once**: the side whose dialled connection is accepted
  first can see its session established before the other side aborts it as
  crossed hellos, and requests sent on it are lost.
- **Both sides wait for the peer's `op:start-session`**: two such peers
  never start.
- **No `SAME_KEY` check**: HB3 establishes the session; a reflected
  handshake is accepted and the Session ID is computed from one key twice.
- **No `expectedPeer` check**: HB4 establishes the session; identity is
  left to the netlayer alone.
- **Leave duplicate and crossed connections to the layer above:** SES-HS-6
  goes, and that layer needs a way into the handshake before a session is
  established. The pinned suite's two crossed-hellos tests then depend on a
  unit that does not exist yet.
- **Abort the losing connection without a code:** SES-HS-6 changes. A peer
  cannot tell a crossed connection from another fault.
