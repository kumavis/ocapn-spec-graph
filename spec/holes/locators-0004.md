---
id: locators-0004
kind: hole
about: [locators]
found-by: checker
class: clarification
status: open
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
