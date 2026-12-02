---
id: swiss-uri-percent-encoding
kind: decision
status: decided
affects: [LOC-URIF-3, LOC-URIF-4, LOC-URIF-5, LOC-URIP-11, LOC-URIP-16, LOC-LIM-1]
sources: [upstream:locators-sturdyref-uri]
---
# In a URI the swiss number is the unpadded base64url encoding of its bytes, never percent-decoded; any other segment is `BAD_SWISS`

## Decision

`formatUri` writes a sturdyref's swiss number after `/s/` as `B64U` of its
bytes (LOC-URIF-3): unpadded base64url (RFC 4648 §5), alphabet `A`-`Z`,
`a`-`z`, `0`-`9`, `-`, `_`, a final group of 1 or 2 bytes giving 2 or 3
characters with the unused low bits zero, no `=`, and no bytes giving `''`
(LOC-URIF-5). `parseUri` takes the segment after `/s/` as it stands, without
percent-decoding, and decodes it with `B64D` (LOC-URIP-11), which throws
`BAD_SWISS` for a character outside that alphabet (so `=`, `%`, `+`, space
and non-ASCII), for a length of 1 mod 4, and for non-zero unused bits
(LOC-URIP-16). So `B64U` and `B64D` are inverse bijections, and every swiss
number has exactly one spelling (vectors U24 to U30, U35, U36, U44, U45; M45
to M48, M83 to M88, M92, M93). An empty segment is the empty swiss number. A
1024-byte swiss number takes 1366 characters (L8, L9), which enters the
longest URI length of 109154 characters (LOC-URIF-4, LOC-LIM-1).

Reason: the pinned Locators.md gives `ocapn://<designator>.<transport>/s/<swiss-num>`
and says only "Any value within any string should be escaped, if needed,
according to RFC3986" (upstream `locators-sturdyref-uri`); it defines no
encoding of a byte string as text. Goblins at 2771da6 (`goblins/ocapn/ids.scm`,
the same at d42d3a4; read from source, not run) writes the segment as
unpadded base64url and reads it by base64url-decoding, and is the only
implementation found that writes or reads sturdyref URIs; a percent-encoded
or raw ASCII swiss number would be decoded there into other bytes, so the URI
would name a different object. This departs from the escaping sentence: the
segment is never percent-decoded, and a `%` in it is `BAD_SWISS` (M45).
Rejecting non-canonical segments makes `parseUri` after `formatUri`, and
`formatUri` after `parseUri`, identities on swiss numbers. The test suite's
ASCII swiss numbers, such as `JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ`, written raw in
a URI are `BAD_SWISS` here (M88); written as the base64url of their bytes they
parse (U25).

## Alternatives

- **RFC 3986 percent-encoding of the bytes (unreserved bytes raw, others
  `%XX`)**: LOC-URIF-3, LOC-URIP-11, LOC-URIF-4 and LOC-LIM-1 change (3
  characters per byte in the longest URI), LOC-URIF-5 and LOC-URIP-16 are
  withdrawn; U24 to U30 change, and M45, M47 and M88 parse. ASCII swiss
  numbers such as the test suite's would read as themselves. It lost because
  Goblins base64url-decodes the segment, so such a URI names other bytes
  there.
- **Raw ASCII swiss numbers only**: LOC-VAL-6 also restricts the bytes. It
  lost because byte strings outside printable ASCII could not be written, and
  Goblins reads the segment differently.
- **Padded base64url, or the standard base64 alphabet**: LOC-URIF-5 and
  LOC-URIP-16 change; M46, M47 and M87 parse. It lost because Goblins writes
  unpadded base64url, and the standard alphabet's `/` would end the path
  segment.
