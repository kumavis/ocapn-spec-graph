---
id: syrup-limits
kind: decision
status: decided
affects: [SYRUP-DEC-4, SYRUP-DEC-11, SYRUP-ENC-14, SYRUP-LIM-4, SYRUP-LIM-5]
sources: [syrup#D10, divergences#60]
---
# Syrup enforces depth, digit-run and value-size limits

## Decision

Three explicit limits cap what a peer can drive: open containers (also on
encode, which makes cycles a LIMIT_DEPTH error), digits in one decimal run
(bounded before the terminator, since only it tells an integer from a length),
and bytes per top-level value. Chosen by the PM (item 60: configurable limits)
and the syrup author (D10); upstream sets none.

Triage: needs-owner — introduces limits a remote peer can hit where upstream sets none.

## Alternatives

- **No limits / platform limits only**: all listed requirements disappear; NQ-1
  and NQ-2 could not be met. Not chosen.

## Endo

Endo has no Syrup limits at all. Nothing in `packages/ocapn/src/syrup/` or `codecs/` mentions depth,
size or digit limits. What happens by accident: nesting recurses through the codecs
(`packages/ocapn/src/syrup/codec.js:284-305`, `codecs/passable.js:180-218`), so very deep input ends
in a `RangeError` stack overflow wrapped as `cause` by `codec.js:49-62`. A digit run of any length
goes to `BigInt(numberString)` (`decode.js:126`), so the cost is superlinear. A value's size is bounded
only by the buffer handed in: a length prefix beyond it throws `End of data reached`, with
`err.code = 'EOD'` (`packages/ocapn/src/syrup/buffer-reader.js:109-116`). On encode, a cycle recurses
until the stack overflows.

Endo-verdict: silent
Endo-change: none (to match Endo literally, the record's "No limits" alternative would apply: all listed requirements disappear).

Ruling (2026-11-26, PM judgment at the owner's direction): keep: depth, digit-run and size limits exist, for the same reason.
