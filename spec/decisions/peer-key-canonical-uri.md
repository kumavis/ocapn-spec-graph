---
id: peer-key-canonical-uri
kind: decision
status: convention
affects: [LOC-ID-2, LOC-ID-3]
sources: [upstream:locators-peer-locator, locators#D15]
---
# peerKey is the hint-free canonical URI

## Decision

The identity key is `ocapn://` + PE(designator) + `.` + transport: injective,
readable in logs, no second encoding scheme. Chosen by the locators author
(D15); later layers (session table, crossed hellos) key on it.

Triage: convention — internal identity key string; never sent.

## Alternatives

- **A hash or a Syrup encoding of transport+designator**: LOC-ID-2 changes. Not
  chosen.
