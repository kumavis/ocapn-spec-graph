---
id: runtime-argument-checks
kind: decision
status: convention
affects: [SYRUP-OPT-3, SYRUP-STREAM-3, CRYPTO-KEY-2, CRYPTO-KEY-5, CRYPTO-SIGN-2, CRYPTO-VER-3, CRYPTO-VER-4, CRYPTO-ID-2, CRYPTO-SID-3, CRYPTO-CMP-1, CRYPTO-RAND-2, CRYPTO-PRIV-1, MSG-BYTES-2, MSG-FRAME-5]
sources: [crypto#D11, syrup#D17, syrup#D19]
---
# Functions facing decoded data check runtime argument kinds and throw TypeError

## Decision

The syrup decoders and `encode`, every crypto function, `decodeOp` and the
frame decoder validate the runtime kind of their arguments (`instanceof
Uint8Array`, genuine `PrivateKey`, function-or-undefined `RandomSource`) and
throw `TypeError`, because they receive fields of decoded messages. Chosen by
the syrup (D17) and crypto (D11) authors. Locators and the messages typed
functions chose the other alternative: ill-typed arguments are outside their
contracts.

Triage: convention — local argument validation style; no wire effect.

## Alternatives

- **Ill-typed arguments outside the contract (as locators does)**: the
  TypeError clauses of every listed requirement disappear. Not chosen here: a
  missed check upstream would surface as a platform exception or a wrong hash.
