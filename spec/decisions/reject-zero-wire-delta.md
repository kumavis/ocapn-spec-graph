---
id: reject-zero-wire-delta
kind: decision
status: default
affects: [MSG-TYPE-2, MSG-REC-2]
sources: [upstream:captp-op-gc-exports, messages#D5, messages#Q5, divergences#23]
---
# A wire-delta of 0 is rejected

## Decision

Wire-deltas have minimum 1 (OUT_OF_RANGE for 0): CapTP says "list of positive
integers" and a zero delta can only be a bug. Chosen by the PM (item 23) and
the messages author (D5).

## Alternatives

- **Accept 0 as "no change"**: MSG-TYPE-2 (where the minimum is defined) and
  the delta kind in MSG-REC-2 change; vector MF97 flips. Not chosen.
