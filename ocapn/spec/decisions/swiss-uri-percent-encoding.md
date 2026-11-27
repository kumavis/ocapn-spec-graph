---
id: swiss-uri-percent-encoding
kind: decision
status: decided
affects: [LOC-URIF-1, LOC-URIF-3, LOC-URIF-4, LOC-URIP-11, LOC-LIM-1]
sources: [upstream:locators-sturdyref-uri, locators#D7, locators#Q1, divergences#46]
---
# In a URI the swiss number is the RFC 3986 percent-encoding of its bytes

## Decision

Unreserved bytes are written raw and every other byte as `%XX` (upper-case); on
input every `pchar` (sub-delims, `:`, `@`) stands for its own byte, so a raw
`+` is 0x2B. Chosen by the locators author (D7), keeping the test suite's ASCII
swiss numbers readable; unconfirmed against Goblins.

Triage: needs-owner — fills the swiss-number URI encoding gap; unconfirmed against Goblins.

## Alternatives

- **base64url**: LOC-URIF-1/3, LOC-URIP-11 and LOC-LIM-1 (longest URI length)
  change; vectors U24-U30, N17-N22, M38, M45-M48, M71, M72, L8, L9 change. Not
  chosen: unrelated-looking URIs, and the suite's raw form would parse to other
  bytes.
- **Raw ASCII only**: LOC-VAL-6 also changes. Not chosen.
- **Leave sub-delims such as `+` raw on output**: LOC-URIF-1, LOC-URIF-4, U25,
  N17-N19 change. Not chosen.

## Endo

Endo has no sturdyref URI form: no code formats or parses `/s/<…>` (the internal id at
packages/ocapn/src/client/util.js:30 has no path). The only mention is a doc comment that assumes
base64url: util.js:82-83 "the bytes already came from a wire-format source (e.g. the base64url-decoded
`/s/<…>` segment of a sturdyref URI)". Its test fixtures register ASCII swiss strings such as
"JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ" (packages/ocapn/test/python-test-suite/index.js:27), which are not
base64url (`+`), so the comment is not backed by code.

Endo-verdict: silent
Endo-change: none (but note the comment's base64url assumption, the alternative our decision rejected)

Ruling (2026-11-26, PM judgment at the owner's direction): keep percent-encoding. It round-trips every byte string and writes an ASCII swiss number as itself, which is how the test suite's fixtures appear. Caveat: Endo has no URI code and one Endo comment assumes base64url; to be checked against Goblins' sturdyref URIs when that source is read.

Ruling (2026-11-26, PM judgment, REVISED after reading Goblins `goblins/ocapn/ids.scm` at 2771da6, identical at d42d3a4): REVERSED. The swiss number is written in the URI path as UNPADDED BASE64URL of its bytes, and parsed by base64url-decoding the path segment, as Goblins does (`ids.scm:233-241`, `:188-194`). Goblins is the only implementation found that reads or writes sturdyref URIs, the drafts specify no encoding, and a percent-encoded or raw-ASCII swiss number would be decoded by Goblins into different bytes. This overrides the earlier 'keep percent-encoding' ruling above. A segment that is not valid unpadded base64url is BAD_SWISS; an empty segment is the empty swiss number.
