---
id: unattested-passable-encodings
kind: decision
status: decided
affects: [MSG-WALK-2]
sources: [divergences#11]
---
# Encodings for Undefined, Null, Tagged and Error: <void>, <null>, <desc:tagged>, <desc:error>

## Decision

No pinned source gives a wire encoding for these Model types. The PM picked the
labels other implementations reportedly use (`<void>`, `<null>`, `<desc:tagged
tag payload>`, `<desc:error message>`), any value as a break reason, and
unknown labels in passable positions as protocol errors (item 11, labelled
"owner" there but never confirmed). The only current requirement it touches is
MSG-WALK-2, which names `desc:error` as an example of an ordinary
(non-descriptor) record; its real consumer is the future passable-value node.

Triage: needs-owner — fills an upstream gap with wire encodings no pinned source gives.

## Alternatives

- **Wait for upstream (#142, #248)**: nothing changes now; the passable-value
  node cannot be written. Open.
- **Other labels**: the future passable-value node changes. Confirm against
  Endo/Goblins before freezing.

## Endo

Endo uses exactly these labels:
- Undefined is `<void>` with no fields (`packages/ocapn/src/codecs/passable.js:27-38`).
- Null is `<null>` (`packages/ocapn/src/codecs/passable.js:40-51`).
- Tagged is `<desc:tagged tagName payload>`, where the tag is a **Symbol**,
  `syrupReader.readSelectorAsString()`, and the payload is any passable
  (`packages/ocapn/src/codecs/passable.js:101-120`).
- Error is `<desc:error message>`, one String field, rebuilt as `Error(message)`
  (`packages/ocapn/src/codecs/passable.js:128-141`).

The passable record union holds only these four plus the reference codecs
(`packages/ocapn/src/codecs/passable.js:144-153`). Any other label throws
"Unexpected record type" (`packages/ocapn/src/syrup/codec.js:681-684`). Break
reasons are arbitrary passables, sent as `E.sendOnly(resolveMeDesc).break(reason)`
(`packages/ocapn/src/client/ocapn.js:785`). Syrup sets are not in the read table
(`packages/ocapn/src/codecs/passable.js:183-193`), so they are rejected.

Endo-verdict: same
Endo-change: none. When the passable-value node is written, state that the
`desc:tagged` tag is a Symbol and that `desc:error` has exactly one String field.

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
