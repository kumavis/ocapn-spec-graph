---
id: syrup-0007
kind: hole
about: [SYRUP-STREAM-2]
found-by: implementer
class: clarification
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# Whether an empty push result is a new array on every call

SYRUP-STREAM-2 says each `push` returns its values "as a new frozen array" and
"an empty (frozen) array if there are none". It does not say whether the empty
array must also be new on every call.

- Reading A: it must be new, so
  `d.push(new Uint8Array(0)) !== d.push(new Uint8Array(0))`.
- Reading B: one shared frozen empty array may be returned every time.

Mutant S048 (`decode.ts:79`, "empty push result is one shared frozen array")
survives the checks. The check reviewer classed it as this known gap. The
messages node pins reading A for its frame decoder (MSG-FRAME-5: "new on every
call, including when it is empty"). The pending-corrections list says only
"found by generation 2", so the attribution to the implementer is a guess.

## Resolution

Restate SYRUP-STREAM-2 as "a new frozen array on every call, including when it
is empty", which matches MSG-FRAME-5. Add an S vector: two pushes of empty
chunks return arrays that are not `===`. That vector kills S048.

Resolved (2026-11-26) by decision `closed-world-contracts`: identity of an empty result array is outside the contract. Nothing is pinned; checks must not assert it. No vector is added, since there is no reading to tell apart.
