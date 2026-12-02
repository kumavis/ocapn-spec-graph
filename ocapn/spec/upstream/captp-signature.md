---
id: captp-signature
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: Signature
lines: 289-299
sha256: c7cefd71b21b4617f432581e8425e0749eb913db82599d1d04a616398df6bf28
affects: [CRYPTO-CONST-1, CRYPTO-SIGN-1, CRYPTO-WIRE-3, CRYPTO-WIRE-4, MSG-REC-1]
---
Signatures use "gcrypt's s-expression format" and the EdDSA signature scheme,
written `['sig-val ['eddsa ['r r_value] ['s s_value]]]`, where `r_value` and
`s_value` are ByteArray values "each of 32 bytes".
