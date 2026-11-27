---
id: syrup-0014
kind: hole
about: [SYRUP-STREAM-4]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/SYRUP-STREAM-4.large-first-chunk.test.ts, spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# Checks test chunk retention only for chunks under 64 bytes

Mutant S049 (`decode.ts:86`) survives: when its buffer is empty, the stream
keeps a reference to the chunk itself (zero-copy adoption). The existing
checks for SYRUP-STREAM-4 mutate only chunks under 64 bytes, which the
implementation copies into its minimum-capacity buffer anyway.

The killing test runs for n in 64, 100, 1000 and 70000:
1. push one chunk, `${n+10}:` followed by n bytes of `a`; it returns no value;
2. `fill(0x7a)` the chunk;
3. push 10 bytes of `b`; it returns one value.

That value must be n bytes of 0x61 followed by 10 bytes of 0x62.

## Resolution

Add the test to `gen/syrup/check/`. It kills S049.

Resolved (2026-11-26, syrup node revision 3): Vector S27 (n = 64, 100, 1000, 70000; first chunk mutated after `push`); SYRUP-STREAM-4.
