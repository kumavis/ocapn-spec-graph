---
id: syrup-0005
kind: hole
about: [SYRUP-ENC-13]
found-by: checker
class: contradiction
status: resolved
blocks: true
evidence: []
---
# Vector E30 cannot be constructed: a function's `name` is read-only

The input of vector E30 is `Object.assign(() => 1, { kind: 'symbol', name: 'a' })`
(through `unknown`). It throws a `TypeError` ("Cannot assign to read only
property 'name' of function") before `encode` is ever called, because an
arrow function's own `name` is a non-writable data property. So the expected
result, `INVALID_VALUE`, cannot be observed: a function never reaches
branches 7–9 of SYRUP-ENC-13. A checker cannot follow the vector as written.
This was found by the generation-2 checker.

## Resolution

Replace E30's input with
`Object.defineProperty(Object.assign(() => 1, { kind: 'symbol' }), 'name', { value: 'a' })`.
`name` is configurable, so this works. Also add a row
`Object.assign(() => 1, { kind: 'struct', entries: [] })` → `INVALID_VALUE`.
Both rows tell "a function is never an object here" apart from a reading that
treats `typeof v === 'function'` like an object.

Resolved (2026-11-26, syrup node revision 3): E30 rewritten with a function carrying `{ kind: 'struct', entries: [] }`, then retired with the other imitation-object rows: under decision `closed-world-contracts` how `encode` treats a function, `Map` or boxed primitive carrying a `kind` is outside the contract (node D17). With native symbols no symbol case remains.
