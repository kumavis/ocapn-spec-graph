---
id: netlayer-tcp-0003
kind: hole
about: [TCP-END-3, TCP-CLOSE-1, TCP-CLOSE-2]
found-by: differential
class: contradiction
status: resolved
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

A connection that ends other than by a socket error keeps its socket after
ending its own side, reading and discarding what arrives, and releases it
once the peer's end of stream has arrived and the queued bytes are written,
at a socket error, or when `netlayer.close()` releases it, whichever comes
first (TCP-END-5, replacing the withdrawn TCP-END-3). No timer is started
(TCP-RES-2): the time such a socket is kept is bounded by the peer's end of
stream and by `netlayer.close()`, which releases every socket of the
netlayer once its queued bytes are written, without waiting for the peer
(TCP-CLOSE-2), so TCP-CLOSE-3 still holds. `onClose` is called once the
connection has ended and its queued bytes are written, without waiting for
the peer (TCP-END-6, replacing the withdrawn TCP-END-4). Vectors X25 and X26
(a peer that writes after the unit's end of stream gets no error), X27
(`onClose` before the peer ends) and O6 (`netlayer.close()` fulfils while a
peer has not ended) tell the readings apart; X25 and X26 fail against a
prototype that releases the socket without waiting for the peer.
