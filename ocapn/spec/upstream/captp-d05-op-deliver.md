---
id: captp-d05-op-deliver
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: op:deliver
lines: 569-642
sha256: e3f8cbfaa2cdfe2f1f02ab40f5949630c3b6819fa2eddbd4e000ecb7b7296755
affects: [ORD-SEND-1, ORD-SEND-2, ORD-RECV-1, ORD-RECV-2, ORD-PROM-2, ORD-PROM-3, ORD-RES-1, SES-DLV-2, SES-SND-1, SES-RTE-3]
---
`<op:deliver to-desc args answer-pos resolve-me-desc>`, its fields commented
`desc:export`, `List`, "positive integer | false" and "desc:import-object |
desc:import-promise | false". `to-desc` MUST be a `desc:answer` when
messaging a promise from an earlier `op:deliver` with a non-false
`answer-pos` (promise pipelining), and otherwise a `desc:export` of an object
the recipient exported. `answer-pos`, chosen by the sender, is "a positive
integer, which must be unique within the CapTP session"; it MUST be false if
no result is expected, and can be false if a non-false `resolve-me-desc` is
given. `resolve-me-desc` is a `desc:import-object` for a resolver notified of
the resolution; with a non-false `answer-pos` and a false `resolve-me-desc`
an `op:listen` can be sent later. On receipt the message is delivered to the
object `to-desc` references with `args`; for a positive-integer `answer-pos`
a promise MUST be created and exported at that position, MUST resolve to the
result, and "Messages sent to this promise MUST be delivered to the object
when the promise resolves (unless the promise breaks)"; it should remain
available until `op:gc-answer` is received. A non-false `resolve-me-desc`
should be given the result when available.
