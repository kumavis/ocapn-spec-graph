---
id: stream-failure-semantics
kind: decision
status: convention
affects: [SYRUP-STREAM-3, SYRUP-STREAM-5, SYRUP-OPT-3, MSG-FRAME-5, MSG-FRAME-6]
sources: [syrup#D12, syrup#D19, messages#D16]
---
# A failed stream decoder keeps its error; the failing push returns nothing

## Decision

The push that hits a fault throws and discards values completed earlier in the
same chunk; afterwards every push rethrows the identical stored error; a
non-`Uint8Array` chunk throws TypeError without failing the decoder; `pending`
is unchanged by a throwing push. Chosen by the syrup author (D12, D19) and
mirrored by the messages frame decoder (D16).

Triage: convention — local behaviour after a fault; the connection is unusable either way.

## Alternatives

- **Deliver values completed before the fault**: SYRUP-STREAM-3 and MSG-FRAME-5
  change; the connection is unusable anyway. Not chosen: harder to specify.
- **A TypeError fails the stream too**: SYRUP-STREAM-3, SYRUP-OPT-3 and
  MSG-FRAME-5 change. Not chosen: it is a local programming error, not a
  protocol fault.

Note (2026-11-26): superseded in part by the ruling on hole `shared-0008`: a failing `push` delivers every value completed before the fault and then throws in the same call; it no longer 'returns nothing'. The failed-state and identical-error rules stand.
