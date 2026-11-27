---
id: locator-passable-extension
kind: decision
status: decided
affects: [LOC-SYR-7]
sources: [locators#D18, divergences#48]
---
# Sturdyrefs are passable values; peer locators are not

## Decision

Decided by the owner (2026-11-26): a peer locator is not part of the Passable
type hierarchy. `ocapn-peer` records occur only in fixed protocol fields:
`acceptable-location` of `op:start-session`, `exporter-location` of
`desc:handoff-give`, and the `peer` field of an `ocapn-sturdyref` record.

This corrects an earlier working choice (PM item 48, locators D18) that
admitted both `ocapn-peer` and `ocapn-sturdyref` records "in passable
positions" and added `locatorFromSyrup` to dispatch on either label. Nothing in
the drafts supports that for peers.

Decided by the owner (2026-11-26): a sturdyref IS part of the Passable type
hierarchy. An `ocapn-sturdyref` record may appear wherever a passable value
may, as the test suite's Sturdyref Enlivener and Endo both assume. The
passable-value node (not yet written) carries the requirement; it decodes the
record with `sturdyRefFromSyrup`.

The locators node does not yet reflect this; see hole locators-0014.

## Alternatives

- **Both records are passable extension values**: the earlier working choice.
  Rejected by the owner for peers.
- **Sturdyrefs are passable values, peers are not**: what Endo does. Chosen.
- **Neither**: an enlivener would take a sturdyref some other way (for example
  as a URI string). Rejected by the owner.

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
