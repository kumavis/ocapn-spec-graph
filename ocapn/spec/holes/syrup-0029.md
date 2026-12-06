---
id: syrup-0029
kind: hole
about: [SYRUP-STREAM-1, SYRUP-STREAM-2]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/mutation-2026-12-06/kill-SYRUP-STREAM-1.test.ts]
---
# No check pushes to two stream decoders in turn, so decoders that share a buffer pass

Mutant `num-7f71705a` (`stream.ts:8`, the shared empty buffer `new
Uint8Array(0)` → `new Uint8Array(1)`) survives the full mutation run of
2026-12-06. With it, every stream decoder starts on the same one-byte buffer,
and a byte pushed to one decoder overwrites a pending byte of another. No
check pushes to a second decoder while a first has a pending byte and then
pushes to the first again.

The killing test creates decoders `d1` and `d2`, pushes `1` to `d1`, `t` to
`d2`, then `+` to `d1`, and asserts that `d1` delivered exactly `1n`, that
`d2` delivered exactly `true`, and that `d1.pending` is 0; it then repeats the
interleaving with a third decoder (`2`, `f` to `d2`, `+`) and asserts `2n` and
`false`. It fails on the mutant and passes on the locked unit.

## Resolution

Resolved (2026-12-06): the killing test is ported without a change to its
assertions as `gen/syrup/check/adv-SYRUP-STREAM-1.decoders-keep-own-bytes.test.ts`,
test "SYRUP-STREAM-1, SYRUP-STREAM-2: two decoders each decode their own S (one-byte chunks)", and locked with the unit (573 tests pass). It is an `adv-` check,
written by an agent that saw the code: it is to be promoted into the node as
a vector or a stated property at the node's next revision.
