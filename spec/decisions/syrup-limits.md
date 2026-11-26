---
id: syrup-limits
kind: decision
status: needs-owner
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
