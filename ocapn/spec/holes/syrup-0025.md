---
id: syrup-0025
kind: hole
about: [SYRUP-TYPE-1, SYRUP-TYPE-2, SYRUP-TYPE-3, SYRUP-ENC-6, SYRUP-ENC-7, SYRUP-ENC-13, SYRUP-DEC-7, SYRUP-HELP-2, SYRUP-HELP-5]
found-by: spec-author
class: decision
status: resolved
blocks: true
evidence: []
---
# The syrup node contradicts the owner's decision to use native JS symbols

The owner decided (2026-11-26) that a Syrup symbol is `Symbol.for(name)`, as in
Endo; see decision `native-js-symbols`. The node still specifies a frozen
`{ kind: 'symbol', name }` object: the `SyrupSymbol` interface in the contract,
the `symbol`/`isSymbol` helpers, type dispatch in SYRUP-ENC-13 (branch 7), the
shape and freezing rules in SYRUP-TYPE-2/3, and every vector that writes a
symbol as an object literal.

With native symbols, "is this value a symbol" is `typeof v === 'symbol'`, so the
function-with-`kind` case behind vector E30 (hole syrup-0005) disappears for
symbols; it remains for structs and records.

## Resolution

Proposed: revise the node. Contract: `SyrupSymbol` becomes `symbol`; `symbol(name)`
returns `Symbol.for(name)`; `isSymbol(v, name?)` is `typeof v === 'symbol'` plus
`Symbol.keyFor(v) === name`. Requirements: encode takes the name from
`Symbol.keyFor`; an unregistered or well-known symbol is `INVALID_VALUE`;
decoded symbols are `Symbol.for(name)`. Settle the `@@` prefix first (see the
decision). The contract change re-checks crypto, locators and messages; their
vectors that write symbols as object literals must be rewritten through the
`symbol` helper.

Resolved (2026-11-26, syrup node revision 3): Applied decision `native-js-symbols`: `SyrupSymbol` removed, `SyrupValue` includes `symbol`, `symbol(name)` is `Symbol.for(name)`, `isSymbol` tests `typeof`/`Symbol.keyFor`. SYRUP-TYPE-1/2/3, SYRUP-ENC-6/13, SYRUP-DEC-7, SYRUP-HELP-2/5 rewritten; unregistered and well-known symbols are `INVALID_VALUE`; `@@` names are ordinary at this layer (D20). Vectors V54–V57, E40, E42–E44, E76, H1, H10, H13, H14.
