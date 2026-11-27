---
id: messages-0002
kind: hole
about: [MSG-REC-2, MSG-TYPE-2, MSG-ENC-1]
found-by: implementer
class: outside-contract
status: resolved
blocks: false
evidence: []
---
# Wrong JS kinds in typed fields are neither checked nor clearly excluded

MSG-REC-2's "typed" column, and MSG-TYPE-2, say what happens to a typed value
of the right JS kind. They leave open what happens to a typed value of the
wrong kind: a non-`string` `reason` (for example `opToSyrup({ type:
'op:abort', reason: 5 })`), or a non-`number` position (for example
`position: 1n`). The contract's out-of-contract list names "a `string`
position" as an example but does not cover all such cases. Possible readings
for these inputs include throwing `BAD_FIELD_TYPE`, emitting the value as
given, and throwing a `TypeError`.

## Resolution

Declare them outside the contract. Extend the list: "a typed property whose
JS kind is not the one its TS type names, other than the widenings listed".
This is an instance of the closed-world rule (shared-0009). Under the
declaration, no vector distinguishes the readings. Instead, add a check-side
rule: checks must not pass such values, and the trace tool may flag a vector
that does.

Resolved (2026-11-26) by decision `closed-world-contracts`: typed values of the wrong JS kind is outside the contract. Nothing is pinned; checks must not assert it. No vector is added, since there is no reading to tell apart.
