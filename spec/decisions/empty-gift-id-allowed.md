---
id: empty-gift-id-allowed
kind: decision
status: needs-owner
affects: [MSG-REC-1]
sources: [messages#D8, messages#Q4, divergences#53]
---
# A 0-byte gift-id is accepted

## Decision

The lower bound of the gift-id range is 0. Chosen by the messages author (D8)
from "any ByteArray" wording; the PM (item 53) had recommended "any non-empty
ByteArray".

Triage: needs-owner — decides whether a peer's 0-byte gift-id is accepted, against the PM's recommendation.

## Alternatives

- **Non-empty gift-ids only (item 53)**: MSG-REC-1 (bytes(1..1024)) changes;
  vector DE15 flips. Not chosen.
