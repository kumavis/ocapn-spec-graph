---
id: syrup-duck-typed-values
kind: decision
status: convention
affects: [SYRUP-ENC-13, SYRUP-HELP-5, CRYPTO-PRIV-5]
sources: []
---
# encode and the is- helpers recognise a struct or record by its kind property, not by how it was built

## Decision

`encode` identifies each value by its runtime type, in this order: `typeof`
`boolean`, `bigint`, `number`, `string` or `symbol`; `instanceof Uint8Array`;
`Array.isArray` (a list); an object whose `kind` is `'struct'` or `'record'`.
Anything else is `INVALID_VALUE` (SYRUP-ENC-13). An object literal such as
`{ kind: 'struct', entries: [["a", 1n]] }` is encoded like the value
`struct` returns, and a literal with the wrong shape is `INVALID_VALUE`
(E16, E18, E26). `isStruct` and `isRecord` apply the same test: an object
that is not an array or a `Uint8Array`, whose `kind` is `'struct'` or
`'record'` (SYRUP-HELP-5). `{ kind: 'symbol', name }` is not recognised
(E42). A crypto `PrivateKey` has no `kind` and is none of the other types,
so `encode` throws `INVALID_VALUE` for it (CRYPTO-PRIV-5; crypto vector K5).

Reason: callers and checks can build values as object literals as well as
with the helpers, and a value is valid by its shape alone, so there is no
brand to forge or to check. Because recognition is by shape, any object
without a recognised `kind` can never be encoded, which is what keeps a
private key from being sent as data by accident. The choice is local to the
JS API and changes no byte on the wire.

## Alternatives

- **Recognise only values built by `struct` and `record` (a brand check)**:
  SYRUP-ENC-13 and SYRUP-HELP-5 change, and a well-formed literal struct or
  record throws `INVALID_VALUE`. Every unit and check building a Syrup
  value would have to go through the helpers. CRYPTO-PRIV-5 keeps its
  outcome, since a `PrivateKey` would carry no brand either.
