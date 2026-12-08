---
id: captp-d05-withdraw-gift
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: withdraw-gift Method
lines: 465-483
sha256: baef21b57d9fc3335dcde53866b85d7e576d1812ce7a2f24c7cf2010ed27e71f
affects: [ORD-RES-5, ORD-RECV-3, ORD-GIFT-2, PEER-RCV-3, PEER-EXP-3, PEER-EXP-4]
---
`withdraw-gift` takes one argument, the `desc:handoff-receive`, and is sent
with `op:deliver`; "the response the bootstrap object should give is the gift
which was (or will be) deposited". In the example the argument is commented
"sig:envelope containing desc:handoff-receive", the answer position `1`
"Non-negative integer (>=0)", and the resolver `<desc:import-object 3>`
"should receive the gift".
