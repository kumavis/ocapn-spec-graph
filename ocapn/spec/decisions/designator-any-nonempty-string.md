---
id: designator-any-nonempty-string
kind: decision
status: decided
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

## Endo

In-band the designator is decoded as any Syrup String, with no further check: packages/ocapn/src/codecs/components.js:49
"designator: 'string'" (read by `readString`, packages/ocapn/src/syrup/decode.js:188-190, which only
asserts the type). The empty string and any length are accepted (no length or emptiness check exists
anywhere in src). Comparison is exact JS string equality of an internal id built from the raw,
unencoded designator (packages/ocapn/src/client/util.js:30 "let uri = `ocapn://${designator}.${transport}`";
packages/ocapn/src/client/index.js:258-262 `isSelfLocation` compares `netlayer.locationId === locationId`),
so it is case-sensitive like ours. Endo has no URI parser, so there is no percent-decoding rule. The
tcp-testing-only netlayer defaults the designator to '0000' (packages/ocapn/src/netlayers/tcp-test-only.js:193).

Endo-verdict: silent
Endo-change: none to match; if Endo's accept-anything were copied, LOC-VAL-2 would allow '' and drop the 1024 cap (vectors C8, M53 flip).

Ruling (2026-11-26, owner): The owner's principle: strictness that the drafts do not ask for is not added; what matters is that every value round-trips. So an empty designator is ACCEPTED (it round-trips as `ocapn://.transport`). This reverses the working choice; the locators node still rejects it.
