---
id: locator-uri-grammar
kind: decision
status: needs-owner
affects: [LOC-URIP-2, LOC-URIP-3, LOC-URIP-4, LOC-URIP-5, LOC-URIP-6, LOC-URIP-8, LOC-URIP-9, LOC-URIP-10, LOC-URIP-11, LOC-URIP-14, LOC-URIP-15, LOC-URIF-1, LOC-RT-4]
sources: [upstream:locators-peer-uri, upstream:locators-sturdyref-uri, upstream:ts-ocapn-peer, locators#D10, divergences#46]
---
# The ocapn:// URI grammar is defined in full, not inherited from a URL library

## Decision

Scheme case-insensitive; userinfo, ports, IP literals and fragments rejected;
the authority split at its last raw `.` before percent-decoding (so `%2E` is
designator data); only `/s/<segment>` is a path; no trimming, no IRIs, no
trailing `/`, so one locator has one canonical spelling. Chosen by the PM (item
46) and the locators author (D10); Locators.md only says "escaped, if needed,
according to RFC3986".

Triage: needs-owner — fills the URI grammar upstream leaves to "RFC3986 if needed" and decides which URIs parse.

## Alternatives

- **WHATWG URL / encodeURIComponent semantics**: every LOC-URIP-* listed
  changes (e.g. `!'()*` unescaped, URIError, lenient `%`). Not chosen.
- **Ignore a trailing `/` or unknown paths**: LOC-URIP-11/15 and LOC-RT-4
  change. Not chosen.
