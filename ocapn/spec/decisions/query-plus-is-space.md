---
id: query-plus-is-space
kind: decision
status: decided
affects: [LOC-URIP-8, LOC-URIP-13]
sources: [upstream:ts-ocapn-peer, upstream:locators-sturdyref-uri]
---
# In a URI query a raw `+` decodes to a space, in keys and in values; elsewhere `+` is itself, and `formatUri` never writes `+`

## Decision

`parseUri` decodes each query key and value with `PD(raw, true)`, in which a
raw `+` gives the byte 0x20 (LOC-URIP-8, LOC-URIP-13). So `?k=a+b` is the hint
`['k', 'a b']` (vector N10), `?k+1=v` is `['k 1', 'v']` (N16), and `?a+b=1&a%20b=2`
repeats the key `'a b'` and is `DUPLICATE_HINT` (M56); `%2B` is a literal `+`
(N11). Outside the query a raw `+` stands for itself: in the designator and
the transport, which are decoded with `PD(raw, false)` (LOC-URIP-7,
LOC-URIP-10; N8, N24), while in the swiss segment, which is base64url, a `+`
is `BAD_SWISS` (M47). `formatUri` writes a space as `%20` and a `+` as `%2B`
and never writes a raw `+` (LOC-URIF-1, LOC-URIF-4; U19), so a URI it writes
reads the same whether or not a reader decodes `+` as a space.

Reason: the pinned Locators.md asks only for RFC 3986 escaping "if needed"
(upstream `locators-sturdyref-uri`), and RFC 3986 gives `+` no special
meaning, but both readers of `ocapn://` query strings found decode it as a
space. The test suite at 31f0b80 reads the query with `parse_qsl` (upstream
`ts-ocapn-peer`), which decodes `+` as a space, and Goblins at 2771da6
(`goblins/ocapn/ids.scm`, the same at d42d3a4; read from source, not run)
decodes query values with Guile's `uri-decode`, whose `decode-plus-to-space?`
defaults to true. So a hand-written URI with `+` in a hint value gives the
same hint here as there. This departs from plain RFC 3986 only for foreign
URIs with a raw `+` in the query. Goblins at 2771da6 writes keys verbatim and
does not decode them, so a key holding `+`, `%`, `=`, `&` or space is read
differently there; a key of unreserved characters only, such as `host` or
`port`, is written and read identically by both.

## Alternatives

- **A raw `+` is a literal plus (plain RFC 3986)**: LOC-URIP-8 loses its
  `plusIsSpace` parameter and LOC-URIP-13 changes; N10 gives `'a+b'` with
  canonical `?k=a%2Bb`, N16 the key `'k+1'`, N25 the value `'+'`, and M56
  succeeds with two hints. It lost because a URI with `+` in a hint value
  would give a different hint here than in the test suite and Goblins.
