---
id: all-query-params-are-hints
kind: decision
status: decided
affects: [LOC-URIP-13, LOC-URIF-2]
sources: [locators#Q7]
---
# Every URI query parameter is a hint

## Decision

There is no separate namespace for non-hint parameters (the 2025-02 minutes
float application "intents"). Working choice of the locators author, listed
only as an open question (Q7).

Triage: needs-owner — fills an upstream gap in the URI form that the minutes leave open (application intents).

## Alternatives

- **Reserve a namespace for non-hint parameters**: LOC-URIP-13 and LOC-URIF-2
  change. Not chosen yet.

## Endo

Endo has no `ocapn://` URI parser at all (no `URL`/`URLSearchParams` use in packages/ocapn/src), so
it never reads a query. The only URI-shaped code is an internal map key, `locationToLocationId`
(packages/ocapn/src/client/util.js:21 "a unique and deterministic way to identify a location as a
string, for internal use"; packages/ocapn/src/client/types.js:12 "Not part of OCapN spec."), which
writes every hint entry and nothing else as a query parameter (util.js:37-43
"`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`"). No intent/non-hint concept.

Endo-verdict: silent
Endo-change: none

Ruling (2026-11-26, PM judgment at the owner's direction): keep: every query parameter is a hint.
