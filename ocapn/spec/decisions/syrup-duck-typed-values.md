---
id: syrup-duck-typed-values
kind: decision
status: convention
affects: [SYRUP-ENC-13, SYRUP-HELP-5, CRYPTO-PRIV-5]
sources: [syrup#D16, crypto#D8]
---
# encode recognises symbol, struct and record by their kind property

## Decision

`encode` dispatches on `typeof`, `instanceof Uint8Array`, `Array.isArray`, then
a `kind` property read by ordinary access (inherited counts), so later nodes
can build values as literals; functions never match. Chosen by the syrup author
(D16). crypto relies on it: a `PrivateKey` has no `kind`, so it can never be
encoded.

Triage: convention — how encode recognises TS values; no wire effect.

## Alternatives

- **Brand check (only helper-built values)**: SYRUP-ENC-13 and SYRUP-HELP-5
  change, and CRYPTO-PRIV-5 needs another mechanism. Not chosen.
