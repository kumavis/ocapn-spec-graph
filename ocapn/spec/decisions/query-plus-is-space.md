---
id: query-plus-is-space
kind: decision
status: decided
affects: [LOC-URIP-8, LOC-URIP-13]
sources: [upstream:ts-ocapn-peer, locators#D11, locators#Q3, divergences#46]
---
# A raw + in the query is a space

## Decision

The query follows `application/x-www-form-urlencoded` (as the test suite's
`parse_qsl` and WHATWG do) for hand-written hint strings; `+` keeps its literal
meaning in the designator and swiss segment, and output always writes
`%20`/`%2B`. Chosen by the PM (item 46) and the locators author (D11).

Triage: needs-owner — decides how a URI query is decoded, a gap other parsers may fill differently.

## Alternatives

- **Literal `+` (plain RFC 3986)**: LOC-URIP-13 and the plusIsSpace parameter
  of LOC-URIP-8 change; vectors N10, N16, M56 flip. Not chosen.

## Endo

Endo never parses a URI query (no URI parser in packages/ocapn/src). Its internal id formatter writes
hint keys and values with `encodeURIComponent` (packages/ocapn/src/client/util.js:40), which emits
`%2B` for `+` and `%20` for space, consistent with our output rule, but there is no input rule for a raw `+`.

Endo-verdict: silent
Endo-change: none

Ruling (2026-11-26, PM judgment at the owner's direction): REVERSE the working choice: `+` in a query is a literal plus, as RFC 3986 says and as it already is in the path. `ocapn://` URIs are not HTML forms. The formatter is unaffected (it writes `%20` and `%2B`, never `+`), so round trip holds; only parsing of foreign URIs changes. The locators node still says space.

Ruling (2026-11-26, PM judgment, REVISED after reading Goblins `goblins/ocapn/ids.scm` at 2771da6, identical at d42d3a4): REVERSED BACK to the original working choice: `+` in a query value decodes to a space. Goblins (`uri-decode` with Guile's default `decode-plus-to-space? #t`, `ids.scm:176`) and the Python test suite (`parse_qsl`) both do this. The formatter still writes `%20` for a space and `%2B` for a plus, as Goblins' `uri-encode` does. This overrides the 'literal plus' ruling above.
