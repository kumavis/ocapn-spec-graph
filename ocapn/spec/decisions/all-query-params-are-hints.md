---
id: all-query-params-are-hints
kind: decision
status: decided
affects: [LOC-URIP-13, LOC-URIF-2]
sources: [upstream:locators-peer-uri, upstream:ts-ocapn-peer]
---
# Every query parameter of an `ocapn://` URI is a hint; no parameter name is reserved

## Decision

`parseUri` reads every `&`-separated pair of a non-empty query as one hint
(LOC-URIP-13): the decoded key and value of each pair become one
`[key, value]` entry of the locator's hints, whatever the key is, and each
pair counts toward the limit of 32 hints. No key is set apart for another
purpose and no pair is dropped. `formatUri` writes the query from the hints
alone (LOC-URIF-2), so a locator holds no query data besides its hints
(vectors U3, U27, N9).

Reason: the pinned Locators.md (upstream `locators-peer-uri`) gives the query
one meaning: "If any hints exist they're added as part of the query
parameters". It defines no other parameter. Every parameter a URI carries
therefore reaches the netlayer as a hint, is kept by `formatUri(parseUri(u))`
and in the `ocapn-peer` record (LOC-SYR-1), and changes no peer identity,
since identity ignores hints (LOC-ID-1). In the test suite at 31f0b80,
`OCapNPeer.from_uri` puts every `parse_qsl` pair into the hints (upstream
`ts-ocapn-peer`), so a URI with extra parameters gives the same hints there
and here.

## Alternatives

- **Reserve a namespace for non-hint parameters (for example an application
  "intent")**: LOC-URIP-13 sets those pairs apart, the contract gains a field
  for them on `PeerLocator` and `SturdyRef`, LOC-URIF-2 writes them and
  LOC-RT-3 must preserve them. It lost because the pinned drafts name no such
  parameter or prefix: any name chosen here could collide with a hint a
  netlayer defines, and the test suite reads those pairs as hints, so one URI
  would give different locators in the two.
