---
id: session-id-construction
kind: decision
status: needs-owner
affects: [CRYPTO-SID-1, CRYPTO-SID-2]
sources: [upstream:captp-session-id, crypto#D5, divergences#40]
---
# Session ID: raw ASCII "prot0", ascending bytewise order, equal IDs allowed

## Decision

Session ID = SHA-256(SHA-256("prot0" ‖ lower ‖ higher)) with "prot0" as 5 raw
bytes and the order unsigned bytewise ascending; equal IDs are computed, not
rejected. Chosen by the PM (item 40, matching the test suite) and the crypto
author (D5, mislabelled "owner").

Triage: needs-owner — fills a hash-preimage and ordering gap in CapTP's Session ID.

## Alternatives

- **Syrup string `5"prot0` prefix, or descending order**: CRYPTO-SID-1 and
  table D change. Not chosen: the test suite agrees with the raw reading.
- **Reject equal IDs**: CRYPTO-SID-2 changes; deferred to the session node.
