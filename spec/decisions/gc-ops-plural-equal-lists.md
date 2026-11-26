---
id: gc-ops-plural-equal-lists
kind: decision
status: decided
affects: [MSG-REC-1, MSG-DEC-1, MSG-DEC-3, MSG-ENC-1]
sources: [upstream:captp-op-gc-exports, upstream:captp-op-gc-answers, messages#D5, divergences#23, divergences#33]
---
# GC operations: plural labels, equal-length lists, duplicates and empty lists kept

## Decision

Only `op:gc-exports` and `op:gc-answers` exist (the singular `op:gc-answer`
CapTP still mentions is unknown); the two gc-exports lists must have equal
length (LIST_LENGTH_MISMATCH); duplicate positions are kept in order because
the session sums wire-deltas per occurrence; empty lists are valid no-ops.
Chosen by the PM (items 23, 33) and the messages author (D5).

Triage: needs-owner — rejects the singular op:gc-answer that CapTP still mentions and adds an equal-length rule for peer messages.

## Alternatives

- **Accept the singular label**: MSG-REC-1 and MSG-DEC-1 gain a row. Not
  chosen: a broken anchor in the draft, not a message.
- **Reject duplicates or empty lists**: MSG-DEC-3 changes. Not chosen:
  per-occurrence counting needs duplicates.

## Endo

Only the plural labels exist. `op:gc-exports` is `{ exportPositions:
NonNegativeIntegerListCodec, wireDeltas: PositiveIntegerListCodec }`, and
`op:gc-answers` is `{ answerPositions: NonNegativeIntegerListCodec }`
(`packages/ocapn/src/codecs/operations.js:46-61`). No `op:gc-answer` codec exists,
so the singular label is "Unexpected record type". Equal length is checked at
dispatch rather than decode, with the same result (session abort):
`op:gc-exports exportPositions and wireDeltas length mismatch`
(`packages/ocapn/src/client/ocapn.js:935-938`). Entries are applied one at a time
in order, `ocapnTable.dropSlot(slot, Number(wireDelta))`
(`packages/ocapn/src/client/ocapn.js:940-950`), so duplicates add up and empty
lists do nothing. Endo itself only ever sends single-element lists
(`packages/ocapn/src/client/ocapn.js:1062-1072`).

Endo-verdict: same
Endo-change: none

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
