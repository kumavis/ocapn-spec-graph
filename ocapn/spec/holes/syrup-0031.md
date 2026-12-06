---
id: syrup-0031
kind: hole
about: [SYRUP-STREAM-6, NQ-1]
found-by: adversary-checks
class: check-gap
status: resolved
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

Resolved (2026-12-06): the killing test is ported without a change to its
assertions as `gen/syrup/check/adv-SYRUP-STREAM-6.pushes-after-throwing-onvalue.test.ts`,
test "SYRUP-STREAM-6, NQ-1: one-byte pushes after a throwing onValue left n values pending cost O(|S| + calls)", and locked with the unit (573 tests pass). It is an `adv-` check,
written by an agent that saw the code: it is to be promoted into the node as
a vector or a stated property at the node's next revision. The port measures CPU time with the suite's `assertScaling` helper in place of the adversary's wall-clock loop: the same workload, sizes (2^15 against 8 × 2^15) and limit (24); the timed region also includes creating the decoder and the first chunk, which are linear.
