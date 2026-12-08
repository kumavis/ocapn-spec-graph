---
id: tcp-connection-ending
kind: decision
status: decided
affects: [TCP-RECV-6, TCP-RECV-7, TCP-END-1, TCP-END-2, TCP-END-5, TCP-END-6, TCP-CLOSE-1, TCP-CLOSE-2]
sources: [upstream:ts-captp-socket]
---
# A frame error is told to the embedder while the connection can still send; every end but a socket error flushes queued frames, sends end of stream and keeps the socket, discarding what arrives, until the peer ends its side or the netlayer is closed; the netlayer writes no `op:abort` of its own

## Decision

A connection ends at the first of: the embedder's `close()` or the
netlayer's `close()` (`local`), the peer's end of stream (`end`, or
`truncated` when part of a frame is buffered), a frame the messages frame
decoder rejects (`frame-error`), an `onOp` or `onFrameError` handler that
throws (`handler-error`) and a socket error (`socket-error`). When the
decoder rejects a frame, the unit pushes no more bytes to it. It then calls
the embedder's optional `onFrameError` with the `MessageError`,
synchronously and with the connection still open, so that what the embedder
sends then is written before the end of stream. The connection then ends
with `frame-error`, unless the handler closed it (`local`) or threw
(`handler-error`) (TCP-RECV-6, TCP-RECV-7). A truncated stream is not
reported this way; it ends like any end of stream (TCP-END-1). When the peer
ends only its sending side, the connection ends all the same.

Except after a socket error, the unit then writes every byte that `send`
calls queued and ends its side of the stream. It keeps the socket, reading
and discarding what arrives, until the first of: the peer's end of stream
has arrived and the queued bytes are written; a socket error;
`netlayer.close()` releasing it (TCP-END-5). `netlayer.close()` releases
every socket of the netlayer once its queued bytes are written, without
waiting for the peer (TCP-CLOSE-2). After a socket error the socket is
destroyed (TCP-END-2). `onClose` is called once the connection has ended and
its queued bytes are written, without waiting for the peer's end of stream
(TCP-END-6). The unit writes nothing of its own, in particular no
`op:abort`.

Reason: the session engine answers an undecodable operation with `op:abort`
(SES-ERR-1). The pinned suite's `test_start_session_with_invalid_version`
(31f0b80, `tests/op_start_session.py`) sends an `op:start-session` with an
unknown version, which the messages decoder rejects (`UNSUPPORTED_VERSION`),
and expects an `op:abort` in reply. Telling the embedder while the
connection can still send lets that abort reach the peer, and the netlayer
still knows nothing of sessions.

A socket released while the peer may still be sending makes the OS answer
the peer's next segment with a reset. The suite's `test_abort_before_setup`
(`tests/op_abort.py`) sends `op:abort`, then `op:start-session`, then reads,
expecting end of stream (`ConnectionAbortedError`) or a timeout. A reset
makes its write fail with `BrokenPipeError`, so its outcome depended on
timing (hole `netlayer-tcp-0003`). Keeping the socket until the peer's end
of stream lets such a peer write and then read end of stream. The suite's
`CapTPSession.close` (`utils/captp.py`) sends `op:abort` and closes its
socket, which releases ours.

The unit starts no timer (TCP-RES-2), so the time a socket is kept is
bounded by the peer's end of stream, a socket error and `netlayer.close()`.
A peer that never ends its side holds one socket until the netlayer is
closed. `netlayer.close()` does not wait for peers, so a test process can
always exit once its netlayers are closed (TCP-CLOSE-3); a peer still
sending at that moment may see a reset. `onClose` does not wait for the
peer, so the embedder learns that a connection ended whatever the peer does.
Flushing queued frames before end of stream lets an `op:abort` sent just
before `close()` reach the peer. The drafts say nothing of a connection closed in one direction; this unit
treats a peer that stops sending as having ended the session. A truncated frame has no
`MessageError` and comes from a peer that has stopped sending, so the
session learns of it from `onClose`.

Peers observe the choice: whether an `op:abort` reaches them after a framing
fault, and whether their writes after this side's end of stream are reset.

The first generation of the unit wrote nothing after a frame error and
released the socket once flushed. Run against the pinned suite on
2026-12-08, that failed the invalid-version test and made the abort test
depend on timing (holes `netlayer-tcp-0002`, `netlayer-tcp-0003`).

## Alternatives

- **Write nothing after a frame error and report it only in `onClose` once
  the socket is closed:** TCP-RECV-6 and TCP-RECV-7 give way to a single
  frame-error rule; vectors X20 to X22 and X26 change. The session's
  `op:abort` never reaches the peer, and the suite's
  `test_start_session_with_invalid_version` fails with
  `ConnectionAbortedError`.
- **A required `onFrameError`, or reporting the error through `onOp`:** the
  Contract changes for every embedder (a required handler), or `onOp` takes
  a union type. An optional handler keeps embedders that do not need it
  unchanged.
- **The netlayer sends `op:abort` itself on a frame error:** TCP-RECV-6 and
  TCP-SEND-1 change. The netlayer would choose the abort reason, which is
  the session's business, and the session would not learn that its session
  ended.
- **Release the socket once flushed, without waiting for the peer:**
  TCP-END-5 reverts to a rule that does not keep the socket; vectors X25 and
  X26 fail. A peer that writes after this side's end of stream is reset, and
  the suite's abort test passes or fails by timing.
- **Wait for the peer's end of stream in `netlayer.close()` too:**
  TCP-CLOSE-2 changes. A peer that never ends keeps `close()` from
  fulfilling and the process alive.
- **A linger timeout bounding the wait:** TCP-END-5 and TCP-RES-2 change,
  and the Contract gains an option and an injected clock (DET-2) so checks
  stay deterministic.
- **`onClose` only after the socket has closed:** TCP-END-6 changes and
  vector X27 fails. A peer that never ends its side would keep the embedder
  from learning of the end until the netlayer is closed.
- **Allow half-open connections:** TCP-END-1 changes. The session could
  keep sending to a peer that has stopped sending, which CapTP gives no
  meaning.
- **Discard queued frames on `close()` (destroy at once):** TCP-END-5
  changes, and an `op:abort` sent just before `close()` may never reach the
  peer (vectors F1 to F3 fail).
