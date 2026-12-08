---
id: netlayer-tcp-0002
kind: hole
about: [TCP-RECV-3, TCP-END-3, TCP-CONN-3]
found-by: differential
class: contradiction
status: resolved
evidence: [spec/holes/evidence/netlayer-tcp/conformance-2026-12-08.txt]
---
# After an undecodable frame the connection is closed before the embedder can send anything, so the session's `op:abort` never reaches the peer

TCP-RECV-3 ends the connection when the frame decoder rejects a frame, and
the embedder first hears of it in `onClose`, when the socket is closed
(TCP-END-4). The session engine answers an undecodable operation with an
`op:abort` (SES-ERR-1), but by then nothing can be sent.

The pinned conformance suite's `test_start_session_with_invalid_version`
(`tests/op_start_session.py`) sends an `op:start-session` with an unknown
version and expects an `op:abort` in reply. The `messages` decoder rejects
that operation (`UNSUPPORTED_VERSION`), the netlayer closes, and the suite
reads end of stream: the test ends in `ConnectionAbortedError: Socket
closed` (the evidence file is the run of 2026-12-08 against the generated
units, 15 of 24 tests passing).

The node recorded this choice as decision `tcp-connection-ending`, whose
alternative, leaving the connection writable so that the session can send an
abort, is what the suite requires.

## Resolution

A frame the decoder rejects is told to the embedder while the connection can
still send. `ConnectionHandlers` gains an optional `onFrameError(error:
MessageError)`, called once, synchronously in the event of the fault, with
the connection open; what it sends is written before the end of stream, and
the connection then ends with `frame-error` (or `local`, if the handler
closed it; `handler-error`, if it threw). TCP-RECV-3 is withdrawn and
replaced by TCP-RECV-6 and TCP-RECV-7; TCP-CONN-3, TCP-RECV-1, TCP-DET-1
and the Contract name the new handler. A truncated stream is not reported
through `onFrameError`: the peer has ended its side, and the connection ends
as for any end of stream (TCP-END-1). Vectors X20 to X24 and X26 tell the
readings apart: X20, X21, X22 and X26 fail against the same prototype
without `onFrameError`.
