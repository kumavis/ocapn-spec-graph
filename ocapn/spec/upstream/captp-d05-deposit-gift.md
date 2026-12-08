---
id: captp-d05-deposit-gift
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: deposit-gift Method
lines: 442-463
sha256: 33610c512e086e06024a3b8ff2c45c52dc2bc550bdcf4df1424422799226d396
affects: [ORD-RES-3, ORD-RECV-3, ORD-GIFT-1, PEER-GIVE-1, PEER-EXP-2]
---
`deposit-gift` deposits a gift for a Third Party Handoff. It has two
arguments: "A gift ID that is bytearray of 32 generated random bytes" and a
Reference "which has been exported within the given CapTP session". It
"should have been sent with the `op:deliver` operation with no reponse
requested". The example's `args` are the symbol, the gift id and
`<desc:import-object 5>`, followed by `false` ("No answer promise desired")
and `false` ("No result desired").
