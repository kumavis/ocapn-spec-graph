---
id: gift-id-length-range
kind: decision
status: decided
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

## Endo

On receive, a gift-id is any `'bytestring'`, with no lower or upper bound
(`packages/ocapn/src/codecs/descriptors.js:91`). On send, Endo generates **16** random
bytes, not CapTP's 32: `return bytesToImmutable(randomBytes(16));`
(`packages/ocapn/src/cryptography.js:315`). So the 32-byte alternative would reject
every Endo handoff, while our 0..1024 range accepts them. The only difference is
that Endo has no 1024-byte cap.

Endo-verdict: differs-small
Endo-change: to match exactly, drop the upper bound in MSG-REC-1 (`giftId`
bytes(0..1024) becomes any length) and MSG-CONST-1 (`MAX_GIFT_ID_LENGTH`).
Keeping the cap loses no Endo interop. CRYPTO-GIFT-1's 32 bytes differs from
Endo's 16, which interop doesn't care about.

Ruling (2026-11-26, owner): keep 0 to 1024 bytes accepted, 32 generated.
