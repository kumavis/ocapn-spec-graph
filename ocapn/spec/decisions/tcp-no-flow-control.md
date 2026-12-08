---
id: tcp-no-flow-control
kind: decision
status: needs-owner
affects: [TCP-SEND-3, TCP-RECV-5, TCP-RES-2]
sources: []
---
# The TCP netlayer has no flow control, connection limit or timeout: sends queue without limit, reading never pauses, and only the frame size limit bounds what a peer makes it buffer

## Decision

`send` never blocks and never discards a frame: bytes the socket cannot take
yet are queued, with no limit, until written or until a socket error ends the
connection (TCP-SEND-3). The unit reads every connection continuously and
calls `onOp` as each frame completes; it never pauses reading (TCP-RECV-5).
It accepts every inbound connection, sets no limit on their number, and uses
no timer: no connect, idle or close timeout (TCP-RES-2). What a peer can make
the unit buffer per connection is bounded by the frame decoder's
`maxFrameBytes` (TCP-RES-1).

Reason: the netlayer is for running a conformance suite on a local machine,
whose peers send a handful of small messages; there a queue never grows and a
timeout only adds nondeterminism, which constraint DET-1 excludes from the
unit (it reads no clock). A session that needs flow control or timeouts has
the information this unit lacks (outstanding answers, how long it will
wait). The choice is security-relevant: a peer that never reads makes the
sender's queue grow without bound, and a peer can open connections until
the process runs out of descriptors. The transport is unauthenticated and
unencrypted in any case and is not meant to face untrusted networks.

## Alternatives

- **A `send` that reports backpressure (a boolean, or a promise that waits
  for drain)**: TCP-SEND-1 and TCP-SEND-3 change, and the contract gains a
  drain signal that every embedder must handle.
- **A limit on queued bytes that ends the connection**: TCP-SEND-3 changes
  and the contract gains an option, a default and a `CloseInfo` reason.
- **Pause reading while the embedder is busy**: TCP-RECV-5 changes; the
  embedder's handlers are synchronous, so there is no busy state to observe.
- **Connect and idle timeouts**: TCP-DIAL-2 and TCP-RES-2 change, and the unit
  needs an injected clock (DET-2) for checks to stay deterministic.
