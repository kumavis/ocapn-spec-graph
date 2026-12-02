---
id: locator-uri-grammar
kind: decision
status: decided
affects: [LOC-URIP-2, LOC-URIP-3, LOC-URIP-4, LOC-URIP-5, LOC-URIP-6, LOC-URIP-8, LOC-URIP-9, LOC-URIP-10, LOC-URIP-11, LOC-URIP-14, LOC-URIP-15, LOC-URIF-1, LOC-RT-4]
sources: [upstream:locators-peer-uri, upstream:locators-sturdyref-uri, upstream:ts-ocapn-peer]
---
# The `ocapn://` grammar is this unit's own: case-insensitive scheme; no userinfo, port, IP literal or fragment; authority split at its last raw `.`; `/s/<segment>` the only path

## Decision

`parseUri` follows LOC-URIP-1 to LOC-URIP-16 and nothing else:

- the first 8 characters must be `ocapn://` with only `A`-`Z` folded, else
  `BAD_SCHEME` (LOC-URIP-2; vectors N1, N2, M1 to M7);
- a `#` anywhere after them is `FRAGMENT` (LOC-URIP-3; M8 to M10);
- the query starts at the first `?`, and the authority runs to the first `/`
  before it (LOC-URIP-4);
- every authority character must be RFC 3986 unreserved, a sub-delim or `%`,
  so userinfo (`@`), ports (`:`), IP literals (`[`, `]`), spaces, `\` and
  non-ASCII are `BAD_CHAR` (LOC-URIP-5; M22 to M27);
- the authority is split at its last raw `.` before any decoding, and has to
  contain one, else `MISSING_SEPARATOR` (LOC-URIP-6; M11 to M14), so a `%2E`
  is data (N6, N7, M66, M80);
- percent-decoding accepts upper- and lower-case hex and throws
  `BAD_PERCENT` for a `%` not followed by two hex digits (LOC-URIP-8; M28 to
  M30), and UTF-8 decoding is strict, keeps a leading U+FEFF and throws
  `BAD_UTF8` (LOC-URIP-9; M31 to M35);
- an empty path gives a peer; otherwise the path must be `/s/` and one
  segment without `/`, so a trailing `/`, `/S/`, `//s/` and any other path
  are `BAD_PATH` (LOC-URIP-11, LOC-URIP-15; M36, M37, M39 to M44);
- checks run in a fixed order, authority before path before query
  (LOC-URIP-14), and nothing is trimmed and no IRI is accepted (LOC-URIP-15).

`formatUri` writes a lower-case scheme and percent-encodes every byte that is
not RFC 3986 unreserved, with upper-case hex (LOC-URIF-1). So every accepted
URI has one canonical form, `formatUri(parseUri(u))`, which parses to the same
locator (LOC-RT-4). A platform URL or URI-component function may be used only
where its result is identical to these rules.

Reason: the pinned Locators.md gives the template
`ocapn://<designator>.<transport>/s/<swiss-num>` with a query, says "the
final `.` should designate the separator between the designator segment and
the transport identifier" (upstream `locators-peer-uri`), and otherwise only
"Any value within any string should be escaped, if needed, according to
RFC3986" (upstream `locators-sturdyref-uri`). That leaves scheme case,
userinfo, ports, fragments, trailing slashes and the handling of malformed
escapes undefined, and platform functions fill them differently:
`encodeURIComponent` leaves `!'()*` raw, and `decodeURIComponent` throws
`URIError` on a malformed escape. A grammar stated in full makes two
implementations accept the same URIs, read the same locator from each and
report the same code for each malformed one, and gives every locator one
spelling. Splitting at the last raw `.` before decoding lets a designator
hold `.` (U4 to U7) and still names the transport unambiguously. The test
suite at 31f0b80 splits the undecoded authority with `rsplit(".", 1)`
(upstream `ts-ocapn-peer`), so for every URI both accept, the two take the
same text as designator and as transport.

## Alternatives

- **WHATWG `URL` or `encodeURIComponent`/`decodeURIComponent` semantics**:
  every LOC-URIP requirement listed changes, and LOC-URIF-1 with it: for
  example `!'()*` are written raw, a malformed escape throws `URIError`
  rather than `BAD_PERCENT`, and ports and userinfo parse. It lost because
  which URIs are accepted, and what they mean, would then depend on the
  library, and a non-`LocatorError` exception breaks the contract's Throws
  rule.
- **Ignore a trailing `/` or an unknown path**: LOC-URIP-11, LOC-URIP-15 and
  LOC-RT-4 change; M36, M40 and M42 to M44 succeed. It lost because one
  locator would then have several spellings, and a path to which a later
  draft gives a meaning would be read here as a peer URI.
