---
id: syrup-0032
kind: hole
about: [SYRUP-HELP-5]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/mutation-2026-12-06/kill-SYRUP-HELP-5.test.ts]
---
# No check gives a list or a Uint8Array an own `kind` property and asks isStruct or isRecord

Mutants `cond-178af223` and `guard-79832366` (`helpers.ts:56`, `isStruct`)
and `cond-a6398f4e` and `guard-697ca548` (`helpers.ts:62`, `isRecord`) survive
the full mutation run of 2026-12-06. Each removes the test that the value is
not an array and not a `Uint8Array`, so an array or a `Uint8Array` with an own
property `kind` equal to `'struct'` or `'record'` is reported as a struct or
a record. SYRUP-HELP-5 says a struct or record is an object that is not an
array or a `Uint8Array`. No check calls `isStruct` or `isRecord` on such a
value.

The killing test builds `Object.assign([1n], { kind: 'struct' })`, the same
with `'record'`, and a one-byte `Uint8Array` with each `kind`. It asserts that
`isList` of the first is `true` and its encoding is `5b 31 2b 5d`, and that
`isStruct` and `isRecord` are `false` for all four. It fails on each of the
four mutants and passes on the locked unit.

The adversary judged an array carrying an own `kind` property to be inside
the contract: the node's list of imitation objects that are outside it does
not name this case.

## Resolution

Resolved (2026-12-06): the killing test is ported without a change to its
assertions as `gen/syrup/check/adv-SYRUP-HELP-5.list-or-bytes-with-kind.test.ts`,
test "SYRUP-HELP-5, SYRUP-ENC-13: isStruct and isRecord are false for a list or a Uint8Array, whatever its own properties", and locked with the unit (573 tests pass). It is an `adv-` check,
written by an agent that saw the code: it is to be promoted into the node as
a vector or a stated property at the node's next revision.
