---
id: positions-safe-integer-numbers
kind: decision
status: decided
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

## Endo

Endo keeps positions, wire-deltas and handoff-counts as unbounded `bigint`. The
Syrup reader returns `BigInt(numberString)` (`packages/ocapn/src/syrup/decode.js:126`),
and the position codecs only check the sign and, on write, require
`typeof value !== 'bigint'` → "value must be a bigint"
(`packages/ocapn/src/codecs/subtypes.js:11-16,31-36`). There is no 2^53-1 ceiling,
so a position above `MAX_POSITION` is accepted by Endo and is `OUT_OF_RANGE` for us.
In practice no peer reaches it. (Endo calls `Number(wireDelta)` when applying a gc
delta, `packages/ocapn/src/client/ocapn.js:949`.)

Endo-verdict: differs-big
Endo-change: the "bigint positions" alternative (MSG-TYPE-2, MSG-CONST-1, MSG-REC-1
field kinds, MSG-RT-2, every typed interface). No wire bytes Endo emits are
affected, because Endo never reaches 2^53.

Ruling (2026-11-26, owner): keep safe-integer numbers.
