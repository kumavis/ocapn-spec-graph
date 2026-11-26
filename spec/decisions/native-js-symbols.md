---
id: native-js-symbols
kind: decision
status: decided
affects: [SYRUP-TYPE-1, SYRUP-TYPE-2, SYRUP-TYPE-3, SYRUP-ENC-6, SYRUP-ENC-7, SYRUP-ENC-13, SYRUP-DEC-7, SYRUP-HELP-2, SYRUP-HELP-5]
sources: [upstream:model-symbol, syrup#D1]
---
# A Syrup symbol is a native JS registered symbol, as in Endo

## Decision

Decided by the owner: match Endo. A Syrup symbol with name `n` is the JS value
`Symbol.for(n)`, not a `{ kind: 'symbol', name }` object. This is what
`@endo/ocapn` does on `endojs/endo` master (04974c8) and on
`endojs/endo-but-for-bots` branch `llm` (0368767): `makeSelector(name)` returns
`passableSymbolForName(name)`, which is `Symbol.for(name)` with no prefix. It
reverses the syrup author's choice (D1), which avoided `Symbol.for` because
registered symbols are never garbage-collected.

The syrup node does NOT yet reflect this decision: the `SyrupSymbol` interface,
the `symbol` and `isSymbol` helpers and the listed requirements still describe
the object form. See hole syrup-0025. Locators and messages build and match
record labels through those helpers, so they are re-checked when syrup's
contract changes.

Not yet settled by the owner:
- Names starting with `@@`. Endo's `makeSelector` refuses them, because
  pass-style maps `@@x` to well-known symbols. Whether syrup rejects such names
  on decode and encode, and with which error code.
- JS symbols that are not registered (`Symbol('x')`, `Symbol.iterator`): Endo's
  `getSelectorName` refuses them; presumably `INVALID_VALUE` on encode.

## Alternatives

- **Keep `{ kind: 'symbol', name }` at the wire layer and convert at the
  passable layer**: no change to the current nodes; one conversion per symbol
  in message arguments. Rejected by the owner.
- **Prefixed registered symbols (`Symbol.for('syrup:' + n)`)**: what Endo's
  test-and-debug Syrup mapping does; not what its OCapN path does.
- **The Model.md form** (an object with `[Symbol.for('passStyle')]: 'symbol'`
  and the name in `Symbol.toStringTag`): matches neither Endo nor the current
  node.
