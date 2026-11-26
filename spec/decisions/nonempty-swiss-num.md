---
id: nonempty-swiss-num
kind: decision
status: needs-owner
affects: [LOC-VAL-6, LOC-URIP-11]
sources: [locators#D14, locators#Q6]
---
# An empty swiss number is invalid

## Decision

`/s/` with nothing after it is far more likely a truncated URI than a zero-byte
secret, and the in-band rule matches the URI rule. Chosen by the locators
author (D14); the drafts are silent.

Triage: needs-owner — fills a gap the drafts leave silent by rejecting a 0-byte swiss number another implementation may accept.

## Alternatives

- **Allow 0 bytes**: LOC-VAL-6 and LOC-URIP-11 change; vectors F31, M38, M69,
  M72, M74 change. Not chosen.
