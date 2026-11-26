---
id: syrup-eager-size-limit
kind: decision
status: convention
affects: [SYRUP-DEC-1, SYRUP-DEC-2, SYRUP-DEC-16, SYRUP-LIM-2, SYRUP-LIM-3, SYRUP-STREAM-6, SYRUP-PREFIX-4]
sources: [syrup#D10, syrup#D18]
---
# LIMIT_SIZE is checked eagerly and allocation follows arrival

## Decision

The size check runs as soon as byte `s + M` is needed (not when it arrives),
and a declared length is checked against the limit before any payload is
buffered; payload buffers are never allocated from a declared length. Chosen by
the syrup author (D10, D18) so a stream peer can neither park an unfinished
M-byte value nor force a large allocation.

Triage: convention — when and how the size limit is enforced; the set of accepted inputs is the same and the alternatives are strictly worse.

## Alternatives

- **Check size when bytes arrive**: SYRUP-DEC-1/2, SYRUP-LIM-2 and
  SYRUP-STREAM-6 (`pending` < M) change; vectors M55-M60, P17, P22, P23 change.
  Not chosen.
- **Preallocate from the declared length**: SYRUP-LIM-3 changes; allocation
  failure could surface as RangeError. Not chosen.
