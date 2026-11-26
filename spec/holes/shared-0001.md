---
id: shared-0001
kind: hole
about: [SYRUP-ERR-1, LOC-ERR-1, LOC-ERR-2, CRYPTO-ERR-1, MSG-ERR-1, SYRUP-STREAM-5, MSG-FRAME-6]
found-by: implementer
class: clarification
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# Whether an error's name and code are own enumerable properties

All four nodes pin the *values* of `name` and `code` on their error class, but
not where those values live. Syrup also leaves `offset` open, and leaves open
whether a stream decoder's `pending` is an own data property or a prototype
getter. The frame decoder in messages has the same open question for its
`pending`.

The distinguishing input is
`Object.keys(new SyrupError('TRUNCATED', 'm', 0))`, or `JSON.stringify(e)`.
It gives `['name', 'code', 'offset']` when the class uses fields, and `[]`
when `name` is on the prototype and `code` is a getter.

Mutant S190 (`types.ts:60`, the name is not set on the instance) survives,
and the check reviewer classed it as this gap. Each node's
pending-corrections list says "settle once for all nodes". Found by the
generation-1 implementers. For syrup, the pending list says generation 2.

## Resolution

Lift this into a shared convention, a new constraint (for example
`errors.md`, scope `all`):
- `name` is a non-enumerable data property of the class prototype;
- `message` is an own non-enumerable property, as `Error` sets it;
- `code`, `offset` and `cause` are own, enumerable, read-only data
  properties;
- `pending` is a prototype getter.

The check: `Object.getOwnPropertyDescriptor` assertions for each error class,
and `Object.keys(e)` deep-equal to `['code']` (`['code', 'offset']` for
syrup). This also kills S190.

Resolved (2026-11-26) by decision `closed-world-contracts`: where an error's `name`/`code`/`offset` and a decoder's `pending` live is outside the contract. Nothing is pinned; checks must not assert it. No vector is added, since there is no reading to tell apart.
