---
id: netlayer-tcp-0001
kind: hole
about: [TCP-CONN-3, TCP-END-2, TCP-END-3, TCP-END-4, TCP-ERR-1, TCP-LISTEN-1, TCP-CLOSE-2, TCP-RECV-5, TCP-RES-1]
found-by: implementer
class: clarification
status: resolved
evidence: []
---
# Points the node leaves unstated, reported by the implementer and the check writer at the first generation

The first generation's code and checks agreed: 111 of 112 checks passed when
they first met, and the other, an IPv6 check, is skipped on a machine with no
`::1`. Both agents reported points where the node says nothing or says
something a check cannot observe. None changed the outcome of a check. They
are listed here for the node's next revision.

What the implementation does where the node is silent:

- TCP-CONN-3, TCP-END-2: a socket can close with no end-of-stream and no
  error event while the connection is open. The implementation ends the
  connection with `{ reason: 'socket-error', error }`, `error` being a new
  `Error('socket closed')`.
- TCP-END-3: the socket is closed once the queued bytes are written. If the
  peer never reads, a large queue never drains, and the connection and
  `netlayer.close()` never finish. The node's text implies this; it does not
  say it.
- TCP-ERR-1: for a code with no cause the error has no own property `cause`;
  the property reads as `undefined`.
- TCP-LISTEN-1, TCP-LOC-1: with `host: 'localhost'` the location keeps that
  string, whichever address family Node binds.
- TCP-CONN-2, TCP-CLOSE-2: `netlayer.close()` waits for the socket of a
  connection whose `onConnection` threw.
- TCP-LISTEN-1: whether `port: -0` counts as 0 is not stated.
- TCP-CLOSE-2: whether a connection attempted after `close()` returns is
  refused is not stated; the checks assert only that `onConnection` is not
  called for it.
- The vectors' plain peer must be made with Node's default
  `allowHalfOpen: false`; with `true` it never sees its own close. The node's
  harness section does not say so.

What no check tests:

- TCP-END-4: that `onClose` comes after the socket has closed cannot be seen
  through the Contract.
- TCP-END-2: that queued bytes are discarded after a socket error.
- TCP-RES-1: the memory bound; only time scaling is measured.
- TCP-LISTEN-1 item 5 for a host that does not resolve.
- TCP-RECV-5 is tested on the assumption that a 45-byte loopback write
  arrives as one chunk, which the node puts outside the contract: that check
  could fail falsely.
- The comparison cases cover only the synchronous surface (TCP-CONST-1,
  TCP-ERR-1, the option faults of TCP-LISTEN-1): the comparison interface
  does not await a promise.

## Resolution

Settled at the node's revision, point by point:

- A socket that closes while the connection is open with neither end of
  stream nor error: its `CloseInfo` is outside the contract; `onClose` is
  still called once (TCP-END-2, TCP-END-6).
- A peer that never reads: queued bytes are always written before the end of
  stream, so such a peer holds back `onClose` and `netlayer.close()` until
  it reads (TCP-SEND-3, TCP-END-6, TCP-CLOSE-2); vector Q1.
- TCP-ERR-1: whether `cause` is an own property when it is `undefined` is
  outside the contract (TCP-ERR-1).
- `host: 'localhost'`: already stated by TCP-LOC-1 (the location deep-equals
  `peerLocator` with `options.host`) and vector L2.
- The socket of a connection whose `onConnection` threw is among those
  `netlayer.close()` waits for (TCP-CLOSE-2).
- `port: -0` is an integer from 0 to 65535 and equals 0 (TCP-LISTEN-1,
  TCP-LOC-1); vector L6.
- A connection attempted after `netlayer.close()` returns is refused
  (TCP-CLOSE-2); vector O7.
- The vectors' plain peer uses Node's default `allowHalfOpen: false` unless
  a row says otherwise (harness note).
- `onClose` timing is now stated by what a check can observe (TCP-END-6;
  X17, X20, X27); the discarding of queued bytes after a socket error is
  outside the contract (TCP-END-2).
- TCP-RES-1's memory bound stays a requirement (constraint NQ-1); a check
  can measure it through the heap.
- TCP-LISTEN-1 item 5 for a host that does not resolve stays a
  requirement; no vector pins it, since the result depends on the resolver.
- TCP-RECV-5: the harness says that no check may assume one `write` arrives
  as one chunk.
- That comparison cases do not await promises is a property of the target's
  comparison interface, not of this node.
