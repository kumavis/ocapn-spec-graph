---
id: captp-public-key
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: Public Key
lines: 257-268
sha256: 6e5e7a81146971069d87138e85c158c8837ed2825fbbb608495718e5f16e2707
affects: [CRYPTO-CONST-1, CRYPTO-KEY-1, CRYPTO-WIRE-1, CRYPTO-WIRE-2, MSG-REC-1]
---
Public keys use "gcrypt's s-expression format": EdDSA keys on the Ed25519
curve with the SHA512 hash, written
`['public-key ['ecc ['curve 'Ed25519] ['flags 'eddsa] ['q q_value]]]`, where
`q_value` is "a ByteArray value of 32 bytes, representing the public key".
