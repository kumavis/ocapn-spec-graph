---
id: peer-dial-timeout
kind: decision
status: decided
affects: [PEER-DIAL-4, PEER-DIAL-5]
sources: []
---
# The embedder may fail a dial that is left pending after its connection ended, and does so after a timeout of its own choosing; the protocol specifies none

## Decision

A dial whose own session ended as `CROSSED_HELLOS` stays pending for the
connection that was kept (PEER-DIAL-5). The embedder may end such a dial:
`failed(reason)` on the dial's Connection, called once this unit has
closed the link that Connection was opened with (its session ended, or it
was closed without one), fails the dial's requests with `err(reason)` if
the dial is still pending and does nothing otherwise, however often it is
called (PEER-DIAL-4). The peer itself
starts no timer and reads no clock (DET-1).

The embedder that joins a transport to the peer arms the timer when the
peer closes a dialled link, and calls `failed` when it runs out; if a
session with that peer was established meanwhile, the call does nothing. The timeout is the embedder's
number. The project's own embedder, the conformance harness, uses 30
seconds.

Reason: the pinned drafts and the Implementation Guide state no timeout
for connecting, for the handshake or for a connection lost to crossed
hellos, and the `tcp-testing-only` transport is specified nowhere in them
(holes `netlayer-tcp-0005`, `peer-0011`). Without a limit, a remote peer
that aborts a dialled session with the reason `CROSSED_HELLOS` and never
completes a connection of its own keeps every request to it waiting until
the peer is closed (hole `peer-0008`). A timeout is a policy of the
transport and its network, so it belongs to the embedder; the peer only
has to give it the handle. Thirty seconds is long against a handshake on
any working network and short against a person waiting.

## Alternatives

- **A timer inside the peer, with an injected clock**: the Contract gains a
  timer option and every embedder must supply one; the unit's checks need
  a fake clock.
- **No limit**: a hostile or broken peer makes requests
  wait until the peer is closed.
- **Dial again**: a hostile peer can make the unit dial repeatedly.
- **Fail the requests when the remote's abort arrives and no accepted
  session from that peer is in its handshake**: an honest race, the abort
  arriving before the other connection is accepted, then loses the
  requests, which PEER-DIAL-7 forbids.
