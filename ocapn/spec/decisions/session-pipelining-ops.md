---
id: session-pipelining-ops
kind: decision
status: decided
affects: [SES-ERR-4]
sources: [upstream:captp-d05-op-get]
---
# A received `op:get`, `op:index` or `op:untag` creates its answer broken with `err('unsupported operation')`

## Decision

A received `op:get`, `op:index` or `op:untag` is checked like an
`op:deliver` (its receiver as `to`, its `new-answer-pos` as `answer-pos`)
and then creates the answer promise at `new-answer-pos`, already broken
with `<desc:error "unsupported operation">` (SES-ERR-4, X13). The engine
never sends these operations.

Reason: the pinned draft defines them ("pipelines a request on
receiver-desc and exports the result at new-answer-pos", record
`captp-d05-op-get`), and the messages unit decodes them, but selecting a
field, an element or a tagged payload needs the passable-value layer
(Struct, List and Tagged values), which this unit does not have (decision
`session-value-layering`). Breaking the answer keeps the session alive and
gives a peer that pipelines on the answer, or listens to it, a definite
outcome; what the draft says of the receiver ("The promise should eventually
resolve to the value at the field", CapTP:738) is not done, which a peer
using them observes as a broken promise.

Proposals newer than the pinned draft are reported to withdraw these
operations; none is pinned in `sources.json`. So nothing more is built for
them, and the rule stands until a pinned source settles what a peer must do.

## Alternatives

- **Implement them on Syrup values**: SES-ERR-4 gains three requirements
  (a struct field by String key, a list element, a `desc:tagged` payload)
  that a passable-value unit would then have to keep in step with.
- **Abort the session**: SES-ERR-4 aborts with a new code; one unsupported
  request from an Endo peer ends the whole session.
