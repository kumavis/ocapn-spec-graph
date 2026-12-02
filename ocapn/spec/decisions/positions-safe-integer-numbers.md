---
id: positions-safe-integer-numbers
kind: decision
status: decided
affects: [MSG-TYPE-2, MSG-CONST-1, MSG-REC-1, MSG-RT-2]
sources: [upstream:model-integer]
---
# Positions, indexes, wire-deltas and handoff-counts are JS numbers of at most 2^53 − 1; larger wire values are `OUT_OF_RANGE`

## Decision

Every integer field of an operation or descriptor (the `position` and
`positive` kinds of MSG-REC-1: positions, `answerPos`, `index`,
`newAnswerPos`, wire-deltas and `handoffCount`) is a JS `number` in the typed
value. A wire Integer (a `bigint`) `i` is valid iff `m <= i <= MAX_POSITION`,
where `MAX_POSITION === 9007199254740991` (2^53 − 1, MSG-CONST-1), and becomes
`Number(i)`; a larger value is `OUT_OF_RANGE`, never rounded (MF77, OP6, OP15,
DE3). A typed `number` `x` is valid iff `Number.isSafeInteger(x) && x >= m`
and is emitted as `BigInt(x)`; `NaN`, ±`Infinity`, non-integers and values
above `MAX_POSITION` are `OUT_OF_RANGE` (TE5 to TE8, TE27), and `-0` is valid
and emitted as `0n` (MSG-TYPE-2, O16, O17). In the normal form, integers are
as MSG-TYPE-2 produces them (MSG-RT-2).

Reason: positions are keys of session tables counted up from 0 or 1, so no
session reaches 2^53; as JS `number`s they are cheaper table keys than
`bigint`s. The bound departs from the pinned Model, where an Integer is "An
arbitrary precision signed integer" (upstream record `model-integer`), and a
remote peer can reach it by sending a larger value, which is rejected rather
than rounded to a different position. Endo at 04974c8 keeps these integers as
unbounded `bigint`s and so accepts a position above `MAX_POSITION` that is
`OUT_OF_RANGE` here; no message Endo sends reaches the bound, so no message
it sends is affected.

## Alternatives

- **`bigint` integers of any size, as the Model's Integer**: MSG-TYPE-2 loses
  its bound, `MAX_POSITION` leaves MSG-CONST-1, the field types of MSG-REC-1
  and every typed interface in the Contract become `bigint`, MSG-RT-2's rule
  for `-0` goes, and MF77, TE7 and TE27 are accepted. Every caller then
  handles `bigint` keys, for values no session reaches.
