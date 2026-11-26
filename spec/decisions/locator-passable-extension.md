---
id: locator-passable-extension
kind: decision
status: needs-owner
affects: [LOC-SYR-7]
sources: [locators#D18, divergences#48]
---
# Locators may appear as passable values; locatorFromSyrup dispatches on the label

## Decision

`ocapn-peer` and `ocapn-sturdyref` records are allowed in passable positions as
an extension value type, because the test suite's Sturdyref Enlivener sends one
as an `op:deliver` argument. Chosen by the PM (item 48) and the locators author
(D18).

Triage: needs-owner — goes beyond the drafts by admitting locators as a passable extension type for test-suite compatibility.

## Alternatives

- **No locators in passable positions**: LOC-SYR-7 (and `locatorFromSyrup`) is
  unnecessary; the future passable-value node rejects them. Not chosen.
