---
id: session-0012
kind: hole
about: [SES-IMP-3, SES-GC-4, SES-GC-5, SES-BOOT-1]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Is the bootstrap object at position 0 reference-counted, with what count does it start, and may `op:gc-exports` collect it?

The pinned draft exports the bootstrap object at position 0 implicitly:
"4. Export the bootstrap object at position `0`" (CapTP
Specification.md:97, record `captp-d05-establishing-connection`); "The
bootstrap object MUST be exported on each newly initialized CapTP session
at export position `0`" (CapTP Specification.md:420-422, record
`captp-d05-bootstrap`); "Position `0` is reserved for the bootstrap
object" (CapTP Specification.md:889, record `captp-d05-descriptors`). The
counting rule (CapTP Specification.md:828-844, record
`captp-d05-op-gc-exports`) has no exception for it, and no passage says
whether the implicit export counts as a sending. Searched CapTP and the
Implementation Guide for "bootstrap" near "count", "gc", "collect" and
"release": none.

Readings:

1. Position 0 is outside counting: it is never collected, an importer never
   sends `op:gc-exports` for it, and one naming it is ignored (or is a
   fault).
2. It is counted like any export, the implicit export at session start
   counting as one sending: an importer that no longer needs it sends
   `op:gc-exports [0] [n]`, n being 1 plus the occurrences of
   `desc:import-object 0` it received; when the count reaches 0 the
   bootstrap object is no longer exported on the session and a later
   `<desc:export 0>` names nothing.
3. It is counted from 0, only explicit occurrences adding to it.

Between peers of readings 1 and 2, `op:gc-exports [0] [1]` collects the
bootstrap object on one side and is ignored or a fault on the other; a
later `fetch` on `<desc:export 0>` succeeds or fails depending on the
exporter.

The pinned conformance suite never sends `op:gc-exports` for position 0
and never checks one for it; its position 0 also names its own resolvers
(hole `session-0013`).

The project takes reading 2: decision `session-wire-delta-counting`
(SES-IMP-3, SES-GC-4, SES-GC-5).

## Resolution

Settled locally by decision `session-wire-delta-counting` (decided):
position 0 has no exception; the bootstrap export at session start counts
as sent once, and the bootstrap object is counted, released and collected
like any other export (SES-IMP-3, SES-GC-4, SES-GC-5). Whether the
bootstrap object may be collected, and with what count it starts, is for
the owner to raise.
