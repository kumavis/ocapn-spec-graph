---
id: nonempty-hint-keys
kind: decision
status: needs-owner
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
