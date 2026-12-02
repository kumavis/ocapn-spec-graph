---
id: unknown-label-codes
kind: decision
status: convention
affects: [MSG-DEC-1, MSG-DEC-2]
sources: []
---
# An unknown operation label is `UNKNOWN_OP` and an unknown descriptor label `UNKNOWN_DESC`, distinct from shape errors; a descriptor is never a message

## Decision

After the `NOT_RECORD` check, `opFromSyrup` throws `UNKNOWN_OP` when the
record's label is not a Symbol whose name is one of the ten operation labels
(MSG-DEC-1 step 2), before arity and field checks. This covers String labels
(MF4), labels differing in case (MF6), the empty Symbol (MF7), a record as a
label (MF8), every descriptor label (MF9), and operations this unit does not
define: `op:pick` (MF5), `op:deliver-only` (MF137), and the singular
`op:gc-export` and `op:gc-answer` (MF10, MF11). `descFromSyrup` applies this check
over the seven descriptor labels with `UNKNOWN_DESC` (MSG-DEC-2): every
operation label (MF14), String labels (MF16), and labels such as
`desc:import` and `desc:import-answer` (MF15, MF17). Both codes are distinct
from `NOT_RECORD`, `WRONG_ARITY`, `BAD_FIELD_TYPE` and the other shape codes.

Reason: the session that catches the error can tell a peer speaking another
dialect (an operation it does not know, such as `op:deliver-only` from the
November 2026 draft) from a known message that arrived malformed. Which code is thrown is visible only to callers of
this unit; on the wire the message is rejected either way. A descriptor is
never accepted as a message because no pinned text sends one at top level.

## Alternatives

- **One code for every malformed message**: MSG-DEC-1 step 2 and MSG-DEC-2
  lose `UNKNOWN_OP` and `UNKNOWN_DESC`, `MessageErrorCode` in the Contract
  loses them, and MF4 to MF11, MF14 to MF17 and MF137 change code. A session
  can no longer tell an unknown dialect from corruption without re-parsing the
  message.
