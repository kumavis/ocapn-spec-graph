---
id: session-wire-delta-counting
kind: decision
status: needs-owner
affects: [SES-IMP-3, SES-GC-1, SES-GC-4, SES-GC-5, SES-EXP-1]
sources: [upstream:captp-d05-op-gc-exports, upstream:captp-d05-descriptors, upstream:captp-d05-bootstrap]
---
# Every received import descriptor counts one toward the wire-delta, resolvers included; position 0 is never counted or collected

## Decision

Each occurrence of `desc:import-object k` or `desc:import-promise k`
(k ≥ 1) that this side receives adds 1 to the import's wire count: in
`args` (several occurrences in one message count several times), as the
`resolveMe` of `op:deliver` and as the resolver of `op:listen`
(SES-IMP-3). The `op:gc-exports` this side sends carries that count, one
position per operation (SES-GC-1). Symmetrically, each export this side
emits adds 1 to the export's count, in arguments and in notifications
(SES-EXP-1). Position 0, the bootstrap object, is neither counted nor
collected on either side: received occurrences of `desc:import-object 0`
change nothing, releasing the peer's bootstrap Ref sends nothing, and
`op:gc-exports` entries for position 0 are ignored (SES-GC-4, SES-GC-5).

Reason: the pinned draft says "Each time a reference is sent, the count MUST
be incremented" (record `captp-d05-op-gc-exports`) without excepting any
field, and a resolver descriptor is a reference sent; counting every field
means both sides agree on every count whatever fields a peer uses. The
conformance suite sums deltas per occurrence (`tests/op_gc.py`, four
occurrences in one message must sum to 4) and exports its own resolvers at
position 0 (`utils/captp.py`, `_next_import_position = 0`): with position 0
uncounted, this side fulfills such a resolver and never sends a
`op:gc-exports` for the peer's bootstrap object, which "MUST be exported on
each newly initialized CapTP session at export position 0" (record
`captp-d05-bootstrap`). A peer that does not count resolver descriptors
receives deltas larger than its counts for those imports.

## Alternatives

- **Count only descriptors in `args`**: SES-IMP-3 loses the resolver
  fields, and the `op:gc-exports` that follows a notification (SES-GC-3)
  carries one less; a peer that counts resolvers as sent references keeps
  them exported for ever.
- **Count and collect position 0 like any other**: SES-GC-4 is withdrawn;
  this side would send `op:gc-exports` for the peer's bootstrap object after
  fulfilling a suite resolver at position 0, and a peer that counts its
  bootstrap object could unexport it.
- **Batch several positions per `op:gc-exports`**: SES-GC-1 changes and the
  vectors' outputs merge; the peer sees fewer messages, with the same sums.
