---
id: messages-0008
kind: hole
about: [MSG-REC-2]
found-by: spec-author
class: decision
status: resolved
blocks: false
evidence: []
---
# Is a zero wire-delta valid?

This is Q5 of the messages node. Decision D5 rejects a wire-delta of 0. If
peers send 0 to mean "no change", we reject their `op:gc-exports`.

The vector that tells the readings apart is MF97:
`opFromSyrup(<13'op:gc-exports[1+][0+]>)`. Today it throws `OUT_OF_RANGE`.
Under the alternative it is accepted, with `wireDeltas: [0]`.

## Resolution

The owner decides, and the answer is recorded as a decision node that affects
MSG-REC-2 (the minimum for wire-deltas in MSG-TYPE-2). MF97 is the
distinguishing vector.

Resolved (2026-11-26, messages revision 2): decided by `reject-zero-wire-delta`. MF97 and TE15 stay the distinguishing vectors.

## Endo

See decisions/reject-zero-wire-delta: Endo rejects a 0 wire-delta (PositiveIntegerListCodec), verdict same.
