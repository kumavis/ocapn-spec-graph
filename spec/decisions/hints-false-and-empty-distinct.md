---
id: hints-false-and-empty-distinct
kind: decision
status: needs-owner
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
