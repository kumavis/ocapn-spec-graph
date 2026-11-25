---
id: crypto-0004
kind: hole
about: [CRYPTO-RAND-1]
found-by: implementer
class: clarification
status: open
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

Add `Infinity`, `-Infinity`, `undefined` (including a call with no argument),
`null`, `Symbol()` and `{}` to the list. Add T vectors:
- `systemRandom(Infinity)` → `RangeError`;
- `systemRandom()` → `RangeError`;
- `systemRandom(Symbol())` → `RangeError` (not `TypeError`).
