---
id: designator-any-nonempty-string
kind: decision
status: needs-owner
affects: [LOC-VAL-2, LOC-URIP-10, LOC-URIF-2, LOC-ID-1]
sources: [upstream:locators-peer-syrup, upstream:netlayers-information, locators#D9, locators#Q6, divergences#46]
---
# A designator is any non-empty well-formed string, case-sensitive, percent-encoded in URIs

## Decision

Designators are netlayer-defined (libp2p base58 is case-sensitive), so the
in-band form rejects nothing a netlayer might use, up to 1024 UTF-8 bytes; it
is percent-encoded and decoded in the URI authority, and compared without case
folding although RFC 3986 reg-names are case-insensitive. Empty is rejected.
Chosen by the PM (item 46) and the locators author (D9).

Triage: needs-owner — sets a 1024-byte limit and a URI encoding and case rule the drafts do not give.

## Alternatives

- **RFC 3986 reg-name rules (case-insensitive, restricted charset)**:
  LOC-VAL-2, LOC-URIP-10, LOC-ID-1 change. Not chosen.
- **Allow the empty designator**: LOC-VAL-2 changes; vectors M53 and others.
  Not chosen.
