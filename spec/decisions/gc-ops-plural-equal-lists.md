---
id: gc-ops-plural-equal-lists
kind: decision
status: needs-owner
affects: [MSG-REC-1, MSG-DEC-1, MSG-DEC-3, MSG-ENC-1]
sources: [upstream:captp-op-gc-exports, upstream:captp-op-gc-answers, messages#D5, divergences#23, divergences#33]
---
# GC operations: plural labels, equal-length lists, duplicates and empty lists kept

## Decision

Only `op:gc-exports` and `op:gc-answers` exist (the singular `op:gc-answer`
CapTP still mentions is unknown); the two gc-exports lists must have equal
length (LIST_LENGTH_MISMATCH); duplicate positions are kept in order because
the session sums wire-deltas per occurrence; empty lists are valid no-ops.
Chosen by the PM (items 23, 33) and the messages author (D5).

Triage: needs-owner — rejects the singular op:gc-answer that CapTP still mentions and adds an equal-length rule for peer messages.

## Alternatives

- **Accept the singular label**: MSG-REC-1 and MSG-DEC-1 gain a row. Not
  chosen: a broken anchor in the draft, not a message.
- **Reject duplicates or empty lists**: MSG-DEC-3 changes. Not chosen:
  per-occurrence counting needs duplicates.
