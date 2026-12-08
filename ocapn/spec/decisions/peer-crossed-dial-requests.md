---
id: peer-crossed-dial-requests
kind: decision
status: decided
affects: [PEER-CONN-2, PEER-DIAL-2, PEER-DIAL-3, PEER-DIAL-5, PEER-DIAL-6, PEER-DIAL-7, SES-API-1, SES-HS-6]
sources: [upstream:captp-op-start-session, upstream:ig-starting-sessions]
---
# A request is sent only on an established session, and a session that one side has seen established is never aborted as crossed hellos

## Decision

A request (a `fetch` or a `withdraw-gift`) waits until a session with its
peer is established and then runs, once. Nothing is sent for it while a
session is still in its handshake (PEER-DIAL-3). Once a request has run on
a session it is not run again: if that session later ends, by an abort or a
lost connection, the question it sent is broken with the end reason, and
the promise the application holds with it (PEER-DIAL-6).

A session that either side has seen established is not aborted as crossed
hellos. When two peers dial each other at once, the connection that loses
is aborted while both of its ends are still in the handshake, and any later
connection from a peer that already has an established session is the one
aborted (`DUPLICATE_SESSION`). This holds because the accepting side of a
connection sends its `op:start-session` only after the dialling side's has
passed every check, the crossed-hellos comparison included (decision
`session-handshake-checks`; SES-API-1, SES-HS-6): the dialling side sees
its session established only when the accepting side has kept the
connection. Two rules of the peer complete it. A dialled connection that
opens after its dial was already served by another session is closed
without a session (PEER-DIAL-2), so that it cannot be compared with, and
abort, a session the other side has seen established. And a dial whose own
session ended as `CROSSED_HELLOS` stays pending: its requests wait for the
connection that was kept (PEER-DIAL-5). So no request is lost to crossed
hellos (PEER-DIAL-7). Without those two rules, 201 and 365 of 3,000
sampled interleavings of two peers dialling each other lost a request or
aborted an established session; with them none of 32,000 did (the
reviser's runs of 2026-12-08 on transcriptions).

A dial left pending that way ends only when a session with that peer is
established or the peer is closed: the unit has no clock, and a remote peer
that aborts a dialled session with the reason `CROSSED_HELLOS` and never
completes a connection of its own keeps the requests waiting (hole
`peer-0008`).

Reason: a request cannot be withdrawn once sent, and repeating it would
send a `fetch` or a `withdraw-gift` twice when the first was in fact
answered. Under the earlier rule, in which both sides sent their
`op:start-session` at once, the side whose dialled connection was accepted
first could see that session established and send requests on it before
the other side aborted it as crossed hellos; those requests failed with
`err("CROSSED_HELLOS")`. The pinned draft allows that order of events; it
says only that "The lower of the two has its connection aborted". The
pinned suite's two crossed-hellos tests accept a connection, read the
dialler's `op:start-session` and never send one of their own on it
(`tests/op_start_session.py`:115-146), and its other tests send theirs
first on every connection they dial (`utils/captp.py`, `setup_session`), so
an accepting side that does not speak first is what the suite itself is.

A peer observes the choice: on a connection it dials, it receives no
`op:start-session` until it has sent its own.

## Alternatives

- **Both sides send `op:start-session` at once** (the earlier rule): a
  session can be established on one side and then aborted as crossed
  hellos; requests sent on it fail. A dialling peer that waits for the
  accepting side's `op:start-session` before sending its own works with
  that rule and not with this one; the pinned draft has each side send
  first, so such a peer does not follow it.
- **Hold the application's promise until the request's answer settles, and
  repeat the request when its session ended as crossed hellos**: messages
  sent to the promise are no longer pipelined on the request's answer, and
  a request can be sent twice.
