---
id: session-break-reasons
kind: decision
status: decided
affects: [SES-OUT-2, SES-OBJ-2, SES-BOOT-1, SES-BOOT-2, SES-RTE-1, SES-RSV-1, SES-VAL-4, SES-PRM-1, SES-END-3, SES-NOT-1]
sources: [upstream:captp-d05-promise-resolver-objects, upstream:captp-bootstrap-fetch, upstream:captp-d05-ending-session]
---
# Promises the engine breaks itself carry `<desc:error "…">`: a fixed text, or the message of the exception a handler threw and nothing else of it

## Decision

When the engine itself breaks a promise, the reason is
`record(symbol('desc:error'), [text])`. When a handler, `fetch` or
`bootstrapMethods` throws an `Error` whose `message` is a string that a
Syrup String can carry (no lone surrogate), the text is that message; its stack, name, cause and other properties are not sent.
When it throws anything else, the text is `handler failed`. The other
texts are fixed: `unknown swiss
number`, `bad fetch arguments`, `unknown bootstrap method`, `bad resolver
message`, `not a reference` (a message sent to a non-reference),
`released reference`, `unpassable value`, `promise cycle`, `unsupported
operation`, and, when the session ends, the end reason itself (the received
or sent abort reason, or `disconnected`) (SES-OUT-2 and the requirements it
lists). Reasons the peer or the application supply are passed through unchanged
(SES-PRM-2).

Reason: the pinned draft says only that `break` takes "a value that
represents an error", and warns that "including the contents of exception
objects or debugging information such as backtraces could unintentionally
leak sensitive information" (record `captp-d05-promise-resolver-objects`).
A stack trace names files, lines and functions of the application, so it
stays on this side. The message is what the handler's author wrote for
whoever called it, and a caller on another peer needs it to tell one failure
from another. The fixed texts leak nothing and make every vector
reproducible. The
`desc:error` record with one String is the Error encoding of decision
`unattested-passable-encodings`, which Endo reads as an error. Peers observe
the texts; a later passable-value unit may map them to its Error values.

## Alternatives

- **A fixed text for every exception** (the earlier rule): SES-OBJ-2 sends
  `handler failed` whatever was thrown; a caller on another peer cannot
  tell one failure of an object from another.
- **Send the stack as well**: file names, line numbers and function names
  of the application reach the peer.
- **Break with a bare String or Symbol**: SES-OUT-2 changes and every
  engine-made reason in the vectors becomes a String; Endo and a passable
  layer would not recognise them as errors.
