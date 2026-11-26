---
id: frozen-returned-values
kind: decision
status: decided
affects: [SYRUP-TYPE-3, SYRUP-PREFIX-1, SYRUP-STREAM-2, LOC-TYPE-1, LOC-TYPE-2, LOC-TYPE-3, MSG-TYPE-1, MSG-WALK-4, MSG-WALK-5, MSG-FRAME-5, CRYPTO-KEY-3]
sources: [syrup#D1]
---
# Returned values are new, frozen plain objects

## Decision

Every container, record and result object a unit returns is new and frozen,
with prototype `Object.prototype` / `Array.prototype` and a fixed key order
(byte arrays excepted: they cannot be frozen). Stated as a choice only in syrup
D1 ("so that later nodes can share them safely"); locators, messages and crypto
adopt it in their contracts without a D-item.

## Alternatives

- **Mutable results, or class instances**: all listed requirements change;
  later nodes would have to copy defensively. Not chosen.
