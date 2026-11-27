---
id: syrup-0006
kind: hole
about: [SYRUP-ENC-15, SYRUP-HELP-3]
found-by: checker
class: clarification
status: resolved
blocks: false
evidence: []
---
# Vector E18 calls the `struct` helper outside its contract

The input of vector E18 is `struct([["a", undefined], ["a", 1n]])`, and its
expected result is `INVALID_VALUE`, not `DUPLICATE_KEY` (SYRUP-ENC-15).
`undefined` is not a `SyrupValue`, so this call violates the `struct` helper's
TypeScript parameter type. The contract prose puts such calls outside the
contract ("checks must not exercise it"). SYRUP-HELP-3 says that `struct`
does not validate, so the result is in fact determined. But a checker that
obeys the contract prose cannot use this row as written. The intent is clear:
it is `encode` being tested, not the helper. Found by the generation-2 checker.

## Resolution

Rewrite the E18 input as an object literal passed to `encode` through
`unknown`: `{ kind: 'struct', entries: [['a', undefined], ['a', 1n]] }`. The
expected result is unchanged. Then check every vector table for helper calls
with ill-typed arguments and rewrite them the same way.

Resolved (2026-11-26, syrup node revision 3): E18 is now the object literal `{ kind: 'struct', entries: [['a', undefined], ['a', 1n]] }` passed through `unknown`; no remaining vector calls a helper with an ill-typed argument.
