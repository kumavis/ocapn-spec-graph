---
id: session-0016
kind: hole
about: [SES-RSV-1, SES-PRM-1]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# What does a resolver do with a second `fulfill` or `break`, and what does a message to a resolver answer?

CapTP Specification.md:165-178 (record
`captp-d05-promise-resolver-objects`) gives the resolver's two methods:
"`fulfill`: Provide the promise with its fulfillment values", "This method
takes exactly one argument", and "Break takes a single argument". It says
nothing about a resolver whose promise is already resolved, nothing about
arguments of another shape, and nothing about the result of the message
itself (a `fulfill` sent with an `answer-pos` or a `resolve-me-desc`).
Searched CapTP for "already", "twice", "again", "once" in the promise
sections: none. The Implementation Guide, non-normative, has the resolver
"provide the promise once with a result ... Once it's got it's resolution,
it'll stop accepting new answers, just in case" (Implementation
Guide.md:209).

Readings, for two `op:deliver <desc:export r> ['fulfill 1] false
<desc:import-object 7>` and `... ['fulfill 2] false <desc:import-object
8>` to one resolver r:

1. The second is ignored; both messages' answers are fulfilled with an
   empty value (Undefined), so 7 and 8 each receive `['fulfill <void>]`.
2. The second is a fault: its answer is broken (8 receives `['break
   ...]`), or the session is aborted.
3. The second re-resolves the promise (listeners notified again).
4. The answer is the resolution value, or `true`, or never sent.

What a peer sees at 7 and 8, and whether a race between two resolvers ends
a session, differ by reading.

The pinned conformance suite sends its resolver messages with no answer
and no `resolve-me-desc` (tests/op_listen.py:67-72, 97-102 and 119-124) and never
resolves twice, so it accepts every reading.

The project takes reading 1, with any other argument shape breaking the
message's answer with `<desc:error "bad resolver message">` and leaving the
promise as it is, the promise resolved before the answer is fulfilled:
decision `session-resolver-messages` (SES-RSV-1).

## Resolution

Settled locally by decision `session-resolver-messages` (decided): a
resolver resolves once, ignores later `fulfill` and `break`, and answers
every well-formed message with `<void>` (SES-RSV-1, SES-PRM-1). The
encoding of `<void>` is decision `unattested-passable-encodings`. What a
resolver returns and does on a second resolution is for the owner to
raise.
