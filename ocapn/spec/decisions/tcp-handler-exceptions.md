---
id: tcp-handler-exceptions
kind: decision
status: convention
affects: [TCP-CONN-2, TCP-RECV-4, TCP-RECV-7, TCP-END-6]
sources: []
---
# An exception from `onOp` or `onFrameError` ends the connection with reason `handler-error`; one from `onConnection` destroys the connection, rejecting `connect` with it for an outbound one; one from `onClose` is not handled

## Decision

If `onOp` throws, the connection ends with `{ reason: 'handler-error', error }`
carrying the thrown value, no later operation is delivered, and the
connection closes as every non-socket end does (TCP-RECV-4). The same holds
when `onFrameError` throws, and the frames it sent before throwing are still
written (TCP-RECV-7). If
`onConnection` throws, the connection's socket is destroyed and no handler is
ever called for it; for an outbound connection `connect` rejects with the
thrown value, unchanged, and for an inbound one the value is discarded, the
peer seeing only the connection close (TCP-CONN-2). What happens when
`onClose` throws is outside the contract (TCP-END-6).

Reason: the handlers run inside socket callbacks, where a thrown value would
otherwise become an uncaught exception in the process; ending the one
connection keeps a fault in one session from ending the others, and the
embedder still learns of it, through `onClose` or the rejected `connect`. An
`onConnection` failure leaves no handler to report to, except the caller of
`connect`. `onClose` is the last call the unit makes on a connection, so
there is nothing left for the unit to do with its exception. The choice is
visible only to the embedder: the peer sees end of stream either way.

## Alternatives

- **Let handler exceptions propagate as uncaught exceptions**: TCP-CONN-2 and
  TCP-RECV-4 change and the `handler-error` reason disappears; one faulty
  session handler would end the process with every connection in it.
- **Report an inbound `onConnection` failure through a netlayer-level error
  callback**: `listenTcp` gains a parameter; the embedder could equally catch
  inside its own `onConnection`.
