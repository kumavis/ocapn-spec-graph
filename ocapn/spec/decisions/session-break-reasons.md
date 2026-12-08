---
id: session-break-reasons
kind: decision
status: needs-owner
affects: [SES-OUT-2, SES-OBJ-2, SES-BOOT-1, SES-BOOT-2, SES-RTE-1, SES-RSV-1, SES-VAL-4, SES-PRM-1, SES-END-3, SES-NOT-1]
sources: [upstream:captp-d05-promise-resolver-objects, upstream:captp-bootstrap-fetch, upstream:captp-d05-ending-session]
---
# Promises the engine breaks itself carry `<desc:error "…">` with a fixed text; a handler's exception is never sent

## Decision

When the engine itself breaks a promise, the reason is
`record(symbol('desc:error'), [text])` with one of these texts: `handler
failed` (a handler, `fetch` or `bootstrapMethods` threw), `unknown swiss
number`, `bad fetch arguments`, `unknown bootstrap method`, `bad resolver
message`, `not a reference` (a message sent to a non-reference),
`released reference`, `unpassable value`, `promise cycle`, `unsupported
operation`, and, when the session ends, the end reason itself (the received
or sent abort reason, or `disconnected`) (SES-OUT-2 and the requirements it
lists). What a handler throws is not examined and never leaves this side.
Reasons the peer or the application supply are passed through unchanged
(SES-PRM-2).

Reason: the pinned draft says only that `break` takes "a value that
represents an error", and warns that "including the contents of exception
objects or debugging information such as backtraces could unintentionally
leak sensitive information" (record `captp-d05-promise-resolver-objects`).
A fixed text leaks nothing and makes every vector reproducible. The
`desc:error` record with one String is the Error encoding of decision
`unattested-passable-encodings`, which Endo reads as an error. Peers observe
the texts; a later passable-value unit may map them to its Error values.

## Alternatives

- **Send the exception's message**: SES-OBJ-2 changes and B9 and PB4 carry
  `err('boom')` and `err('bad car')`; application error text, possibly
  sensitive, reaches the peer.
- **Break with a bare String or Symbol**: SES-OUT-2 changes and every
  engine-made reason in the vectors becomes a String; Endo and a passable
  layer would not recognise them as errors.
