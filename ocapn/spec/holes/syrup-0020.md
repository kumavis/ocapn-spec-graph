---
id: syrup-0020
kind: hole
about: [SYRUP-OPT-1, SYRUP-OPT-2]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/SYRUP-OPT-2.decodePrefix-inherited.test.ts, spec/holes/evidence/syrup/SYRUP-OPT-1.array-options-defaults.test.ts, spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# Option checks cover inheritance for decode only, and array options only for `t`

These mutants survive:
- S067 (`decode.ts:36`): `decodePrefix` ignores inherited option properties;
- S173 (`options.ts:48`): an array options object gets a different default
  depth.

The checks test inherited options for `decode` only, and test an array
options object only with the input `t`.

There are two killing tests:
- `decodePrefix` of the bytes `[]` with `Object.create({ maxDepth: 0 })` throws
  `LIMIT_DEPTH` @0. An inherited `maxDepth: -1`, or an inherited
  `maxValueBytes: 0`, throws `RangeError`.
- With options `[]`, `new Number(5)`, `new String('x')` and `{}`:
  - 128 nested lists decode;
  - 129 nested lists throw `LIMIT_DEPTH` @128;
  - a 1024-digit integer decodes.

## Resolution

Add both tests to `gen/syrup/check/`. Extend the inherited-options case to
`createStreamDecoder` and `encode` as well. They kill S067 and S173.

Resolved (2026-11-26, syrup node revision 3): Resolved as outside the contract (decision `closed-world-contracts`; node D17): inherited option properties and array or boxed-primitive options objects are no longer promised; SYRUP-OPT-2 was simplified, and vectors O13, O15–O17 were retired.
