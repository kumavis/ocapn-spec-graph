---
id: messages-0011
kind: hole
about: [MSG-WALK-5, MSG-RT-1, MSG-FRAME-3]
found-by: adversary-code
class: clarification
status: open
blocks: false
evidence: []
---
# Three loose statements found by the adversarial code review of generation 2

1. **Aliasing vs `mapDescriptors` (Contract, MSG-WALK-5).** The Contract says
   every `Uint8Array` in a returned Syrup value is a fresh plain copy, except
   `args` and "the leaves kept by `mapDescriptors`". MSG-WALK-5 passes `fn`'s
   return value through unvalidated. So
   `mapDescriptors([record(symbol('desc:export'), [1n])], () => Buffer.from([1]))`
   returns that same Buffer, which the Contract wording forbids.
2. **MSG-RT-1 does not say under which options.** `decodeOp(b, {maxDepth: 129})`
   can accept bytes whose re-encoding with default options throws
   `SYRUP`/`LIMIT_DEPTH`. The round trip holds for default options.
3. **MSG-FRAME-3 arithmetic.** "At most one digit more than `maxFrameBytes`
   has, plus the `:`" gives 11 bytes by default and 12 at most; the same
   sentence says 10 and 11. The numbers used elsewhere (FR28/FR29, the bound on
   `pending`) are right; the formula is not.

4. **Typed encode of mis-shaped descriptors (MSG-ENC-3, MSG-REC-2).** The
   mutation review found five surviving mutants where `opToSyrup` /
   `descToSyrup` accept a typed value with the wrong descriptor kind in a slot,
   or an envelope nested where the types forbid it. TypeScript's types already
   exclude these values. Ruled (PM, closed world): not promised.

## Resolution

Proposed: (1) the Contract's exception reads "`args`, and whatever `fn`
returns to `mapDescriptors`, are passed by reference"; add a TR vector with a
Buffer result. (2) MSG-RT-1 says "with the same limits on both sides". (3)
correct the formula. None changes behaviour. (4) MSG-ENC-3 says its guarantee is for well-typed values only.
