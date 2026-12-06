---
id: syrup-0031
kind: hole
about: [SYRUP-STREAM-6, NQ-1]
found-by: adversary-checks
class: check-gap
status: open
blocks: false
evidence: [spec/holes/evidence/syrup/mutation-2026-12-06/kill-SYRUP-STREAM-6.test.ts]
---
# No check times pushes while complete values stay undelivered because onValue throws

Mutant `cmp-704e2d8d` (`stream.ts:99`, `dead >= live` → `dead <= live`)
survives the full mutation run of 2026-12-06. With it, when many complete
values are left pending by an `onValue` that throws, every one-byte `push`
moves the whole pending buffer, so n pushes cost time quadratic in n. No
check measures `push` in that state.

The killing test gives the decoder n values `t` in one chunk with an
`onValue` that always throws, then times n one-byte pushes of `t`, for
n = 2^15 and for 8n, as the node's Resources section says timing is measured
(a warm-up, the minimum of 5 runs per size, up to 3 attempts). It asserts
that the ratio of the two times is under 24. Measured by the adversary: 52.1
on the mutant, 8.1 on the locked unit.

## Resolution

Port the killing test into `gen/syrup/check/` as an `adv-` check, and promote
it into the node as a vector or a stated property at the node's next
revision.
