---
id: positions-safe-integer-numbers
kind: decision
status: needs-owner
affects: [MSG-TYPE-2, MSG-CONST-1, MSG-REC-1, MSG-RT-2]
sources: [upstream:model-integer, messages#D6]
---
# Positions, wire-deltas and handoff-counts are safe-integer numbers (max 2^53-1)

## Decision

These wire Integers become JS `number`s and must be at most `MAX_POSITION`
(2^53-1); larger values are OUT_OF_RANGE, never rounded; typed `-0` is emitted
as `0n`. Chosen by the messages author (D6): positions are table keys counted
from 0 or 1, so 2^53 is unreachable and `number` keys are cheaper.

Triage: needs-owner — sets a 2^53-1 ceiling on wire integers that a remote peer can hit, below Model.md's unbounded Integer.

## Alternatives

- **`bigint` positions (arbitrary precision as Model.md's Integer)**:
  MSG-TYPE-2, MSG-CONST-1, MSG-REC-1 field kinds, MSG-RT-2 and every typed
  interface change. Not chosen.
