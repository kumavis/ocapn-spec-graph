---
id: locators-0010
kind: hole
about: [LOC-URIF-2, LOC-URIF-4, LOC-URIP-12, LOC-RT-3]
found-by: spec-author
class: decision
status: resolved
blocks: false
evidence: []
---
# Should empty hints (`[]`) format with a trailing `?` so the URI form is lossless?

This is Q4 of the locators node (decision D4). Hints may be `false` (encoded
as `f`) or `[]` (encoded as `{}`), but both format as `ocapn://abc.onion`,
so the URI form loses the difference. Parsing `ocapn://abc.onion?` gives the
same peer as `ocapn://abc.onion` (vector N3).

The input that tells the readings apart is
`formatUri(peerLocator('onion', 'abc', []))`:
- today it gives `ocapn://abc.onion`;
- the lossless reading gives `ocapn://abc.onion?`, and `parseUri` of that
  gives back `[]`.

The answer affects LOC-URIF-2, LOC-URIF-4, LOC-URIP-12 and LOC-RT-3, and
vectors N3, N21, S1, S2, C39 and K12.

## Resolution

The owner decides, and the answer is recorded as a decision node. If it is
"lossless", LOC-RT-3 becomes an exact round trip, and N3 moves from table N
to table U.

Resolved (2026-11-26) by decision `uri-empty-hints-form` (owner Ruling: lossless). `Q([])` is `'?'` (LOC-URIF-2), an empty query parses to `[]` (LOC-URIP-12), and LOC-RT-3 is now an exact round trip. `formatUri(peerLocator('onion', 'abc', []))` is vector U31 (`ocapn://abc.onion?`, formerly N3, retired); also U40, C39, N26.

## Endo

Answered (Endo silent; no URI parser, its internal id also writes no `?`) in decision record spec/decisions/uri-empty-hints-form.md.
