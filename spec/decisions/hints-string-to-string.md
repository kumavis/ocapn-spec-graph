---
id: hints-string-to-string
kind: decision
status: needs-owner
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
