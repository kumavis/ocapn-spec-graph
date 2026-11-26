---
id: ocapn-peer-field-order
kind: decision
status: decided
affects: [LOC-SYR-1, LOC-SYR-3, LOC-SYR-4]
sources: [upstream:locators-peer-syrup, upstream:minutes-2025-12-peer-fields-hints, upstream:ig-starting-sessions, upstream:ts-ocapn-peer, locators#D2, divergences#44]
---
# ocapn-peer field order is transport, designator, hints

## Decision

Following Locators.md and the test suite; the Implementation Guide's
designator-first examples are stale and rejected (BAD_FIELD_TYPE, vector F11).
The 2025-12 minutes (#220) are ambiguous about a proposed reversal. Chosen by
the PM (item 44) and the locators author (D2).

Triage: needs-owner — rejects the Implementation Guide's field order while the 2025-12 minutes may propose a reversal.

## Alternatives

- **designator, transport, hints (IG, possibly #220)**: LOC-SYR-1, LOC-SYR-3
  and LOC-SYR-4 steps 4-5 change, with every Syrup vector. Not chosen: the
  drafts and the suite agree.

## Endo

Endo encodes and decodes `<ocapn-peer transport designator hints>` in that order, with a Selector label:
packages/ocapn/src/codecs/components.js:44-51 "'ocapn-peer', { transport: 'selector', designator: 'string',
hints: OptionalOcapnPeerHintsCodec }" (fields processed in definition order,
packages/ocapn/src/syrup/codec.js:445 "for (const [fieldName, fieldType] of Object.entries(definition))").
Hints are `false` or a struct of String→String (components.js:25-34). A designator-first record fails
because a String is found where a Selector is expected (packages/ocapn/src/syrup/decode.js:166).

Endo-verdict: same
Endo-change: none

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
