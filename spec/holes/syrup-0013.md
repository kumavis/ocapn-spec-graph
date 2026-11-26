---
id: syrup-0013
kind: hole
about: [SYRUP-STREAM-6]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/SYRUP-STREAM-6.memory-follows-pending.test.ts, spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# Checks never measure a stream decoder's memory

No check measures memory, so a decoder that never shrinks its buffer passes.
These mutants survive the generation-2 suite:
- S042 (`decode.ts:78`, the stream never shrinks its buffer);
- m0434 (`decode.ts:116`, the shrink condition replaced by `true`);
- m0440 (`decode.ts:118`, replaced by `false`).

The killing test builds 12 decoders. It pushes each one a single chunk:
`8388608:` + 8 MiB of payload + `t[`. Each push returns 2 values and leaves
`pending` 1. After GC, `ArrayBuffer` memory must have grown by less than
96 MiB in total, whereas an unreleased work buffer would hold at least 8 MiB
per decoder.

## Resolution

Add the test to `gen/syrup/check/` under the name
`SYRUP-STREAM-6: buffered memory is O(pending)…`, using the shared memory
measurement of shared-0005. It kills S042, m0434 and m0440.

Resolved (2026-11-26, syrup node revision 3): Vector R1 (12 decoders, one 8 MiB value then `t[`, `pending` 1, < 96 MiB), measured as the Resources prose says; SYRUP-STREAM-6.
