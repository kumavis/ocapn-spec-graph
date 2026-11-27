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

## Endo

**`@@` names.** Endo's Syrup reader and writer accept them. `readSelectorAsString` and
`writeSelectorFromString` (`packages/ocapn/src/syrup/encode.js:80-83`) do not check names, so record
labels and tag names (`packages/ocapn/src/codecs/passable.js:107`) can be `@@…`. The rejection is in
the passable layer. On decode, a symbol in a value position goes through `makeSelector`
(`passable.js:54-57`, `passable.js:164-165`), which throws a plain `Error` (no code) wrapped in codec
`cause`s: `packages/ocapn/src/selector.js:10-12` `if (name.startsWith('@@')) {` … `Selector name must not
start with "@@" (reserved for well-known symbols), got: ${name}`. On encode, `getSelectorName`
throws the same message (`selector.js:35-38`). This covers `Symbol.for('@@x')`, whose pass-style name
is `@@@@x` (`packages/pass-style/src/symbol.js:70-71`), and well-known symbols.

**Unregistered and well-known symbols.** `Symbol('x')` fails in `passStyleOf`
(`pass-style/src/symbol.js:39-41` "Only registered symbols or well-known symbols are passable").
`ocapnPassStyleOf` then builds a message with `${value}` (`packages/ocapn/src/codecs/ocapn-pass-style.js:41-43`),
which itself throws `TypeError: Cannot convert a Symbol value to a string`, so the caller sees
`OcapnPassable: write failed` with a TypeError `cause`. Called directly, `getSelectorName` throws
"is not a passable symbol" (`selector.js:30-33`). `Symbol.iterator` is passable, but its name
`@@iterator` hits the `@@` error above.

Endo-verdict: differs-big
Endo-change: encode: a symbol that is unregistered, well-known or registered under an `@@…` key throws INVALID_VALUE (SYRUP-ENC-6/13). Decode: a symbol name starting with `@@` must throw a code SyrupErrorCode lacks (a contract change; owner to choose), at least outside label positions (SYRUP-DEC-7).

Ruling (2026-11-26, owner): as proposed: the Syrup layer accepts any symbol name, including names starting with `@@`; rejecting `@@` belongs to the passable layer, as in Endo. On encode, a JS symbol that is not registered (`Symbol.keyFor` is undefined) is `INVALID_VALUE`.
