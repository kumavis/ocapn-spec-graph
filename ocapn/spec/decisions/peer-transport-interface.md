---
id: peer-transport-interface
kind: decision
status: convention
affects: [PEER-CONN-1, PEER-CONN-2, PEER-CONN-3, PEER-CONN-4, PEER-CONN-5, PEER-DIAL-1, PEER-DIAL-2, PEER-DIAL-4]
sources: []
---
# The peer is joined to a transport by a `Link` it sends on, a `Connection` it is told events on, and a `dial(locator, connection)` function, every event being a synchronous call

## Decision

The transport gives the peer one `Link` (`send(op)`, `close()`) per
connection. An inbound connection is reported by `accept(link)`, which
returns the peer's `Connection`; an outbound one is requested by the peer
calling `options.dial(locator, connection)` with a `Connection` it made, on
which the transport later calls `opened(link)` or `failed(reason)`, and may
call `failed` again once the peer has closed the link `opened` was given
(PEER-DIAL-4). On
either kind the transport then calls `receive(op)` for each decoded
operation, `receiveInvalid(error)` for one it could not decode, and
`closed()` once when the connection ended other than by the peer's
`close()`. The peer calls `link.close()` once: when the connection's
session ends, or at once for a dialled link that opens after its dial was
served or after `close` (PEER-CONN-1 to PEER-CONN-5, PEER-DIAL-1, PEER-DIAL-2,
PEER-DIAL-4). No method returns a JavaScript promise.

Reason: dialling is asynchronous by nature, and a test that holds several
peers in one process must be able to choose which connection event, queued
operation or turn happens next, and replay a trace of a model checker in
that order. With every event a plain call, nothing happens between two
calls the embedder makes, as with the session engine's `receive` and
turns. The interface mirrors the netlayer contract's (an operation in, an
operation out, a frame error, one end), so the glue to `netlayer-tcp` is a
few lines; handing the `Connection` to `dial` lets the transport report on
the right connection without an identifier. The choice is visible only to
the embedder; peers see the same operations either way.

## Alternatives

- **`dial` returns a promise of a connection**: PEER-DIAL-1, PEER-DIAL-2
  and PEER-DIAL-4 change; a test has to await microtasks to see a dial
  complete and cannot order it against other events.
- **Dial identifiers instead of a `Connection` per dial**: the transport
  reports `opened(id, link)` on the peer; the same information, plus a
  table on both sides.
- **Bytes instead of operations**: the peer would frame and decode,
  duplicating the netlayer's framing and limits.
