---
id: transport-charset
kind: decision
status: needs-owner
affects: [LOC-VAL-1, LOC-URIP-7, LOC-URIF-2, LOC-ID-2, LOC-LIM-1]
sources: [upstream:locators-peer-syrup, upstream:netlayers-onion, upstream:ts-testing-only-tcp, locators#D8, locators#Q2]
---
# Transport is [a-z0-9_-]{1,64}, case-sensitive, never folded

## Decision

The drafts say only "cannot contain `.`". Every known netlayer name fits;
characters that never need escaping make the URI position unambiguous;
rejecting upper case avoids two spellings of one identity. Chosen by the
locators author (D8); it rejects some in-band symbols the drafts allow.

Triage: needs-owner — rejects transport symbols the drafts allow.

## Alternatives

- **Any symbol without `.`, percent-encoded in URIs**: LOC-VAL-1, LOC-URIP-7,
  LOC-URIF-2, LOC-ID-2 and LOC-LIM-1 change; vectors C2-C7, F18-F20, M16-M21,
  M66, M78, M79 change. Not chosen.
- **Fold upper case**: LOC-VAL-1 and LOC-URIP-7 change. Not chosen.
