---
id: hints-string-to-string
kind: decision
status: decided
affects: [LOC-VAL-3, LOC-VAL-4, LOC-VAL-5, LOC-SYR-4, LOC-URIP-13]
sources: [upstream:minutes-2025-12-peer-fields-hints, upstream:model-struct, upstream:ts-testing-only-tcp, locators#D5, divergences#45]
---
# Hints map unique String keys to String values

## Decision

Hint keys and values must be Strings (minutes #220, the test suite's TCP hints,
Model.md's String keys), and duplicate keys are rejected in every form,
including the URI query. Chosen by the PM (item 45) and the locators author
(D5).

Triage: needs-owner — rejects non-String hint values and duplicate URI keys, which other parsers (parse_qsl) may accept.

## Alternatives

- **Any Syrup value as hint value**: LOC-VAL-4, LOC-SYR-4 step 7 and the
  HintEntry type change. Not chosen.
- **Duplicate URI keys keep the last value (Python parse_qsl)**: LOC-URIP-13
  and LOC-VAL-5 change. Not chosen: two parsers could disagree.

## Endo

In-band Endo matches: packages/ocapn/src/codecs/components.js:23-28 "assume only strings are valid
values" … `makeStructCodecForValues('OcapnPeerHints', () => StringCodec)`; keys are read with
`readString` (packages/ocapn/src/codecs/subtypes.js:124) and duplicates are rejected (:126-129
"OcapnStruct must have unique keys"). Endo additionally rejects keys not in ascending order (:131 "if (key < lastKey)",
a JS UTF-16 comparison although the message says "bytewise"). On write values go through
`writeString`, which throws for non-strings (packages/ocapn/src/syrup/encode.js:58-59). Endo has no URI
parser, so the URI duplicate-key half is silent.

Endo-verdict: same
Endo-change: none (URI duplicate rule: Endo silent)

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
