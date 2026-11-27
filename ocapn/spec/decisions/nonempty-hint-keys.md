---
id: nonempty-hint-keys
kind: decision
status: decided
affects: [LOC-VAL-3, LOC-URIP-13]
sources: [locators#D5, locators#Q6]
---
# Hint keys must be non-empty

## Decision

An empty key has no use and would make `?=v` meaningful. Chosen by the locators
author (D5); the drafts are silent.

Triage: needs-owner — fills a gap the drafts leave silent by rejecting a wire input another implementation may accept.

## Alternatives

- **Allow empty keys**: LOC-VAL-3 changes (and `?=v` parses); vectors C8, C14,
  F21, M15 change. Not chosen.

## Endo

Endo has no emptiness check on hint keys: a key is any Syrup String (packages/ocapn/src/codecs/subtypes.js:124
"const key = syrupReader.readString();"), so `{0"" …}` is accepted in-band, and on write any JS
property name, including '', is written (subtypes.js:148-151). Endo has no URI parser, so `?=v` never
arises. By accident Endo accepts an empty key.

Endo-verdict: silent
Endo-change: none to match; copying Endo would make LOC-VAL-3 allow '' (vectors C8, C14, F21, M15 flip).

Ruling (2026-11-26, owner): The owner's principle: strictness that the drafts do not ask for is not added; what matters is that every value round-trips. So an empty hint key is ACCEPTED (it round-trips as `?=value`). This reverses the working choice; the locators node still rejects it.
