---
id: hints-sorted-entry-array
kind: decision
status: convention
affects: [LOC-DEF-1, LOC-DEF-2, LOC-TYPE-3, LOC-CTOR-2, LOC-URIF-2, LOC-SYR-1, LOC-SYR-4, LOC-URIP-13]
sources: [locators#D6]
---
# Hints are a frozen entry array sorted by the UTF-8 bytes of the keys

## Decision

Not a JS object (`__proto__` and key-order hazards) or `Map` (leaks insertion
order, DET-1). Key order is UTF-8 byte order, which is natural in URIs; the
Syrup struct still sorts canonically through `encode`. Chosen by the locators
author (D6).

Triage: convention — most consequential part is the TS value shape; the ordering only affects formatUri output, which nothing signs or compares.

## Alternatives

- **Syrup canonical order in the TS value**: LOC-DEF-1, LOC-URIF-2 change (URI
  order no longer lexicographic). Not chosen.
- **An object or Map**: the Hints type and every LOC-* requirement on hints
  change. Not chosen.
