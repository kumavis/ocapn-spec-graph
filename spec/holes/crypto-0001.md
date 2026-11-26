---
id: crypto-0001
kind: hole
about: [CRYPTO-PRIV-2]
found-by: implementer
class: clarification
status: resolved
blocks: false
evidence: []
---
# PrivateKey's reflective shape is only partly pinned

CRYPTO-PRIV-2 pins the own keys of a key, of `PrivateKey.prototype` and of
`PrivateKey`. It leaves three things open, and each can be told apart by one
expression:
- whether `Symbol.toStringTag` is a getter or a data property:
  `'get' in Object.getOwnPropertyDescriptor(PrivateKey.prototype, Symbol.toStringTag)`;
- whether `PrivateKey` and its prototype are frozen:
  `Object.isFrozen(PrivateKey.prototype)` and `Object.isFrozen(PrivateKey)`;
- the constructor's `length`: `PrivateKey.length` (0 or 1).

The requirement already pins reflective detail, so the intent is to pin these
too. Attributed to the implementer (the source does not say).

## Resolution

Extend CRYPTO-PRIV-2:
- `Symbol.toStringTag` is a non-writable, non-enumerable, configurable data
  property with the value `'PrivateKey'`, as on built-ins;
- `PrivateKey` and `PrivateKey.prototype` are frozen, which also makes the
  "code that modifies `PrivateKey.prototype`" exclusion moot for this unit;
- `PrivateKey.length` is 0.

Add a K vector asserting the three descriptors. The alternative is to declare
all three outside the contract, which shared-0009 would do by default.

Resolved (2026-11-26) by decision `closed-world-contracts`: reflective shape of `PrivateKey` beyond what CRYPTO-PRIV-* state is outside the contract. Nothing is pinned; checks must not assert it. No vector is added, since there is no reading to tell apart.
