---
id: syrup-incremental-decoders
kind: decision
status: convention
affects: [SYRUP-PREFIX-1, SYRUP-PREFIX-2, SYRUP-PREFIX-3, SYRUP-PREFIX-4, SYRUP-DEC-15, SYRUP-STREAM-1, SYRUP-STREAM-2, SYRUP-STREAM-4, SYRUP-STREAM-6]
sources: [syrup#D12]
---
# Three decoders share one algorithm: decode, decodePrefix and a resumable stream decoder

## Decision

`decodePrefix` reports unfinished input by returning `incomplete` (never
throwing), and a resumable stream decoder costs O(total bytes + calls) whatever
the chunking. Chosen by the syrup author (D12): re-running `decodePrefix` on a
growing buffer is quadratic under 1-byte chunks, which would violate NQ-1.

Triage: convention — decoder API shape; same bytes accepted.

## Alternatives

- **Only `decode` and `decodePrefix`**: the SYRUP-STREAM-* requirements
  disappear and each stream netlayer must build its own resumable parser. Not
  chosen.
