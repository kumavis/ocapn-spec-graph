---
id: peer-key-canonical-uri
kind: decision
status: convention
affects: [LOC-ID-2, LOC-ID-3]
sources: [upstream:locators-peer-locator]
---
# `peerKey` is the hint-free canonical URI: `'ocapn://' + PE(designator) + '.' + PE(transport)`

## Decision

`peerKey(p)` validates `p` and returns `'ocapn://' + PE(p.designator) + '.' +
PE(p.transport)`, which equals `formatUri(peerLocator(p.transport,
p.designator))`: the peer's URI with no query, whatever its hints are
(LOC-ID-2; vectors K9 to K13, K15 to K17). For all valid `a` and `b`,
`peerKey(a) === peerKey(b)` iff `samePeer(a, b)` (LOC-ID-3).

Reason: the pinned Locators.md makes two peer locators the same peer iff
"the designator and transport" match (upstream `locators-peer-locator`), so
the key is built from those two fields alone. It is injective: `PE` is
injective, and a percent-encoded transport never contains a raw `.`, so the
last `.` of the key separates the two fields (K17). It is a string a caller
can use as a `Map` key and can read in a log, and it is the canonical URI a
person would be given for that peer without hints, so no second encoding is
defined. The key is never sent to a peer; only callers of this unit observe
it.

## Alternatives

- **A hash, or the Syrup encoding, of transport and designator**: LOC-ID-2
  changes, and K9 to K13 and K15 to K17 give other strings. It lost because
  the key would no longer be readable in logs, and a second encoding of
  identity would exist beside the URI.
