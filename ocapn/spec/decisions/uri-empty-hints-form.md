---
id: uri-empty-hints-form
kind: decision
status: decided
affects: [LOC-URIF-2, LOC-URIF-4, LOC-URIP-12, LOC-URIP-13, LOC-RT-3]
sources: [upstream:locators-peer-uri, upstream:ts-ocapn-peer]
---
# In a URI, `{}` hints are a trailing `?` and no `?` means `false`, so both round-trip

## Decision

`formatUri` writes `false` hints as no query and `[]` hints (the struct `{}`)
as a bare `?` (LOC-URIF-2), so its output ends in `?` iff the hints are `[]`
(LOC-URIF-4). `parseUri` reads a URI with no `?` as hints `false`, and one
whose first `?` is its last character as hints `[]` (LOC-URIP-12); a
non-empty query is read by LOC-URIP-13. So both values survive
`parseUri(formatUri(x))` (LOC-RT-3): `ocapn://abc.onion?` is
`peerLocator('onion', 'abc', [])` (U31), `ocapn://d.tcp/s/?` a sturdyref with
`[]` hints (U40, N26), and `formatUri(peerLocator('tcp', 'd', []))` is
`'ocapn://d.tcp?'` (C39). `peerKey` never carries hints, so `[]` adds no `?`
there (K12).

Reason: in-band, `false` and `{}` are distinct values a peer may write and
sign (decision `hints-false-and-empty-distinct`). The pinned Locators.md
gives the URI for "Without hints (i.e. hints are set to false)" and for "With
hints", and no form for an empty struct (upstream `locators-peer-uri`). A
trailing `?` gives `{}` a form, so every locator round-trips through the URI
with no exception, and a locator read from a URI re-encodes in-band to the
form it was written from. Peer identity is unaffected, since it ignores
hints. A reader that does not make the distinction reads both URIs as the
same peer with different hints: the test suite at 31f0b80 writes no query
when its hints are empty and builds its hints from `parse_qsl` in every case
(upstream `ts-ocapn-peer`), so a URI it writes for `{}` hints is read here as
`false`, and `ocapn://d.tcp` is read there as `{}`.

## Alternatives

- **Write `false` and `[]` the same way (no `?`), and read a bare `?` as
  `false`**: LOC-URIF-2, LOC-URIF-4, LOC-URIP-12 and LOC-RT-3 change; U31,
  U40, C39 and N26 change. It lost because `[]` hints would not survive
  `formatUri` then `parseUri`, so LOC-RT-3 would need an exception.
