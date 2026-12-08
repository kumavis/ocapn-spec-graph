---
id: netlayer-session-interface
kind: decision
status: convention
affects: [TCP-LISTEN-1, TCP-DIAL-2, TCP-CONN-1, TCP-SEND-1, TCP-RECV-1, TCP-RECV-6]
sources: []
---
# The TCP netlayer exchanges decoded operations with its embedder through one `onConnection` callback that returns the connection's handlers (`onOp`, `onClose` and an optional `onFrameError`), for both directions

## Decision

The embedder gives `listenTcp` one `onConnection` callback. The unit calls it
once for every connection, inbound when it is accepted and outbound when
`connect` has established it, before any byte of that connection is read,
and the callback returns the connection's handlers: `onOp`, called with
each decoded operation (a messages `Op`) in arrival order; `onClose`,
called once with a `CloseInfo` (TCP-CONN-1, TCP-RECV-1); and, optionally,
`onFrameError`, called with the decoder's error for a frame it rejects,
while the connection can still send (TCP-RECV-6). The embedder sends
with `send(op)`, giving a messages `Op`, which the unit frames with the
messages `frame` function (TCP-SEND-1). `connect` fulfils with the same
connection object `onConnection` received (TCP-DIAL-2). `listenTcp` and
`connect` report every failure by rejecting their promise, never by throwing
(TCP-LISTEN-1, TCP-DIAL-1).

Reason: a session engine that knows nothing of the transport needs exactly
three things from a connection, a way to send an operation, the incoming
operations in order and one notice of the end, and the same glue then serves
inbound and outbound connections. Getting the handlers from `onConnection`
before reading starts means no operation can arrive before there is a handler
for it, so the unit needs no buffer of undelivered operations. Operations
rather than bytes keep framing and the frame decoder's limits inside the
unit, so the session engine never sees a partial frame. The choice is visible
only to the embedder; the bytes on the wire are those of the messages
framing either way.

## Alternatives

- **Bytes in both directions (`send(bytes)`, `onFrame(bytes)`)**: TCP-SEND-1
  and TCP-RECV-1 change and each embedder calls `frame` and runs its own
  frame decoder; framing faults would be found in the session layer, after
  the netlayer had already accepted the bytes.
- **An event emitter or an async iterator per connection**: TCP-CONN-1 and
  TCP-RECV-1 change; operations that arrive before a listener is attached
  must be buffered or are lost, and an iterator adds a queue whose length the
  peer controls.
- **Handlers passed to `connect` separately from `onConnection`**: TCP-CONN-1
  and TCP-DIAL-2 change, and the embedder writes the same glue twice.
- **Synchronous throws for argument faults**: TCP-LISTEN-1 and TCP-DIAL-1
  split their faults between throws and rejections, and a caller must handle
  both.
