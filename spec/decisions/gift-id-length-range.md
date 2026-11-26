---
id: gift-id-length-range
kind: decision
status: needs-owner
affects: [MSG-REC-1, MSG-CONST-1]
sources: [upstream:captp-desc-handoff-give, upstream:captp-depositing-the-gift, messages#D8, crypto#D12, divergences#26, divergences#53]
---
# A received gift-id may be any length up to 1024 bytes

## Decision

CapTP asks for 32 random bytes and the test suite sends 7; the codec accepts
0..1024 bytes (`MAX_GIFT_ID_LENGTH`, matching locators' `maxSwissBytes` and
bounding the gift table key). Generating 32 bytes is crypto's job
(CRYPTO-GIFT-1). Proposed by the PM (items 26, 53: "accept any") and adopted by
the messages author (D8, quoting "owner" wording that no owner record
supports).

Triage: needs-owner — departs from CapTP's 32 bytes and sets a 1024-byte cap a peer can hit.

## Alternatives

- **Exactly 32 bytes**: MSG-REC-1 (bytes(32)) and MSG-CONST-1 change;
  test-suite handoffs fail. Not chosen.
- **No upper bound**: MSG-REC-1 and MSG-CONST-1 change; the gift table key is
  unbounded. Not chosen.
