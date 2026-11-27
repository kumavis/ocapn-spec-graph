---
id: captp-d05-op-deliver
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: op:deliver
lines: 569-642
sha256: e3f8cbfaa2cdfe2f1f02ab40f5949630c3b6819fa2eddbd4e000ecb7b7296755
affects: [ORD-SEND-1, ORD-SEND-2, ORD-RECV-1, ORD-RECV-2, ORD-PROM-2, ORD-PROM-3, ORD-RES-1]
---
<op:deliver to-desc args answer-pos resolve-me-desc>: to-desc is desc:answer when pipelining, else desc:export; on receipt an answer promise MUST be created at answer-pos and "Messages sent to this promise MUST be delivered to the object when the promise resolves"; the result goes to resolve-me-desc. At d05fd19.
