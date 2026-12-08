---
id: session-0011
kind: hole
about: [SES-IMP-3, SES-GC-1, SES-GC-3, SES-EXP-1]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Does a resolver descriptor (`resolve-me-desc`, the resolver of `op:listen`) count toward the `op:gc-exports` wire-delta?

CapTP Specification.md:828-840 (record `captp-d05-op-gc-exports`): "This
is achieved by reference counting the object with respect to how many
times a reference has been sent. Each time a reference is sent, the count
MUST be incremented ... another list containing the corresponding
`wire-delta` that reflects the number of times the reference has been
received since the last `op:gc-exports` message for that reference was
sent." A `resolve-me-desc` is "a `desc:import-object` which represents a
reference to a resolver object" (CapTP Specification.md:620-623, record
`captp-d05-op-deliver`), and the `op:listen` resolver "MUST be a
`desc:import` that is being imported" (CapTP Specification.md:685-686,
record `captp-d05-op-listen`). The Implementation Guide counts "the number
of times a given object has been referenced in CapTP messages"
(Implementation Guide.md:314) and lists resolvers as exports
(Implementation Guide.md:299-303). No passage says whether "sent" covers
descriptors outside `args`.

Readings, for a peer that receives `op:deliver <desc:export 0> ['fetch s]
false <desc:import-object 1>` and later releases import 1 after notifying
it:

1. Every occurrence counts, in `args`, as `resolve-me-desc` and as the
   `op:listen` resolver: the importer sends `op:gc-exports [1] [1]`.
2. Only occurrences in `args` (or in values) count: import 1 was never
   received as a value, so the importer sends no `op:gc-exports` for it,
   or a delta of 0.

A peer of reading 1 talking to a peer of reading 2 receives deltas smaller
than its counts and keeps each resolver exported for the life of the
session; in the other direction a peer receives a delta larger than its
count.

The pinned conformance suite does not tell them apart: its GC tests check
only references sent in `args` (tests/op_gc.py:52-130), and the resolver of
its `fetch` is never checked.

The project takes reading 1: decision `session-wire-delta-counting`
(SES-IMP-3, SES-GC-1, SES-EXP-1); an import that only arrived as a resolver
is released right after its notification (decision
`session-explicit-release`, SES-GC-3).

## Resolution

Settled locally by decision `session-wire-delta-counting` (decided): each
received `desc:import-object` or `desc:import-promise`, in `args`, as
`resolve-me-desc` or as an `op:listen` resolver, adds 1 to the wire count,
and each export emitted adds 1 to the export's count (SES-IMP-3,
SES-EXP-1). Whether "each time a reference is sent" covers the resolver
fields is for the owner to raise.
