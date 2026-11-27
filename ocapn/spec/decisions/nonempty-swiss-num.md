---
id: nonempty-swiss-num
kind: decision
status: decided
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

## Endo

Endo does not check the swiss number's length: it is read as any bytestring
(packages/ocapn/src/codecs/descriptors.js:316 "const swissNum = syrupReader.readBytestring();") and
written as given (:332 "syrupWriter.writeBytestring(swissNum)"); `swissnumFromBytes` wraps any bytes
(packages/ocapn/src/client/util.js:93-95). A 0-byte swiss is accepted and simply looked up in the
swissnum table as '' (packages/ocapn/src/client/sturdyrefs.js:114-115). No URI form exists.

Endo-verdict: silent
Endo-change: none to match; copying Endo would make LOC-VAL-6 allow 0 bytes (vectors F31, M38, M69, M72, M74 flip).

Ruling (2026-11-26, owner): The owner's principle: strictness that the drafts do not ask for is not added; what matters is that every value round-trips. So an empty swiss number is ACCEPTED (it round-trips as a trailing `/s/`, distinct from a peer URI). This reverses the working choice; the locators node still rejects it.
