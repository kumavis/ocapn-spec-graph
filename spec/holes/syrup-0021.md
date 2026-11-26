---
id: syrup-0021
kind: hole
about: [SYRUP-ERR-1]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/SYRUP-ERR-1.message.test.ts, spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# The SyrupError message check uses only a one-character message

Mutant S191 (`types.ts:64`, which truncates `message`) survives, because the
only check constructs `SyrupError` with a one-character message.

The killing test uses the messages `''`, `'m'`, `'input ends inside a value'`
and `'x'.repeat(1000)`, with code `TRUNCATED` and offset 3. It asserts that
`e.message === m`, `e.code === 'TRUNCATED'` and `e.offset === 3`.

## Resolution

Add the test to `gen/syrup/check/`. It kills S191.

Resolved (2026-11-26, syrup node revision 3): Vector H15 (messages `''`, `'m'`, a sentence, 1000 characters); SYRUP-ERR-1.
