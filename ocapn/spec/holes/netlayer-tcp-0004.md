---
id: netlayer-tcp-0004
kind: hole
about: [TCP-END-2, TCP-CONN-2, TCP-END-6, TCP-CLOSE-2, TCP-RECV-5, TCP-RECV-6, TCP-RES-1, TCP-RES-2, TCP-DIAL-2]
found-by: implementer
class: clarification
status: open
evidence: []
---
# Points the revised node leaves unstated, reported at the second generation

The second generation's code and checks agreed: 112 of 112 checks passed
when they first met. The comparison with the first generation is clean:
2,000 comparison cases behave the same, the first generation's checks find
nothing in the new code, and the new checks fail on the first generation's
code only where the node changed (8 expected failures). Both agents
reported points where the node is silent. None changed the outcome of a
check.

What the implementation does where the node is silent:

- TCP-END-2: a socket that closes while the connection is open, with no end
  of stream and no error, is reported as `end`, or as `truncated` with the
  decoder's pending count. The node puts the `CloseInfo` outside the
  contract. Vector X11 relies on Node reporting the peer's reset as an
  error; if it ever did not, that row would fail.
- TCP-CONN-2: after `onConnection` throws, the connection object is closed
  (`open` false, `send` throws `CONNECTION_CLOSED`) and what `onConnection`
  sent before throwing is dropped.
- TCP-END-6, TCP-CLOSE-2: "the queued bytes are written" is read as all
  bytes handed to the operating system and this side's end of stream sent,
  not as acknowledged by the peer.
- TCP-END-6: an exception from `onClose` is caught and discarded.

What no check tests:

- TCP-CLOSE-2: whether `netlayer.close()` calls `close()` on its
  connections before it returns.
- TCP-RECV-5, TCP-RECV-6: "synchronously in the same event" cannot be
  observed without assuming how bytes are chunked. The checks assert that
  each operation is delivered without waiting for later bytes and that
  reading continues while the unit's own output is blocked.
- TCP-RES-1: the memory clause.
- TCP-RES-2: whether `setImmediate` or an unreferenced timer counts as a
  timer. The check counts `setTimeout` and `setInterval` in all their forms
  and a non-zero socket timeout.
- TCP-DIAL-2: IPv6 literals and name resolution on connect.

Method gap: the tool asks for a check name starting with each withdrawn
requirement ID (TCP-RECV-3, TCP-END-3, TCP-END-4), and for a trace comment
on each in the code. The check writer wrote one check per withdrawn ID that
asserts its replacement; the implementer marked them `req-none`.

## Resolution

Open. To be settled at the node's next revision.
