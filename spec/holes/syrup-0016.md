---
id: syrup-0016
kind: hole
about: [SYRUP-LIM-3]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/SYRUP-LIM-3.default-limit-no-preallocation.test.ts, spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# Checks test preallocation only with a 128 MiB declared length

Mutant S145 (`parser.ts:256`) survives. It preallocates the payload buffer
from the declared length whenever that length is ≤ 16 MiB. The only check for
SYRUP-LIM-3 declares 128 MiB, which is above the default `maxValueBytes`, so
`LIMIT_SIZE` fires first.

The killing test makes 72 default decoders, 24 for each of `:`, `"` and `'`.
It pushes each one `16777000` followed by its type byte. `pending` must be 9.
After GC, `ArrayBuffer` growth must be under 128 MiB. Preallocating the
declared payloads would take about 1.1 GiB.

## Resolution

Add the test to `gen/syrup/check/`, using the shared memory measurement of
shared-0005. It kills S145.

Resolved (2026-11-26, syrup node revision 3): Vector R2 (12 default decoders, `268435000` + each type byte, `pending` 10, < 128 MiB), adapted to the 256 MiB default; SYRUP-LIM-3.
