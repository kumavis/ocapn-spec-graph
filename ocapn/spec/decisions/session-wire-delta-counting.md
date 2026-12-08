---
id: session-wire-delta-counting
kind: decision
status: decided
affects: [SES-IMP-3, SES-IMP-1, SES-REL-1, SES-DLV-1, SES-GC-1, SES-GC-4, SES-GC-5, SES-GC-6, SES-VAL-2, SES-EXP-1]
sources: [upstream:captp-d05-op-gc-exports, upstream:captp-d05-descriptors, upstream:captp-d05-bootstrap]
---
# Every received import descriptor counts one toward the wire-delta, resolvers and position 0 included; the bootstrap object is collected like any other export

## Decision

Each occurrence of `desc:import-object k` or `desc:import-promise k` that
this side receives adds 1 to the import's wire count, for every position k,
0 included: in `args` (several occurrences in one message count several
times), as the `resolveMe` of `op:deliver` and as the resolver of
`op:listen` (SES-IMP-3). The `op:gc-exports` this side sends carries that
count, one position per operation (SES-GC-1). Symmetrically, each export
this side emits adds 1 to the export's count, in arguments and in
notifications (SES-EXP-1).

Position 0 has no exception. The bootstrap object is exported at position 0
when the session starts, and that export counts as sent once on each side:
this side's export 0 starts with count 1, and its import entry 0 starts
with wire count 1, held by the application through `bootstrap()`. From then
on position 0 is counted and collected like any other. When the application
releases the peer's bootstrap Ref this side sends `op:gc-exports` for
position 0 with its count. When the peer's `op:gc-exports` brings this
side's count for position 0 to nothing, the bootstrap object is no longer
exported on the session, and a message to position 0 is a fault like one to
any unknown export; if this side writes its bootstrap object again, it is
exported at position 0 again (SES-GC-4, SES-GC-5, SES-EXP-1).

Reason: the pinned draft says "Each time a reference is sent, the count MUST
be incremented" (record `captp-d05-op-gc-exports`) without excepting any
field or any position, and a resolver descriptor is a reference sent;
counting every mention means both sides agree on every count whatever
fields a peer uses. The draft says the bootstrap object "MUST be exported on
each newly initialized CapTP session at export position 0" (record
`captp-d05-bootstrap`) and nothing about whether it may be collected, or
with what count it starts; one rule for every position needs no special
case. The conformance suite sums deltas per occurrence (`tests/op_gc.py`,
four occurrences in one message must sum to 4). It also exports its own
resolvers from position 0 (`utils/captp.py`, `_next_import_position = 0`),
so what this side sees at import position 0 of a suite session is a
resolver; it is counted as one, and collected once the application has
released the bootstrap Ref. A peer that does not count resolver
descriptors receives deltas larger than its counts for those imports.

## Alternatives

- **Position 0 neither counted nor collected** (the earlier rule): received
  occurrences of `desc:import-object 0` change nothing and no
  `op:gc-exports` is ever sent for position 0. A peer that counts position
  0 keeps it exported for ever.
- **Count only descriptors in `args`**: SES-IMP-3 loses the resolver
  fields, and the `op:gc-exports` that follows a notification (SES-GC-3)
  carries one less; a peer that counts resolvers as sent references keeps
  them exported for ever.
- **Batch several positions per `op:gc-exports`**: SES-GC-1 changes and the
  vectors' outputs merge; the peer sees fewer messages, with the same sums.
