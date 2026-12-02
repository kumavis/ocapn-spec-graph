---
id: syrup-limits
kind: decision
status: decided
affects: [SYRUP-DEC-1, SYRUP-DEC-2, SYRUP-DEC-4, SYRUP-DEC-11, SYRUP-ENC-14, SYRUP-LIM-2, SYRUP-LIM-4, SYRUP-LIM-5]
sources: []
---
# Syrup decoding limits open containers, digits per decimal run and bytes per top-level value, and encoding limits container depth

## Decision

Three limits, set per call through `DecodeOptions`, cap what a peer's bytes
can make the decoder do:

- **Depth** (`maxDepth`): reading `[`, `{` or `<` when `maxDepth` containers
  are already open throws `LIMIT_DEPTH` at that byte (SYRUP-DEC-11; vectors
  M49 to M51). `encode` applies the same bound to the value's container depth
  (SYRUP-ENC-14; E20, E21), so a cyclic value throws `LIMIT_DEPTH` instead of
  looping, unless the walk meets another fault first (E23, E48). Neither
  overflows the stack at any allowed depth (SYRUP-LIM-5).
- **Digits** (`maxIntegerDigits`): a digit run longer than the limit throws
  `LIMIT_DIGITS` at the first digit past it, before the terminator is read,
  for integers and length prefixes alike (SYRUP-DEC-4, SYRUP-LIM-4; M52 to
  M54). The run is bounded before its terminator because only the
  terminator tells an integer from a length.
- **Size** (`maxValueBytes`): a top-level value may occupy at most that many
  bytes; reading past it, or a payload declared to end past it, throws
  `LIMIT_SIZE` (SYRUP-DEC-1, SYRUP-DEC-2, SYRUP-LIM-2). When the check runs is
  decided in `syrup-eager-size-limit`.

The default and maximum value of each limit are decided in
`syrup-limit-defaults`.

Reason: NQ-2 requires recursion driven by remote input to be bounded by an
explicit limit, and NQ-1 bounds time and memory in the input's size; the
depth limit bounds recursion, the size limit bounds the memory one value can
hold, and the digit limit bounds the cost of converting a decimal run to a
`bigint`, which grows faster than linearly in its length (the contract's
Resources exception). A peer observes each limit: a value it sends past one
is rejected with the code above, although it is valid Syrup. The pinned
Syrup specification sets no limit (upstream `syrup-positive-integers`:
"Positive Integers have no upper bound"), so the limits go beyond it. Endo
at endojs/endo 04974c8 (read from source) has none: very deep input ends in
a stack overflow wrapped as an error cause, any digit run is passed to
`BigInt`, and a value's size is bounded only by the buffer. So a value Endo
sends that is deeper, longer or larger than this unit's limits is rejected
here with `LIMIT_DEPTH`, `LIMIT_DIGITS` or `LIMIT_SIZE`.

## Alternatives

- **No limits, or only the platform's**: every listed requirement
  disappears; deep input overflows the stack, a long digit run costs
  superlinear time, and one value can claim any amount of memory, so NQ-1 and
  NQ-2 cannot be met for input a peer controls.
