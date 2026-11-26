---
id: unknown-label-codes
kind: decision
status: convention
affects: [MSG-DEC-1, MSG-DEC-2, MSG-ENC-1]
sources: [messages#D10, divergences#30, divergences#60]
---
# Unknown labels have their own codes; a descriptor is never a message

## Decision

An unknown operation or descriptor label is UNKNOWN_OP / UNKNOWN_DESC, distinct
from shape errors, so a session can tell another dialect from corruption;
descriptor labels are unknown at top level and the removed pipelining ops
(`op:get`, `op:index`, `op:untag`, `op:pick`) are unknown. Chosen by the
messages author (D10) following the PM (items 30, 60).

Triage: convention — most consequential part is distinct error codes; the labels it rejects are ones the drafts do not define.

## Alternatives

- **One generic malformed-message code**: MSG-DEC-1/2 and MSG-ENC-1 step 1
  change. Not chosen.
