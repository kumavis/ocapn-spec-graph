---
id: syrup-0030
kind: hole
about: [SYRUP-STREAM-1, SYRUP-STREAM-9]
found-by: adversary-checks
class: check-gap
status: open
blocks: false
evidence: [spec/holes/evidence/syrup/mutation-2026-12-06/kill-SYRUP-STREAM-1.test.ts]
---
# No check leaves exactly one undelivered byte when the stream decoder shrinks its buffer

Mutant `num-f43a15b9` (`stream.ts:119`, `if (live > 0)` → `if (live > 1)`)
survives the full mutation run of 2026-12-06. With it, when the decoder
shrinks its buffer while exactly one byte is pending, that byte is not copied
and is lost. No check ends a large chunk with a single byte of an incomplete
value.

The killing test pushes one chunk of 99 bytes `t` followed by the byte `1`,
asserts 99 delivered values and `pending` 1, then pushes `+` and asserts that
the hundredth value is `1n` and `pending` is 0. On the mutant the second push
throws `UNEXPECTED_BYTE` at offset 99; on the locked unit the test passes.

## Resolution

Port the killing test into `gen/syrup/check/` as an `adv-` check, and promote
it into the node as a vector or a stated property at the node's next
revision.
