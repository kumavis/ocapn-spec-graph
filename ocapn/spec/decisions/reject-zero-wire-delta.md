---
id: reject-zero-wire-delta
kind: decision
status: decided
affects: [MSG-TYPE-2, MSG-REC-2]
sources: [upstream:captp-op-gc-exports, messages#D5, messages#Q5, divergences#23]
---
# A wire-delta of 0 is rejected

## Decision

Wire-deltas have minimum 1 (OUT_OF_RANGE for 0): CapTP says "list of positive
integers" and a zero delta can only be a bug. Chosen by the PM (item 23) and
the messages author (D5).

Triage: needs-owner — turns a zero delta a lenient peer could treat as a no-op into a protocol error; unsure whether it matters.

## Alternatives

- **Accept 0 as "no change"**: MSG-TYPE-2 (where the minimum is defined) and
  the delta kind in MSG-REC-2 change; vector MF97 flips. Not chosen.

## Endo

`wireDeltas: PositiveIntegerListCodec` (`packages/ocapn/src/codecs/operations.js:51`).
Its entry codec throws "value must be positive" for `value <= ZERO_N` on read
(`packages/ocapn/src/codecs/subtypes.js:21-22`), so a 0 delta fails decoding and
aborts the session.

Endo-verdict: same
Endo-change: none

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
