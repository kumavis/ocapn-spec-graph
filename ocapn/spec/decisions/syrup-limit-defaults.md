---
id: syrup-limit-defaults
kind: decision
status: decided
affects: [SYRUP-LIM-1, SYRUP-OPT-2, MSG-OPT-1, MSG-WALK-6]
sources: []
---
# Syrup limit defaults are depth 128, 1024 integer digits and 268435456 bytes (256 MiB); option caps are depth 1000 and 100000 digits

## Decision

The decode defaults are `maxDepth` 128, `maxIntegerDigits` 1024 and
`maxValueBytes` 268435456 (256 MiB); the encode defaults are `maxDepth` 128
and `maxOutputBytes` 268435456 (SYRUP-LIM-1). An option, when given, must be
an integer in its range, else `RangeError`: `maxDepth` 0 to 1000,
`maxIntegerDigits` 1 to 100000, `maxValueBytes` and `maxOutputBytes` 1 to 2^52
(SYRUP-OPT-2). messages uses the same depth and digit values: its
`TraversalOptions.maxDepth` and `FrameDecoderOptions.maxDepth` default to 128
in 0 to 1000, and `FrameDecoderOptions.maxIntegerDigits` to 1024 in 1 to
100000, validated as syrup's options are (MSG-OPT-1); its traversals work on
values nested 1000 deep without a stack overflow (MSG-WALK-6). Vectors V51,
V52 (accepted at the defaults), M49, M52, M53, M58 and P17 (rejected one step
over), and O63 to O65 in messages.

Reason: each limit bounds what a remote peer's bytes can make a decoder do,
and the pinned Syrup and OCapN drafts set none, so the values are this
implementation's. The size default equals messages' default maximum frame
size, 268435456 bytes (decision `frame-size-default`), so a message
that passes the frame decoder with default options also passes a Syrup
decode and encode with default options; a 16 MiB default would reject
messages carrying larger values, such as bundled program source sent as a
string. The caps keep a recursive implementation within Node's default stack
(depth 1000) and bound the cost of converting a digit run to a `BigInt`
(100000 digits), so no caller can configure a decoder into a stack overflow
or an unbounded conversion. A peer whose value nests deeper than 128
containers or holds an integer of more than 1024 digits is rejected under the
defaults: Endo at 04974c8 (read from source, not run) has no depth, digit or
size option, so it can send such a value, and this unit rejects it unless the
caller raised the limit.

## Alternatives

- **Other defaults (smaller for constrained peers, larger for bulk data)**:
  SYRUP-LIM-1, the option comments of syrup's contract and the contract
  comments behind MSG-OPT-1 change; V51, V52, M49, M52, M53, M58 and P17
  change. A smaller size default would reject large single messages that the
  frame limit admits.
- **Higher caps**: SYRUP-OPT-2, SYRUP-LIM-5 and MSG-WALK-6 change, and an
  iterative implementation becomes required, since a recursive one would
  overflow Node's default stack at the higher depth.
