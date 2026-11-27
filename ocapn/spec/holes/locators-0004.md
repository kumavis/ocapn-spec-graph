---
id: locators-0004
kind: hole
about: [locators]
found-by: checker
class: clarification
status: resolved
blocks: false
evidence: []
---
# Two vector cells are not single literals

Two vector cells cannot be consumed directly by a test:
- K7's expected cell holds several code spans: ``BAD_TRANSPORT` (`a` first)``.
- M1's input is prose: "(the empty string)".

A checker has to interpret both by hand, which goes against the Vectors
section's rule ("a form a test can consume directly"). The intent is clear.

## Resolution

Make M1's input `''`. Make K7's expected cell the literal `BAD_TRANSPORT`, and
move "`a` first" into a notes column. Optionally, add a tool check that every
vector cell is either a single code span or empty. That check would tell
"literal" apart from "prose" mechanically.

Resolved (2026-11-26): M1's input is now the JS literal `''` and M5's the JS literal `' ocapn://abc.onion'`; K7's expected cell is the single literal `BAD_DESIGNATOR` (K7 was rewritten, since the empty designator is now valid), with the reason in the K notes. Every expected cell is now a bare code, `succeeds`, or one JS expression (Vectors notation); multi-assertion cells (S1, S2, C33, C40, L17) were split or rewritten as one literal (C33, C40 return arrays; L17 and L19). No tool check was added (tools are out of scope for a node revision).
