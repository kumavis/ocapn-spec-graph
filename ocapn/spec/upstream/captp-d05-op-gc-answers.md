---
id: captp-d05-op-gc-answers
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: op:gc-answers
lines: 854-868
sha256: 1cff19c14cf614d1227e2428b20f723535898fc766d32d0964f417aa24de7482
affects: [ORD-OMIT-1, SES-DLV-3]
---
`<op:gc-answers answer-pos-list>` (a "list of positive integers") lets the
receiver of an `op:deliver` with an `answer-pos` garbage-collect the promise
created there: each element "MUST correspond to the `answer-pos` in an
`op:deliver` message that you are no longer interested in". Once sent, "the
`answer-pos` can be re-used".
