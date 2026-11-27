---
id: abort-reason-string
kind: decision
status: convention
affects: [MSG-REC-1]
sources: [upstream:captp-op-abort, messages#D13, divergences#22]
---
# The op:abort reason must be a String

## Decision

A non-String reason is BAD_FIELD_TYPE, following CapTP:682 strictly. Chosen by
the messages author (D13) against the PM's suggestion (item 22) to accept any
value; the session aborts either way.

Triage: convention — follows CapTP:682 literally and the session aborts either way, so no peer observes a difference.

## Alternatives

- **Accept any value as the reason (item 22)**: MSG-REC-1 (reason kind)
  changes. Not chosen.
