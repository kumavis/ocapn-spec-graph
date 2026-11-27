---
id: messages-0012
kind: hole
about: [MSG-REC-1, MSG-RT-1]
found-by: spec-author
class: decision
status: open
blocks: true
evidence: []
---
# The messages node accepts a two-field `op:listen`; the owner decided three only

Decision `op-listen-three-fields`: `op:listen` has exactly three fields. The
node's listen row accepts two or three, decodes a two-field listen with
`wantsPartial` false, and MSG-RT-1 carries an exception for it.

## Resolution

Proposed: the listen row requires arity 3 (two fields → `WRONG_ARITY`); drop
the MSG-RT-1 exception; flip the vectors that accept a two-field listen; close
Open question Q1. Then regenerate the checks for MSG-REC-1 and MSG-RT-1 and
re-check the code.
