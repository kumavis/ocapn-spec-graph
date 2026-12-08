---
id: netlayer-tcp-0003
kind: hole
about: [TCP-END-3, TCP-CLOSE-1, TCP-CLOSE-2]
found-by: differential
class: contradiction
status: open
evidence: []
---
# The unit closes its socket without waiting for the peer, so a peer that is still writing gets a reset

TCP-END-3 has the unit write its queued bytes, send end of stream and close
the socket at once, and says that what a peer sees when it sends more bytes
afterwards is outside the contract. On Linux such a peer gets a TCP reset,
and its next write fails.

The pinned conformance suite's `test_abort_before_setup`
(`tests/op_abort.py`) sends an `op:abort` and then keeps using the
connection. Against the generated units it passed in every full run of the
suite and failed 24 times of 40 when run alone, with `BrokenPipeError`: the
session ends on the abort, the glue closes the connection, and when the
suite's next write arrives after the close the kernel resets it. The harness
builder measured this on 2026-12-08; the runs were not kept.

So the measure of progress can read 14 or 15 for the same code.

## Resolution

Open. The node must end a connection in a way that does not reset a peer
that sends after the unit's end of stream, and must say what bounds the time
the socket is kept.
