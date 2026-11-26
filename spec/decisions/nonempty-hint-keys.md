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
