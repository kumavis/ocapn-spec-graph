---
id: session-0015
kind: hole
about: [SES-OBJ-2, SES-OUT-2, SES-RTE-1, SES-BOOT-1, SES-BOOT-2]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# What does a promise break with when a handler throws or the engine fails a message, and what of the exception may be sent?

The pinned draft leaves the value to the sender: `break` "takes a single
argument, a value that represents an error that occured", and "The value
of errors transmitted over CapTP is up to the transmitting party. However,
including the contents of exception objects or debugging information such
as backtraces could unintentionally leak sensitive information" (CapTP
Specification.md:175-186, record `captp-d05-promise-resolver-objects`).
The Model defines an Error type but no encoding and no contents: "We have
not yet converged on consensus for any particular details about the
modeling of errors ... the only hard requirement is that an error round
trip to an error" (Model.md:474-491). Searched CapTP, Model, Notation and
the Syrup draft for an Error encoding (`desc:error`, "error" record): none.
The Implementation Guide's example breaks with a String:
`['break "Unkown error occured"]` (Implementation Guide.md:292).

So which value a receiver gets when a handler throws is open, and so is
whether the receiver can tell it is an Error. Readings, for a handler that
throws `new Error('no such car')` in a delivery that asked for an answer:

1. A bare String: `['break "no such car"]` (the guide's example).
2. A Symbol or a fixed value carrying nothing of the exception.
3. An Error record, `['break <desc:error "no such car">]`, which some
   implementations read as an Error and others as an unknown record.
4. Any of these with more of the exception (stack, name, cause).

The pinned conformance suite breaks a promise with the Symbol `oh-no`
and expects it passed through unchanged (tests/op_listen.py:95-107), and
for a failing handler checks only that the reason is one value
(tests/op_deliver.py:136-138), so it accepts every reading.

The project takes reading 3 with the exception's message and nothing else
(a fixed text when the thrown value is not an `Error` with a String
message), and fixed texts for the engine's own failures: decision
`session-break-reasons` (SES-OBJ-2, SES-OUT-2, SES-RTE-1, SES-BOOT-1,
SES-BOOT-2); the record's encoding is decision
`unattested-passable-encodings`.

## Resolution

Settled locally by decisions `session-break-reasons` (decided) and
`unattested-passable-encodings`: engine-made reasons are
`<desc:error text>`, the text being the thrown `Error`'s message or a
fixed text (SES-OUT-2, SES-OBJ-2). The Error encoding and what of an
exception may cross the wire are for the owner to raise (ocapn issue 142,
which Model.md:493 cites, is where the draft tracks it).
