---
id: syrup-0015
kind: hole
about: [SYRUP-STREAM-1, SYRUP-STREAM-5]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/SYRUP-STREAM-1.SYRUP-STREAM-5.large-value-then-long-partial.test.ts, spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# Checks have no case with a long partial value after a large completed one

Mutant m0436 (`decode.ts:119`, `newCap < MIN_CAPACITY` replaced by `true`)
survives. When a chunk completes a long value and leaves more than 64 bytes
pending, the mutant's `push` throws a `RangeError`. That violates SYRUP-STREAM-1
and also the contract's Throws rule. No check has pending > 64 after a large
completed value.

The killing test uses (big, partial) = (1000, 100), (5000, 300), (70, 65) and
(20000, 2000). Each chunk is `${big}:` + big × `a`, then
`${partial+10}"` + partial × `b`. Pushing it returns 1 value, and `pending`
equals the length of the second part. A second push of 10 × `c` then `t`
returns `['b'.repeat(partial) + 'c'.repeat(10), true]` and leaves `pending` 0.

## Resolution

Add the test to `gen/syrup/check/`. It kills m0436.

Resolved (2026-11-26, syrup node revision 3): Vector S28 (the four (big, partial) pairs); SYRUP-STREAM-1, SYRUP-STREAM-5.
