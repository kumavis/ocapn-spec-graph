---
id: locations-are-peer-locators
kind: decision
status: default
affects: [MSG-REC-1, MSG-REC-2, LOC-SYR-5]
sources: [upstream:captp-op-start-session, upstream:captp-desc-handoff-give, messages#D11, divergences#16, divergences#26]
---
# acceptable-location and exporter-location are ocapn-peer records

## Decision

Both location fields are `ocapn-peer` records decoded by the locators contract;
a sturdyref record or a URI string (as in IG:470) is BAD_LOCATOR, and locators
rejects a URI string in place of a sturdyref's peer. Chosen by the PM (items
16, 26) and the messages author (D11); CapTP:480 says "OCapN Reference type", a
typo.

## Alternatives

- **Accept a URI string as well**: MSG-REC-2 (peer kind) and LOC-SYR-5 change;
  signed gives would have two encodings. Not chosen.
