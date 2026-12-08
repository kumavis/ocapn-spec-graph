---
id: session-0007
kind: hole
about: [SES-API-1, SES-HS-1, SES-HS-6, PEER-DIAL-3, PEER-DIAL-6]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Does the accepting side send `op:start-session` before it has the dialler's, and may a session one side has seen established still be aborted as crossed hellos?

The pinned draft has both sides send first and receive second.
CapTP Specification.md:89-96 (record `captp-d05-establishing-connection`):
"each side MUST perform the following steps in order: 1. Create a
per-session cryptography key pair ... 2. Send a `op:start-session` message
3. Receive and verify the remote endpoints's `op:start-session` 4. Export
the bootstrap object at position `0`." CapTP Specification.md:491-492
(record `captp-op-start-session`): "Both parties MUST send an
`op:start-session` message upon a new session." The Implementation Guide
says the same (Implementation Guide.md:88, record `ig-starting-sessions`):
"Alisha transmits this message ... She then reads on the channel ...
looking for the remote peer's `op:start-session` message."

The crossed-hellos text (CapTP Specification.md:546-567) says which
connection loses ("The lower of the two has its connection aborted") but
not when that may happen relative to either side considering its session
established, and nothing about messages already sent on the losing
connection. Searched CapTP, Netlayers and the Implementation Guide for
"established", "crossed", "lost", "retry" and "resend": no other passage.

Readings, for two peers A and B that dial each other at once (A→B on
connection 1, B→A on connection 2):

1. Both sides send `op:start-session` at once on every connection (the
   draft's order). A can receive B's `op:start-session` on connection 1,
   consider that session established and send `op:deliver` on it before B,
   which has connection 2 still in its handshake, compares the two and
   aborts connection 1. On the wire A sees an established session answered
   by `op:abort`; what it sent there is lost, and the draft does not say
   whether it is resent on connection 2.
2. The accepting side sends its `op:start-session` only after the
   dialler's has passed every check, the crossed-hellos comparison
   included. A dialler then sees its session established only once the
   accepting side has kept the connection, so no session either side has
   seen established is aborted as crossed hellos; a later connection from a
   peer with an established session is a duplicate. On the wire, on every
   connection a peer dials, it receives nothing until it has sent its own
   `op:start-session`.

The readings interoperate (a dialler always sends first under both); they
differ in whether a peer can lose requests to a crossed-hellos abort.

The pinned conformance suite (31f0b80) takes the accepting role of reading
2: its two crossed-hellos tests accept the target's connection and wait for
the target's `op:start-session`, sending nothing on that connection
(tests/op_start_session.py:115-120 and 172-177), and every connection it
dials sends first (utils/captp.py:47-69, `setup_session`). So the suite and
the draft's step order disagree for the accepting side.

The project takes reading 2: decisions `session-handshake-checks`
(SES-API-1, SES-HS-1, SES-HS-6) and `peer-crossed-dial-requests` (a request
waits for an established session and runs once, PEER-DIAL-3, PEER-DIAL-6).

## Resolution

Settled locally by decisions `session-handshake-checks` and
`peer-crossed-dial-requests` (decided): the accepting side waits for the
dialler's `op:start-session` and its checks before sending its own
(SES-API-1, SES-HS-1), crossed hellos are compared only while both ends of
the losing connection are in the handshake (SES-HS-6), and a request runs
once, on the first established session (PEER-DIAL-3, PEER-DIAL-6). The
upstream question, whether the draft's step order binds the accepting side
and what becomes of messages sent on a connection lost to crossed hellos,
is for the owner to raise; this departs from the draft's step order for
the accepting side.
