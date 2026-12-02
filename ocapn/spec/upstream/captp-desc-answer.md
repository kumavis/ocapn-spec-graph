---
id: captp-desc-answer
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: desc:answer
lines: 917-926
sha256: aa0e37267eb16908f565e108ef06057c04f4e8471f075f2b3443b12ae8fd44b0
affects: [MSG-REC-1, MSG-TYPE-2, MSG-WALK-2]
---
`<desc:answer answer-pos>` refers to "a promise which is being pipelined";
the position MUST be the positive integer given in the `op:deliver`, and it
should not be referenced after `op:gc-answer` has been sent for that
position.
