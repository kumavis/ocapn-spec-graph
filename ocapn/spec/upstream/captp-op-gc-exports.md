---
id: captp-op-gc-exports
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: op:gc-exports
lines: 826-852
sha256: ba257d22dbdb9848909f104901f4e8107aabeca372d7b5cba1d102da112c0c26
affects: [MSG-REC-1, MSG-TYPE-2, MSG-DEC-1, MSG-DEC-3]
---
An exported reference is reference-counted by how many times it has been
sent: each send MUST increment the count (set to 1 the first time). A session
that no longer needs references MUST send
`<op:gc-exports export-pos-list wire-delta-list>`, both commented "list of
positive integers": the `export-pos` of each reference and the matching
`wire-delta`, the number of times it was received since the last
`op:gc-exports` for it. On receipt "the reference count for each `answer-pos`
is decremented by its corresponding `wire-delta`"; at 0 the object can be
garbage collected.
