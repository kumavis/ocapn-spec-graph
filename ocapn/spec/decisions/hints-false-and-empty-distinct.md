---
id: hints-false-and-empty-distinct
kind: decision
status: decided
affects: [LOC-DEF-2, LOC-TYPE-3, LOC-SYR-1, LOC-SYR-4, LOC-RT-1, LOC-RT-2, LOC-CTOR-1, LOC-ID-1]
sources: [upstream:locators-peer-syrup, upstream:netlayers-onion, locators#D3, divergences#45]
---
# Hints false and {} are distinct values that mean the same peer; false is emitted for no hints

## Decision

`f` and `{}` round-trip unchanged because a locator is signed inside
`my-location` and `desc:handoff-give`; both mean "no hints" for identity. The
constructor and `parseUri` produce `false` when there are no hints. Chosen by
the PM (item 45) and the locators author (D3).

Triage: needs-owner — decides that f and {} hints identify the same peer and which form is emitted on the wire inside signed records.

## Alternatives

- **Normalise `{}` to `false` (or the reverse)**: LOC-SYR-1/4, LOC-RT-1/2,
  LOC-DEF-2 and the Hints type change; re-encoding a received locator could
  break its signature. Not chosen.
- **Emit `{}` for no hints**: LOC-CTOR-1 changes. Not chosen: Locators.md
  writes "hints are set to false".

## Endo

Endo keeps `f` and `{}` distinct in-band: packages/ocapn/src/codecs/subtypes.js:91-95 reads `false` when
"hint === 'boolean'" and otherwise the struct (an empty struct gives `{}`), and :98-101 writes `false`
as `f` and any object as a struct, so both round-trip unchanged; the decoded location is re-serialized
for signature checks (packages/ocapn/src/cryptography.js:227 "getLocationBytesForSignature(location)").
For identity both collapse: the internal id omits the query when there are no keys
(packages/ocapn/src/client/util.js:33-36 "if (hints && typeof hints === 'object')" … "if (sortedKeys.length > 0)").
Endo has no constructor or URI parser; its netlayers always emit a dictionary
(packages/ocapn/src/netlayers/tcp-test-only.js:231 "hints: {", websocket.js:313 "hints: {").
Edge: a non-false non-object (e.g. `true`) on write goes to the struct codec and is written as `{}`.

Endo-verdict: same
Endo-change: none

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
