---
id: crypto-0004
kind: hole
about: [CRYPTO-RAND-1]
found-by: implementer
class: clarification
status: resolved
blocks: false
evidence: []
---
# systemRandom: Infinity, undefined and symbols are not listed

CRYPTO-RAND-1 says that "any other argument, including a `bigint`, a numeric
string, `NaN`, `1.5`, `-1` and `65537`" throws `RangeError`. "Any other"
already covers `Infinity`, `undefined` and symbols, but they are the likeliest
to leak another error. For example, an implementation that coerces with
`Number(n)` throws `TypeError` for a `Symbol`. The intent is clear. The
example list is incomplete.

## Resolution

Applied: CRYPTO-RAND-1 lists `Infinity` and `-Infinity` with the other rejected numbers (vector G13). Non-`number` arguments (`undefined`, `null`, symbols, `bigint`, strings, objects) are outside the contract under decision `closed-world-contracts` (the parameter is typed `number`), so their former examples and vectors were removed.
