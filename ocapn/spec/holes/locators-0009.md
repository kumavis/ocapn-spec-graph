---
id: locators-0009
kind: hole
about: [LOC-URIP-13]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Is a raw `+` in a hint value a space or a literal `+`?

This is Q3 of the locators node (decision D11). Form encoding and the test
suite treat a raw `+` in a hint as a space. Plain RFC 3986 treats it as a
literal `+`. The upstream locator drafts do not say which.

The input that tells the readings apart is vector N10,
`ocapn://d.tcp?k=a+b`:
- today it gives the hint `['k', 'a b']`, which formats back as `?k=a%20b`;
- the literal reading gives `['k', 'a+b']`.

The answer affects LOC-URIP-13 and vectors N10, N16 and M56.

## Resolution

The owner asks upstream and records a decision node that affects
LOC-URIP-13. N10 is the distinguishing vector.

Resolved (2026-11-26) by decision `query-plus-is-space` (final Ruling: space, as Goblins and `parse_qsl` do), in keys and values. LOC-URIP-13 unchanged; the formatter percent-encodes keys and values and never writes `+` (LOC-URIF-2, LOC-URIF-4; node D11 notes that Goblins writes keys verbatim). N10 remains the distinguishing vector, with N16, N25 and M56.

## Endo

Answered (Endo silent; no URI query parser) in decision record spec/decisions/query-plus-is-space.md.
