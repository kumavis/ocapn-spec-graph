---
id: locators-0007
kind: hole
about: [LOC-URIF-1, LOC-URIF-4]
found-by: spec-author
class: decision
status: open
blocks: false
evidence: []
---
# Should canonical URIs leave sub-delims such as `+` raw in the path?

This is Q1 (second part) of the locators node. RFC 3986 allows sub-delims
raw in a path segment, and the test suite emits them raw. The node
percent-encodes them.

The input that tells the readings apart is vector U25. Its swiss number
holds `+`:
- today, `formatUri` gives `…/s/JadQ0%2B%2BRzsD4M%2B40uLxTWVaVqM10DcBJ`;
- under the alternative, it gives `…/s/JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ`.

Parsing accepts both forms either way (vectors N17–N19). Only the canonical
output differs.

## Resolution

The owner decides, and the answer is recorded as a decision node that affects
LOC-URIF-1 and LOC-URIF-4. If it is "raw", U25 and N17–N19 change.

## Endo

Answered (Endo silent; has no sturdyref URI form) in decision record spec/decisions/swiss-uri-percent-encoding.md.
