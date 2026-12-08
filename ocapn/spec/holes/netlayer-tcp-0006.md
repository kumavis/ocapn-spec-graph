---
id: netlayer-tcp-0006
kind: hole
about: [TCP-END-1, TCP-END-5, TCP-END-6, TCP-RECV-6, TCP-RECV-7, TCP-CLOSE-1, TCP-CLOSE-2]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# What ends a connection: an end of stream without `op:abort`, one side closing only its sending half, and what a side does after sending `op:abort`

The pinned drafts say how a session ends, not how its connection does:
"a session may end due to an unrecoverable error or because either side
wishes to end it. Both situations are covered by the [`op:abort`] message.
When this is received the session should be severed and unresolved
promises broken" (CapTP Specification.md:125-128, record
`captp-d05-ending-session`); "when this is sent the connection should be
severed and any per session information ... should be removed" (CapTP
Specification.md:646-648, record `captp-d05-op-abort`); "the session MUST
be aborted" and "the connection MUST be aborted" for a second
`op:start-session` and a wrong version (CapTP Specification.md:531-535);
"Messages sent should be delivered while the session remains active"
(Netlayers.md:31, record `netlayers-d05-properties`). Searched every
pinned draft and the Implementation Guide for "half", "end of stream",
"EOF", "close", "shutdown", "reset" and "frame": nothing else, and no
framing of operations on a byte stream at all.

What two implementations can do differently, each with what the peer sees:

1. "Aborted" without `op:abort`: a side that closes the connection on a
   version mismatch without sending `op:abort` leaves the peer only an end
   of stream.
2. End of stream with no `op:abort` before it: the receiver ends the
   session (breaking its promises), or treats it as a fault, or waits.
3. Half-close: a peer that ends its sending half but keeps reading can
   still receive operations under one reading; under another the session
   is over and the other side sends nothing more.
4. After sending `op:abort`: the side closes its socket at once, so a peer
   still writing receives a TCP reset and may lose the `op:abort` itself
   if it was unread; or it ends its sending half and keeps reading,
   discarding, until the peer's end of stream.
5. An undecodable frame: the side sends `op:abort` and then closes, or
   closes without one.

The pinned conformance suite (31f0b80) frames operations as netstrings
(record `ts-captp-socket`) and treats "aborted" as sending `op:abort`: it
expects an `op:abort` in reply to an unknown `captp-version`
(tests/op_start_session.py:47-68). Its `close` sends `op:abort` and closes
its socket at once (utils/captp.py:71-78). Its abort test sends `op:abort`,
then `op:start-session`, then reads, and accepts an end of stream or a
timeout (tests/op_abort.py:23-37); a reset on its write fails it, so under
reading 4's first branch its outcome depends on timing (hole
`netlayer-tcp-0003`).

The project: a frame error is passed to the session while the connection
can still send, so the session's `op:abort` is written; every end except a
socket error writes the queued frames, sends end of stream and keeps
reading and discarding until the peer's end of stream; the peer ending its
sending half ends the connection; the netlayer writes no `op:abort` of its
own: decision `tcp-connection-ending` (TCP-END-1, TCP-END-5, TCP-END-6,
TCP-RECV-6, TCP-RECV-7, TCP-CLOSE-1, TCP-CLOSE-2).

## Resolution

Settled locally by decision `tcp-connection-ending` (decided). How a
CapTP connection is ended on a stream transport, and whether half-closed
connections exist, is for the owner to raise; the pinned suite's tests
pass under the project's choice and depend on timing under an immediate
close.
