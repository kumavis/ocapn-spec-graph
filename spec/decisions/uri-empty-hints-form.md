---
id: uri-empty-hints-form
kind: decision
status: decided
affects: [LOC-URIF-2, LOC-URIF-4, LOC-URIP-12, LOC-URIP-13, LOC-RT-3]
sources: [upstream:locators-peer-uri, locators#D4, locators#Q4]
---
# The URI form cannot express {} hints

## Decision

`formatUri` writes `false` and `[]` hints the same way (no `?`), a bare `?`
parses as `false`, and the URI round trip loses only this. URIs are not signed,
so nothing breaks. Chosen by the locators author (D4).

Triage: needs-owner — fills a URI-form gap (what a bare ? means).

## Alternatives

- **A trailing `?` marks `{}`**: LOC-URIF-2, LOC-URIF-4, LOC-URIP-12/13 and
  LOC-RT-3 change; vectors N3, N21, S1, S2, C39, K12 change. Not chosen: an
  invisible distinction no other implementation makes.

## Endo

Endo has no URI parser, so a bare `?` is never read. Its internal id formatter agrees with our
formatting: `false` and `{}` hints both produce no `?`
(packages/ocapn/src/client/util.js:33-36 "if (hints && typeof hints === 'object')" … "if (sortedKeys.length > 0)").

Endo-verdict: silent
Endo-change: none

Ruling (2026-11-26, owner): By the owner's principle (no strictness the drafts do not ask for; every value must round-trip): an empty hints struct `{}` is written with a trailing `?` and a bare `?` parses to `{}`, so `false` and `{}` both round-trip through the URI. This reverses the working choice; the locators node still collapses them.
