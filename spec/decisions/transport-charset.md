---
id: transport-charset
kind: decision
status: decided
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

## Endo

Endo does not validate the transport: it is any Syrup Selector
(packages/ocapn/src/codecs/components.js:48 "transport: 'selector'"), so upper case, `+`, and even `.`
(which the drafts forbid) are accepted in-band, and nothing is folded. It is used as an exact,
case-sensitive map key to pick a netlayer (packages/ocapn/src/client/index.js:230
"netlayers.get(location.transport)") and is interpolated raw into the internal id
(packages/ocapn/src/client/util.js:30). Endo's own names are 'tcp-testing-only'
(packages/ocapn/src/netlayers/tcp-test-only.js:229) and 'websocket' (packages/ocapn/src/netlayers/websocket.js:311), both inside our set.

Endo-verdict: silent
Endo-change: none

Ruling (2026-11-26, owner): By the owner's principle (no strictness the drafts do not ask for; every value must round-trip): the transport is any symbol name that does not contain `.`, as the draft says; no lower-case-only rule. Characters that cannot appear raw in a URI host are percent-encoded so the name round-trips. This reverses the working choice; the locators node still restricts it.
