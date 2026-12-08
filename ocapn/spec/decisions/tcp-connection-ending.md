---
id: tcp-connection-ending
kind: decision
status: needs-owner
affects: [TCP-RECV-3, TCP-END-1, TCP-END-2, TCP-END-3, TCP-CLOSE-1, TCP-CLOSE-2]
sources: [upstream:ts-captp-socket]
---
# Every end of a TCP connection but a socket error flushes the queued frames, sends end of stream and closes the socket without waiting for the peer; the netlayer writes no `op:abort` and keeps no half-open connection

## Decision

A connection ends at the first of: the embedder's `close()` or the
netlayer's `close()` (reason `local`), the peer's end of stream (`end`, or
`truncated` when part of a frame is buffered), a frame the messages frame
decoder rejects (`frame-error`), an `onOp` handler that throws
(`handler-error`) and a socket error (`socket-error`). Except after a socket
error, the unit then writes every byte that earlier `send` calls queued, ends
its side of the stream, and closes the socket once that is written, without
waiting for the peer to end its side (TCP-END-3). After a socket error the
socket is destroyed and queued bytes are discarded (TCP-END-2). When the peer
ends only its sending side, the connection ends all the same: the unit stops
accepting sends and ends its side after flushing (TCP-END-1). On a frame
error the unit writes nothing of its own, in particular no `op:abort`
(TCP-RECV-3). The embedder learns the reason from `onClose` once the socket
is closed.

Reason: an embedder that sends `op:abort` and then calls `close()` needs that
frame to reach the peer, so pending frames are flushed before end of stream;
the pinned suite's `CapTPSession.close` likewise sends `op:abort` and then
closes its socket (31f0b80, `utils/captp.py`), and its abort test
expects the target to end the connection after an `op:abort`, reading end of
stream (`ConnectionAbortedError`) or a timeout. Closing the socket without
waiting for the peer's end of stream means a test process can always exit
once its netlayers are closed, whatever the peer does; a peer that keeps
sending after that may see a reset instead of end of stream. CapTP has no
half-closed state, so a peer that stops sending has ended the session.
Whether to answer a framing fault with `op:abort` is a session decision: the
netlayer cannot encode a reason without knowing the session, and the session
learns of the fault from `onClose`. A peer sending a malformed frame
therefore sees end of stream with no `op:abort`.

## Alternatives

- **Keep the connection writable after a frame error, so the session can send
  `op:abort` before closing**: TCP-RECV-3 and TCP-END-3 change, and the
  `CloseInfo` would have to be reported before the end; the peer would see an
  `op:abort` before end of stream.
- **Wait for the peer's end of stream before closing the socket**: TCP-END-3
  and TCP-CLOSE-2 change; a peer that never closes keeps the netlayer's
  `close()` from fulfilling and the process alive.
- **Allow half-open connections**: TCP-END-1 changes; the session could keep
  sending to a peer that has stopped sending, which CapTP gives no meaning.
- **Discard queued frames on `close()` (destroy at once)**: TCP-END-3
  changes and an `op:abort` sent just before `close()` may never reach the
  peer (F1 to F3 fail).
