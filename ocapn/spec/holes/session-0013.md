---
id: session-0013
kind: hole
about: [SES-IMP-1, SES-IMP-3, SES-GC-4, SES-BOOT-1]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# The pinned suite exports its own resolvers and objects from position 0, which the draft reserves for the bootstrap object

The draft: "Position `0` is reserved for the [bootstrap object]" (CapTP
Specification.md:889, record `captp-desc-import-object`), and each side
exports its bootstrap object there (CapTP Specification.md:97 and 420-422).
The Implementation Guide's export table puts the first resolver at 1:
"`0 -> <bootstrap object>`", "`1 -> <bootstrap fetch resolve-me-desc>`"
(Implementation Guide.md:299-300).

The pinned conformance suite (31f0b80) allocates its own exports from 0:
`self._next_import_position = 0` (utils/captp.py:33), used for the
`resolve-me-desc` of its first `fetch` (utils/captp.py:169-176), while its
own bootstrap object is also `DescImportObject(position=0)`
(utils/captp.py:39-41). In the Gifter test it fulfils the target's `fetch`
with `self.e2g_session.next_import_object` (tests/third_party_handoffs.py:
410-415), an object exported at 0 on that session, and then expects the
target's `deposit-gift` at `<desc:export 0>` (lines 403-405 and 427-428),
so on one session position 0 names both its bootstrap object and the
fetched object.

So the suite and the draft disagree. What a receiver does with
`<desc:import-object 0>` arriving as a resolver differs by reading:

1. Position 0 always names the peer's bootstrap object (the draft): the
   receiver treats the resolver as the bootstrap object, and identity,
   equality and GC of the two are merged.
2. Position 0 is an ordinary import once the peer sends it: the receiver
   keeps a separate entry, but its `<desc:export 0>` is then ambiguous to a
   peer that also serves its bootstrap object there.

On the wire both readings send `<desc:export 0>` to notify the resolver, so
the suite's tests pass either way; they differ in GC (whether
`op:gc-exports [0] [n]` is sent) and in reference equality.

The project merges them (reading 1): import position 0 is one entry, the
peer's bootstrap Ref, counted and collected as decision
`session-wire-delta-counting` says ("what this side sees at import position
0 of a suite session is a resolver, and it is collected as one"); the
project's own exports start at 1 (decision `session-positions`).

## Resolution

Settled locally by decisions `session-wire-delta-counting` (decided) and
`session-positions` (convention): this side never exports anything but its
bootstrap object at 0, and treats a received position 0 as the one import
entry for the peer's bootstrap object, whatever the peer uses it for
(SES-IMP-1, SES-IMP-3, SES-GC-4). The disagreement between the suite and
CapTP Specification.md:889 is for the owner to raise with the suite's
maintainers.
