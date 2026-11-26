---
id: unattested-passable-encodings
kind: decision
status: needs-owner
affects: [MSG-WALK-2]
sources: [divergences#11]
---
# Encodings for Undefined, Null, Tagged and Error: <void>, <null>, <desc:tagged>, <desc:error>

## Decision

No pinned source gives a wire encoding for these Model types. The PM picked the
labels other implementations reportedly use (`<void>`, `<null>`, `<desc:tagged
tag payload>`, `<desc:error message>`), any value as a break reason, and
unknown labels in passable positions as protocol errors (item 11, labelled
"owner" there but never confirmed). The only current requirement it touches is
MSG-WALK-2, which names `desc:error` as an example of an ordinary
(non-descriptor) record; its real consumer is the future passable-value node.

Triage: needs-owner — fills an upstream gap with wire encodings no pinned source gives.

## Alternatives

- **Wait for upstream (#142, #248)**: nothing changes now; the passable-value
  node cannot be written. Open.
- **Other labels**: the future passable-value node changes. Confirm against
  Endo/Goblins before freezing.
