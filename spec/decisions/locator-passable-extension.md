---
id: locator-passable-extension
kind: decision
status: decided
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

## Endo

Endo admits only the sturdyref as a passable value, not a bare peer. The passable record union includes
the reference codecs (packages/ocapn/src/codecs/passable.js:151 "...ReferenceCodec.getChildCodecs()"),
which contain `OcapnSturdyRefCodec` (packages/ocapn/src/codecs/descriptors.js:348), and the writer maps
pass style 'sturdyref' to it (passable.js:216 "sturdyref: OcapnSturdyRefCodec"). A decoded sturdyref is a
JS tagged value with tag 'ocapn-sturdyref' and undefined payload whose details live in a WeakMap
(packages/ocapn/src/client/sturdyrefs.js:103 "makeTagged('ocapn-sturdyref', undefined)"). `OcapnPeerCodec`
is not in the passable union, so an `<ocapn-peer …>` argument fails with
"Unexpected record type" (packages/ocapn/src/syrup/codec.js:682-683).

Endo-verdict: differs-small
Endo-change: LOC-SYR-7 (and the future passable-value node) would admit only `ocapn-sturdyref` in passable positions; a bare `ocapn-peer` argument is rejected.

Ruling (2026-11-26, by the owner's standing rule `match-endo-ocapn`): decided — adopt Endo (small change): only `ocapn-sturdyref` is admitted as a value in passable positions, not a bare `ocapn-peer`. The locators node does not yet reflect this; see hole locators-0014.
