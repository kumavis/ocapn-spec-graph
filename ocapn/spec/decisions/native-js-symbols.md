---
id: native-js-symbols
kind: decision
status: decided
affects: [SYRUP-TYPE-1, SYRUP-TYPE-2, SYRUP-TYPE-3, SYRUP-ENC-6, SYRUP-ENC-7, SYRUP-ENC-13, SYRUP-DEC-7, SYRUP-HELP-2, SYRUP-HELP-5]
sources: [upstream:model-symbol]
---
# A Syrup symbol is the registered JS symbol Symbol.for(name); names starting with @@ are ordinary, and a symbol with no registered name is INVALID_VALUE

## Decision

- **Decoding.** A Syrup symbol with decoded name `n` becomes `Symbol.for(n)`,
  for every well-formed name, the empty name and names starting with `@@`
  included (SYRUP-DEC-7, SYRUP-TYPE-1; vectors V27 to V29, V54, V57). So
  `10'@@iterator` decodes to `Symbol.for('@@iterator')`, not the well-known
  `Symbol.iterator` (V55): no input decodes to a well-known symbol.
- **Encoding.** A symbol for which `Symbol.keyFor` returns a string, its
  name, encodes as that name with `'` (SYRUP-ENC-6; E76), and a name that is
  not well-formed Unicode throws `LONE_SURROGATE` (SYRUP-ENC-7; E13, E55). A
  symbol for which `Symbol.keyFor` returns `undefined`, such as `Symbol('x')`
  and the well-known symbols, throws `INVALID_VALUE`, wherever it occurs
  (SYRUP-ENC-13; E15, E40, E43, E44). An object `{ kind: 'symbol', name }` is
  not a symbol and throws `INVALID_VALUE` (E42).
- **Helpers.** `symbol(name)` returns `Symbol.for(name)` without validating
  `name` (SYRUP-HELP-2; H10, H13). `isSymbol(v)` is `typeof v === 'symbol'`,
  and `isSymbol(v, name)` also requires `Symbol.keyFor(v) === name`
  (SYRUP-HELP-5; H1, H2, H14). Structs and records are the only tagged
  objects (SYRUP-TYPE-2, SYRUP-TYPE-3).

Reason: decoded symbols are the values the passable layer works with, so
they pass to it unconverted. That layer is built on `@endo/pass-style`
(`endo-pass-style-runtime`), whose OCapN code at endojs/endo 04974c8 (read
from source) makes a selector with `Symbol.for(name)` and no prefix. Locators
and messages compare labels and transports through `isSymbol` and
`Symbol.keyFor` (LOC-SYR-4, MSG-REC-1). A name starting with `@@` is ordinary
at this layer: pass-style maps `@@x` names to well-known symbols, and Endo's
`makeSelector` and `getSelectorName` refuse such names with an error that
carries no code, in the passable layer, while its Syrup reader and writer
accept them; rejecting them is left to the passable layer here too. So a
message holding a symbol named `@@x` decodes in this unit and is refused by
Endo's passable layer. The cost is the one Model.md names (upstream
`model-symbol`): "Some implementations of JavaScript retain registered
symbols indefinitely, which exposes a registry stuffing vulnerability", and
"OCapN symbols may correspond to language symbols in languages where an
unreachable symbol is eligible for unobservable garbage collection. But not
JavaScript." A peer that sends many distinct symbol names grows the
process-wide symbol registry for the life of the process; the decode limits
bound each value, not the total over time. The choice departs from
Model.md's suggested JavaScript form, an object with
`[Symbol.for('passStyle')]: 'symbol'` and the name in `Symbol.toStringTag`.

## Alternatives

- **`{ kind: 'symbol', name }` objects in this unit, converted at the
  passable layer**: SYRUP-TYPE-1, SYRUP-TYPE-2, SYRUP-TYPE-3, SYRUP-ENC-6,
  SYRUP-ENC-13, SYRUP-DEC-7, SYRUP-HELP-2, SYRUP-HELP-5 and the `SyrupValue`
  type change, and E42 encodes. Decoded symbols could be garbage-collected,
  but every symbol in a message's arguments is converted once more on its
  way to and from the passable layer.
- **Prefixed registered symbols, `Symbol.for('syrup:' + name)`**: the same
  requirements change their symbol values. The registry still grows, and
  decoded symbols differ from pass-style's, so they are converted anyway.
- **Model.md's object form**: as for the `kind` objects, with the name in
  `Symbol.toStringTag`; decoded symbols differ from pass-style's and are
  converted at the layer boundary.
- **Reject names starting with `@@` in this unit**: SYRUP-DEC-7 and
  SYRUP-ENC-6 gain an error, which needs a code `SyrupErrorCode` lacks (a
  contract change), and V54, V55 and E76 become errors. The byte codec would
  refuse names that Model.md's Symbol, "A sequence of Unicode code points
  excluding surrogates", admits, for a reason that exists only in pass-style.
